-- =============================================================================
-- Prueba de 20261214010000_catalogo_productos.sql (HND-121 · Catálogo)
--
-- Correr DESPUÉS de aplicar la migración, en el SQL editor de Supabase (como
-- postgres). Termina con raise exception 'OK': si ves "ERROR: OK" pasaron todos
-- los escenarios y NADA quedó escrito.
-- =============================================================================
do $$
declare
  _org_a  uuid := gen_random_uuid();
  _org_b  uuid := gen_random_uuid();
  _neg_a  uuid;
  _neg_b  uuid;
  _dueno  uuid := gen_random_uuid();  -- owner del negocio A
  _cajero uuid := gen_random_uuid();  -- cajero del negocio A
  _ajeno  uuid := gen_random_uuid();  -- owner del negocio B
  _prod   uuid;
  _n      int;
begin
  insert into public.organizations (id, name) values
    (_org_a, 'prueba catalogo A'), (_org_b, 'prueba catalogo B');
  insert into public.businesses (org_id, nombre_comercial, categoria)
  values (_org_a, 'Taquería Prueba Catálogo', 'taqueria') returning id into _neg_a;
  insert into public.businesses (org_id, nombre_comercial, categoria)
  values (_org_b, 'Abarrotes Prueba Catálogo', 'abarrotes') returning id into _neg_b;

  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
  values
    (_dueno, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'dueno-catalogo@handle-prueba.mx', '{}', '{}'),
    (_cajero, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'cajero-catalogo@handle-prueba.mx', '{}', '{}'),
    (_ajeno, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'ajeno-catalogo@handle-prueba.mx', '{}', '{}');
  update public.profiles set org_id = _org_a, role = 'owner'  where id = _dueno;
  update public.profiles set org_id = _org_a, role = 'cajero' where id = _cajero;
  update public.profiles set org_id = _org_b, role = 'owner'  where id = _ajeno;

  -- 1) El dueño da de alta, edita y desactiva sus productos (org_id lo pone el trigger).
  perform set_config('request.jwt.claims', json_build_object('sub', _dueno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.products (business_id, nombre, precio) values (_neg_a, 'Taco de pastor', 25)
  returning id into _prod;
  insert into public.products (business_id, nombre, precio) values (_neg_a, 'Refresco', 30);
  update public.products set precio = 27, activo = false where id = _prod;
  select count(*) into _n from public.products where business_id = _neg_a;
  if _n <> 2 then
    raise exception 'FALLA 1: el dueño ve % productos (esperaba 2)', _n;
  end if;

  -- 2) Sin nombres repetidos (mayúsculas y espacios no cuentan).
  begin
    insert into public.products (business_id, nombre, precio) values (_neg_a, '  taco DE pastor ', 20);
    raise exception 'FALLA 2: se aceptó un nombre repetido';
  exception when unique_violation then null;
  end;

  -- 3) Precio y nombre válidos.
  begin
    insert into public.products (business_id, nombre, precio) values (_neg_a, 'Gratis', 0);
    raise exception 'FALLA 3a: se aceptó precio 0';
  exception when check_violation then null;
  end;
  begin
    insert into public.products (business_id, nombre, precio) values (_neg_a, '   ', 10);
    raise exception 'FALLA 3b: se aceptó un nombre vacío';
  exception when check_violation then null;
  end;

  -- 4) No puede dar de alta productos en otro negocio.
  begin
    insert into public.products (business_id, nombre, precio) values (_neg_b, 'Intruso', 10);
    raise exception 'FALLA 4: el dueño escribió en el catálogo de otro negocio';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- 5) El cajero lee el catálogo pero no lo cambia.
  perform set_config('request.jwt.claims', json_build_object('sub', _cajero, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into _n from public.products;
  if _n <> 2 then
    raise exception 'FALLA 5a: el cajero ve % productos (esperaba 2)', _n;
  end if;
  update public.products set precio = 1 where id = _prod;
  get diagnostics _n = row_count;
  if _n <> 0 then
    raise exception 'FALLA 5b: el cajero cambió un precio';
  end if;
  begin
    insert into public.products (business_id, nombre, precio) values (_neg_a, 'Del cajero', 10);
    raise exception 'FALLA 5c: el cajero dio de alta un producto';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- 6) Otra org no ve nada, y anónimo no tiene acceso.
  perform set_config('request.jwt.claims', json_build_object('sub', _ajeno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into _n from public.products where business_id = _neg_a;
  if _n <> 0 then
    raise exception 'FALLA 6a: otra org ve % productos ajenos', _n;
  end if;
  reset role;
  set local role anon;
  begin
    perform 1 from public.products limit 1;
    raise exception 'FALLA 6b: anónimo leyó productos';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- 7) El dueño puede borrar un producto.
  perform set_config('request.jwt.claims', json_build_object('sub', _dueno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.products where id = _prod;
  get diagnostics _n = row_count;
  if _n <> 1 then
    raise exception 'FALLA 7: el dueño no pudo borrar su producto';
  end if;
  reset role;

  raise exception 'OK';
end
$$;
