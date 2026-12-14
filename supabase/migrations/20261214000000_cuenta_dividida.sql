-- =============================================================================
-- HND-120 · Cuenta dividida: modelo de datos
--
-- Una cuenta (split_bills) se reparte en partes (split_bill_parts), una por
-- participante anónimo ("Persona 1, 2…"). Cada parte se cobra con cobros CoDi
-- normales (charges.split_part_id): si un cobro vence, se crea otro por lo que
-- falta y la cuenta sigue abierta hasta completarse. Los renglones de producto
-- (split_bill_items) son opcionales en los modos "iguales" y "montos" y
-- obligatorios en "productos", donde cada renglón es de una persona.
--
-- Reglas:
--   * La caja solo LEE (RLS por org_id). Crear cuentas y partes lo hace el
--     servidor con crear_cuenta_dividida() / agregar_parte_cuenta()
--     (service_role), después de exigirRol().
--   * Los cobros de una parte los crea la caja como cualquier cobro; el trigger
--     valida que la parte sea del mismo negocio, que la cuenta siga abierta,
--     que el monto no pase de lo que falta y que no haya canje de puntos.
--   * Cuando lo pagado alcanza el total, la cuenta pasa a "pagada" sola (trigger
--     sobre charges; registrar_pago_pey() no cambia).
--   * Sin puntos de lealtad en esta versión. customer_id en las partes queda
--     reservado para ligar clientes de Handle más adelante.
--   * El teléfono del CoDi push NO se guarda aquí.
-- =============================================================================

create type public.modo_division as enum ('iguales', 'montos', 'productos');
create type public.estado_cuenta as enum ('abierta', 'pagada');

-- Cuentas ----------------------------------------------------------------------
create table public.split_bills (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete restrict,
  cajero_id   uuid references public.profiles (id) on delete set null,
  nombre      text not null check (char_length(btrim(nombre)) between 1 and 60),
  modo        public.modo_division not null,
  total       numeric(12, 2) not null check (total > 0 and total <= 1000000),
  estado      public.estado_cuenta not null default 'abierta',
  paid_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint split_bills_pagada_con_fecha check (estado <> 'pagada' or paid_at is not null)
);
create index split_bills_business_estado_idx on public.split_bills (business_id, estado, created_at desc);
create index split_bills_org_created_idx     on public.split_bills (org_id, created_at desc);
create index split_bills_cajero_id_idx       on public.split_bills (cajero_id);

create trigger tg_10_set_org before insert or update of business_id on public.split_bills
  for each row execute function public.set_org_from_business();
create trigger tg_90_updated_at before update on public.split_bills
  for each row execute function public.set_updated_at();

-- Partes (una por participante) -------------------------------------------------
create table public.split_bill_parts (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  bill_id     uuid not null references public.split_bills (id) on delete cascade,
  numero      smallint not null check (numero between 1 and 50),
  monto       numeric(12, 2) not null check (monto > 0 and monto <= 1000000),
  -- Reservado: liga a un cliente de Handle (versión futura, con puntos).
  customer_id uuid references public.customers (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint split_bill_parts_numero_unico unique (bill_id, numero)
);
create index split_bill_parts_org_id_idx      on public.split_bill_parts (org_id);
create index split_bill_parts_customer_id_idx on public.split_bill_parts (customer_id);

-- Renglones de producto ---------------------------------------------------------
create table public.split_bill_items (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations (id) on delete cascade,
  bill_id         uuid not null references public.split_bills (id) on delete cascade,
  -- Solo en modo "productos": de qué persona es el renglón.
  part_id         uuid references public.split_bill_parts (id) on delete cascade,
  descripcion     text not null check (char_length(btrim(descripcion)) between 1 and 80),
  precio_unitario numeric(12, 2) not null check (precio_unitario > 0 and precio_unitario <= 1000000),
  cantidad        smallint not null default 1 check (cantidad between 1 and 999),
  created_at      timestamptz not null default now()
);
create index split_bill_items_bill_id_idx on public.split_bill_items (bill_id);
create index split_bill_items_part_id_idx on public.split_bill_items (part_id);
create index split_bill_items_org_id_idx  on public.split_bill_items (org_id);

-- Cobros de una parte -----------------------------------------------------------
alter table public.charges
  add column split_part_id uuid references public.split_bill_parts (id) on delete restrict,
  add constraint charges_parte_sin_canje check (split_part_id is null or descuento_puntos = 0);
create index charges_split_part_idx on public.charges (split_part_id) where split_part_id is not null;
-- A lo más un cobro pendiente por parte (si vence, se crea otro).
create unique index charges_split_part_pendiente_unique
  on public.charges (split_part_id) where split_part_id is not null and estado = 'pendiente';

-- Lo pagado de una parte: suma de sus cobros pagados.
create or replace function public.pagado_parte(_part_id uuid)
returns numeric
language sql stable
set search_path = ''
as $$
  select coalesce(sum(monto - descuento_puntos), 0)::numeric(12, 2)
    from public.charges
   where split_part_id = _part_id and estado = 'pagado'
$$;
revoke execute on function public.pagado_parte(uuid) from public, anon;
grant  execute on function public.pagado_parte(uuid) to authenticated, service_role;

-- Valida un cobro ligado a una parte (insert de la caja o del servidor).
create or replace function public.validar_cobro_de_parte()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  _parte  public.split_bill_parts%rowtype;
  _cuenta public.split_bills%rowtype;
  _falta  numeric(12, 2);
begin
  if tg_op = 'UPDATE' then
    if new.split_part_id is distinct from old.split_part_id then
      raise exception 'Un cobro no puede cambiar de parte' using errcode = 'check_violation';
    end if;
    return new;
  end if;

  if new.split_part_id is null then
    return new;
  end if;

  -- Bloquea la parte: dos cobros simultáneos no pueden pasarse de lo que falta.
  select * into _parte from public.split_bill_parts where id = new.split_part_id for update;
  if not found then
    raise exception 'Parte % no encontrada', new.split_part_id using errcode = 'foreign_key_violation';
  end if;
  select * into _cuenta from public.split_bills where id = _parte.bill_id;

  if _cuenta.org_id <> new.org_id or _cuenta.business_id <> new.business_id then
    raise exception 'La parte no es de este negocio' using errcode = 'check_violation';
  end if;
  if _cuenta.estado <> 'abierta' then
    raise exception 'La cuenta "%" ya está pagada', _cuenta.nombre using errcode = 'check_violation';
  end if;
  if new.estado <> 'pendiente' then
    raise exception 'El cobro de una parte debe nacer pendiente' using errcode = 'check_violation';
  end if;

  _falta := _parte.monto - public.pagado_parte(_parte.id);
  if new.monto > _falta then
    raise exception 'El cobro ($%) es mayor a lo que le falta a la persona % ($%)',
      new.monto, _parte.numero, greatest(_falta, 0) using errcode = 'check_violation';
  end if;
  return new;
end
$$;
revoke execute on function public.validar_cobro_de_parte() from public, anon, authenticated;

create trigger tg_30_cobro_de_parte before insert or update of split_part_id on public.charges
  for each row execute function public.validar_cobro_de_parte();

-- Cierra la cuenta cuando lo pagado alcanza el total.
create or replace function public.cerrar_cuenta_si_completa()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  _cuenta public.split_bills%rowtype;
  _pagado numeric(12, 2);
begin
  select b.* into _cuenta
    from public.split_bills b
    join public.split_bill_parts p on p.bill_id = b.id
   where p.id = new.split_part_id
     for update of b;
  if _cuenta.estado <> 'abierta' then
    return null;
  end if;

  select coalesce(sum(c.monto - c.descuento_puntos), 0) into _pagado
    from public.charges c
    join public.split_bill_parts p on p.id = c.split_part_id
   where p.bill_id = _cuenta.id and c.estado = 'pagado';

  if _pagado >= _cuenta.total then
    update public.split_bills set estado = 'pagada', paid_at = now() where id = _cuenta.id;
  end if;
  return null;
end
$$;
revoke execute on function public.cerrar_cuenta_si_completa() from public, anon, authenticated;

create trigger tg_50_cerrar_cuenta after update of estado on public.charges
  for each row
  when (new.split_part_id is not null and new.estado = 'pagado' and old.estado is distinct from 'pagado')
  execute function public.cerrar_cuenta_si_completa();

-- Crear una cuenta (solo servidor) ------------------------------------------------
--   iguales:   _total (o la suma de _productos) entre _personas; los centavos que
--              sobran van a las primeras personas.
--   montos:    _total y, opcional, montos iniciales; se agregan más con
--              agregar_parte_cuenta(). La suma nunca pasa del total.
--   productos: _productos = [{descripcion, precio, cantidad?, persona}]; cada
--              persona paga lo suyo y el total es la suma.
-- En "iguales" y "montos", _productos es opcional (sin persona): sirve para
-- guardar el detalle de la cuenta.
create or replace function public.crear_cuenta_dividida(
  _org_id      uuid,
  _business_id uuid,
  _cajero_id   uuid,
  _nombre      text,
  _modo        public.modo_division,
  _total       numeric   default null,
  _personas    integer   default null,
  _montos      numeric[] default null,
  _productos   jsonb     default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  _cuenta_id   uuid;
  _suma_items  numeric(12, 2);
  _num         integer;
  _centavos    bigint;
  _base        bigint;
  _sobra       bigint;
  _i           integer;
  _monto       numeric;
  _item        jsonb;
  _personas_p  integer[];
  _parte_ids   uuid[] := '{}';
  _parte_id    uuid;
begin
  if not exists (select 1 from public.businesses where id = _business_id and org_id = _org_id) then
    raise exception 'Negocio no encontrado' using errcode = 'no_data_found';
  end if;
  if _cajero_id is not null and not exists (
    select 1 from public.profiles where id = _cajero_id and org_id = _org_id and activo
  ) then
    raise exception 'Cajero no válido' using errcode = 'check_violation';
  end if;

  -- Renglones: validar forma y sumar.
  if _productos is not null then
    if jsonb_typeof(_productos) <> 'array' or jsonb_array_length(_productos) = 0
       or jsonb_array_length(_productos) > 200 then
      raise exception 'Productos: lista de 1 a 200 renglones' using errcode = 'check_violation';
    end if;
    for _item in select * from jsonb_array_elements(_productos) loop
      if jsonb_typeof(_item->'precio') is distinct from 'number'
         or coalesce(btrim(_item->>'descripcion'), '') = '' then
        raise exception 'Cada producto necesita descripción y precio' using errcode = 'check_violation';
      end if;
      if (_item ? 'cantidad') and (jsonb_typeof(_item->'cantidad') <> 'number'
          or (_item->>'cantidad')::numeric <> trunc((_item->>'cantidad')::numeric)) then
        raise exception 'La cantidad debe ser un número entero' using errcode = 'check_violation';
      end if;
      if _modo = 'productos' then
        if jsonb_typeof(_item->'persona') is distinct from 'number'
           or (_item->>'persona')::numeric <> trunc((_item->>'persona')::numeric) then
          raise exception 'En modo por producto cada renglón necesita su persona' using errcode = 'check_violation';
        end if;
      elsif _item ? 'persona' and jsonb_typeof(_item->'persona') <> 'null' then
        raise exception 'Solo el modo por producto asigna renglones a personas' using errcode = 'check_violation';
      end if;
    end loop;
    select round(sum((e->>'precio')::numeric * coalesce((e->>'cantidad')::integer, 1)), 2)
      into _suma_items from jsonb_array_elements(_productos) e;
  elsif _modo = 'productos' then
    raise exception 'El modo por producto necesita productos' using errcode = 'check_violation';
  end if;

  -- Total.
  if _modo = 'productos' then
    if _total is not null and round(_total, 2) <> _suma_items then
      raise exception 'El total no coincide con la suma de los productos ($%)', _suma_items
        using errcode = 'check_violation';
    end if;
    _total := _suma_items;
  elsif _total is null then
    _total := _suma_items;
  elsif _suma_items is not null and round(_total, 2) <> _suma_items then
    raise exception 'El total no coincide con la suma de los productos ($%)', _suma_items
      using errcode = 'check_violation';
  end if;
  if _total is null then
    raise exception 'Falta el total de la cuenta' using errcode = 'check_violation';
  end if;
  if _total <> round(_total, 2) then
    raise exception 'El total solo admite centavos' using errcode = 'check_violation';
  end if;

  insert into public.split_bills (business_id, cajero_id, nombre, modo, total)
  values (_business_id, _cajero_id, btrim(_nombre), _modo, _total)
  returning id into _cuenta_id;

  -- Partes.
  if _modo = 'iguales' then
    if _personas is null or _personas < 2 or _personas > 50 then
      raise exception 'Divide entre 2 y 50 personas' using errcode = 'check_violation';
    end if;
    _centavos := (_total * 100)::bigint;
    if _centavos < _personas then
      raise exception 'El total es muy chico para % personas', _personas using errcode = 'check_violation';
    end if;
    _base  := _centavos / _personas;
    _sobra := _centavos % _personas;
    for _i in 1.._personas loop
      insert into public.split_bill_parts (org_id, bill_id, numero, monto)
      values (_org_id, _cuenta_id, _i, (_base + case when _i <= _sobra then 1 else 0 end) / 100.0);
    end loop;

  elsif _modo = 'montos' then
    if _montos is not null then
      if array_length(_montos, 1) > 50 then
        raise exception 'Máximo 50 personas' using errcode = 'check_violation';
      end if;
      _i := 0;
      foreach _monto in array _montos loop
        _i := _i + 1;
        if _monto is null or _monto <= 0 or _monto <> round(_monto, 2) then
          raise exception 'Cada monto debe ser mayor a 0 y con centavos como máximo' using errcode = 'check_violation';
        end if;
        insert into public.split_bill_parts (org_id, bill_id, numero, monto)
        values (_org_id, _cuenta_id, _i, _monto);
      end loop;
      if (select sum(m) from unnest(_montos) m) > _total then
        raise exception 'Los montos suman más que el total ($%)', _total using errcode = 'check_violation';
      end if;
    end if;

  else -- productos
    select array_agg(distinct (e->>'persona')::integer order by (e->>'persona')::integer)
      into _personas_p from jsonb_array_elements(_productos) e;
    if _personas_p[1] <> 1 or _personas_p[array_length(_personas_p, 1)] <> array_length(_personas_p, 1)
       or array_length(_personas_p, 1) > 50 then
      raise exception 'Las personas se numeran seguidas desde 1 (máximo 50)' using errcode = 'check_violation';
    end if;
    for _i in 1..array_length(_personas_p, 1) loop
      insert into public.split_bill_parts (org_id, bill_id, numero, monto)
      select _org_id, _cuenta_id, _i,
             round(sum((e->>'precio')::numeric * coalesce((e->>'cantidad')::integer, 1)), 2)
        from jsonb_array_elements(_productos) e
       where (e->>'persona')::integer = _i
      returning id into _parte_id;
      _parte_ids := _parte_ids || _parte_id;
    end loop;
  end if;

  if _productos is not null then
    insert into public.split_bill_items (org_id, bill_id, part_id, descripcion, precio_unitario, cantidad)
    select _org_id, _cuenta_id,
           case when _modo = 'productos' then _parte_ids[(e->>'persona')::integer] end,
           btrim(e->>'descripcion'), (e->>'precio')::numeric, coalesce((e->>'cantidad')::integer, 1)
      from jsonb_array_elements(_productos) e;
  end if;

  return _cuenta_id;
end
$$;
revoke execute on function public.crear_cuenta_dividida(uuid, uuid, uuid, text, public.modo_division, numeric, integer, numeric[], jsonb)
  from public, anon, authenticated;
grant  execute on function public.crear_cuenta_dividida(uuid, uuid, uuid, text, public.modo_division, numeric, integer, numeric[], jsonb)
  to service_role;

-- Agregar una persona con monto libre (solo servidor, modo "montos").
create or replace function public.agregar_parte_cuenta(_org_id uuid, _bill_id uuid, _monto numeric)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  _cuenta   public.split_bills%rowtype;
  _asignado numeric(12, 2);
  _numero   integer;
  _id       uuid;
begin
  select * into _cuenta from public.split_bills where id = _bill_id and org_id = _org_id for update;
  if not found then
    raise exception 'Cuenta no encontrada' using errcode = 'no_data_found';
  end if;
  if _cuenta.modo <> 'montos' then
    raise exception 'Solo las cuentas por montos libres agregan personas' using errcode = 'check_violation';
  end if;
  if _cuenta.estado <> 'abierta' then
    raise exception 'La cuenta ya está pagada' using errcode = 'check_violation';
  end if;
  if _monto is null or _monto <= 0 or _monto <> round(_monto, 2) then
    raise exception 'El monto debe ser mayor a 0 y con centavos como máximo' using errcode = 'check_violation';
  end if;

  select coalesce(sum(monto), 0), coalesce(max(numero), 0) + 1 into _asignado, _numero
    from public.split_bill_parts where bill_id = _bill_id;
  if _asignado + _monto > _cuenta.total then
    raise exception 'Solo faltan $% por repartir', _cuenta.total - _asignado using errcode = 'check_violation';
  end if;
  if _numero > 50 then
    raise exception 'Máximo 50 personas' using errcode = 'check_violation';
  end if;

  insert into public.split_bill_parts (org_id, bill_id, numero, monto)
  values (_org_id, _bill_id, _numero, _monto)
  returning id into _id;
  return _id;
end
$$;
revoke execute on function public.agregar_parte_cuenta(uuid, uuid, numeric) from public, anon, authenticated;
grant  execute on function public.agregar_parte_cuenta(uuid, uuid, numeric) to service_role;

-- RLS: la caja y la gerencia de la org solo leen ----------------------------------
alter table public.split_bills      enable row level security;
alter table public.split_bill_parts enable row level security;
alter table public.split_bill_items enable row level security;

revoke insert, update, delete on public.split_bills, public.split_bill_parts, public.split_bill_items
  from anon, authenticated;
revoke select on public.split_bills, public.split_bill_parts, public.split_bill_items from anon;

create policy split_bills_select on public.split_bills for select to authenticated
  using (org_id = (select public.current_org_id())
         and (select public.has_role(array['owner', 'admin', 'finance', 'cajero'])));
create policy split_bill_parts_select on public.split_bill_parts for select to authenticated
  using (org_id = (select public.current_org_id())
         and (select public.has_role(array['owner', 'admin', 'finance', 'cajero'])));
create policy split_bill_items_select on public.split_bill_items for select to authenticated
  using (org_id = (select public.current_org_id())
         and (select public.has_role(array['owner', 'admin', 'finance', 'cajero'])));

-- Resúmenes para la terminal (respetan la RLS de quien consulta) --------------------
create view public.split_bill_parts_resumen with (security_invoker = true) as
select p.id,
       p.org_id,
       p.bill_id,
       p.numero,
       p.monto,
       coalesce(pg.pagado, 0)::numeric(12, 2)                       as pagado,
       greatest(p.monto - coalesce(pg.pagado, 0), 0)::numeric(12, 2) as falta,
       pend.id                                                       as cobro_pendiente_id
  from public.split_bill_parts p
  left join lateral (
    select sum(c.monto - c.descuento_puntos) as pagado
      from public.charges c
     where c.split_part_id = p.id and c.estado = 'pagado'
  ) pg on true
  left join lateral (
    select c.id from public.charges c
     where c.split_part_id = p.id and c.estado = 'pendiente'
     limit 1
  ) pend on true;

create view public.split_bills_resumen with (security_invoker = true) as
select b.id,
       b.org_id,
       b.business_id,
       b.cajero_id,
       b.nombre,
       b.modo,
       b.total,
       b.estado,
       b.paid_at,
       b.created_at,
       coalesce(sum(r.monto), 0)::numeric(12, 2)                     as asignado,
       coalesce(sum(r.pagado), 0)::numeric(12, 2)                    as pagado,
       greatest(b.total - coalesce(sum(r.pagado), 0), 0)::numeric(12, 2) as falta,
       count(r.id)::integer                                          as personas,
       count(r.id) filter (where r.falta = 0)::integer               as personas_pagadas
  from public.split_bills b
  left join public.split_bill_parts_resumen r on r.bill_id = b.id
 group by b.id;

revoke all on public.split_bill_parts_resumen, public.split_bills_resumen from anon;
grant select on public.split_bill_parts_resumen, public.split_bills_resumen to authenticated, service_role;

-- Tiempo real: la terminal escucha cuándo una cuenta se completa.
alter publication supabase_realtime add table public.split_bills;
