-- =============================================================================
-- HND-122 · Renglones de cuenta ligados al catálogo
--
-- split_bill_items.product_id apunta al producto del catálogo cuando el renglón
-- salió de ahí (null si la caja lo escribió en el momento). Sirve para reportes
-- de lo más vendido; nombre y precio se siguen copiando en el renglón, así que
-- editar o borrar el producto no cambia cuentas pasadas.
--
-- crear_cuenta_dividida() acepta "producto_id" en cada renglón y valida que sea
-- del catálogo del mismo negocio.
-- =============================================================================

alter table public.split_bill_items
  add column product_id uuid references public.products (id) on delete set null;
create index split_bill_items_product_id_idx on public.split_bill_items (product_id);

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
      if _item ? 'producto_id' and jsonb_typeof(_item->'producto_id') <> 'null' then
        if jsonb_typeof(_item->'producto_id') <> 'string' or not exists (
          select 1 from public.products
           where id::text = _item->>'producto_id' and business_id = _business_id
        ) then
          raise exception 'Ese producto no está en el catálogo del negocio' using errcode = 'check_violation';
        end if;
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
    insert into public.split_bill_items
      (org_id, bill_id, part_id, product_id, descripcion, precio_unitario, cantidad)
    select _org_id, _cuenta_id,
           case when _modo = 'productos' then _parte_ids[(e->>'persona')::integer] end,
           nullif(e->>'producto_id', '')::uuid,
           btrim(e->>'descripcion'), (e->>'precio')::numeric, coalesce((e->>'cantidad')::integer, 1)
      from jsonb_array_elements(_productos) e;
  end if;

  return _cuenta_id;
end
$$;
