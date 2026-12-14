-- =============================================================================
-- Prueba de 20261214020000_renglones_con_producto.sql (HND-122)
--
-- Correr DESPUÉS de aplicar la migración, en el SQL editor de Supabase (como
-- postgres). Termina con raise exception 'OK': si ves "ERROR: OK" pasaron todos
-- los escenarios y NADA quedó escrito.
-- =============================================================================
do $$
declare
  _org_a uuid := gen_random_uuid();
  _org_b uuid := gen_random_uuid();
  _neg_a uuid;
  _neg_b uuid;
  _taco  uuid;
  _ajeno uuid;
  _b     uuid;
  _n     int;
  _txt   text;
begin
  insert into public.organizations (id, name) values
    (_org_a, 'prueba renglones A'), (_org_b, 'prueba renglones B');
  insert into public.businesses (org_id, nombre_comercial, categoria)
  values (_org_a, 'Taquería Prueba Renglones', 'taqueria') returning id into _neg_a;
  insert into public.businesses (org_id, nombre_comercial, categoria)
  values (_org_b, 'Abarrotes Prueba Renglones', 'abarrotes') returning id into _neg_b;
  insert into public.products (business_id, nombre, precio) values (_neg_a, 'Taco de pastor', 25)
  returning id into _taco;
  insert into public.products (business_id, nombre, precio) values (_neg_b, 'Producto ajeno', 10)
  returning id into _ajeno;

  -- 1) Renglón del catálogo queda ligado; el escrito a mano queda sin producto.
  _b := public.crear_cuenta_dividida(_org_a, _neg_a, null, 'Mesa 1', 'productos', null, null, null,
    jsonb_build_array(
      jsonb_build_object('producto_id', _taco, 'descripcion', 'Taco de pastor', 'precio', 25,
                         'cantidad', 2, 'persona', 1),
      jsonb_build_object('descripcion', 'Agua de horchata', 'precio', 30, 'persona', 2)));
  select string_agg(coalesce(product_id::text, 'libre'), ',' order by descripcion desc) into _txt
    from public.split_bill_items where bill_id = _b;
  if _txt <> _taco::text || ',libre' then
    raise exception 'FALLA 1: renglones ligados = %', _txt;
  end if;

  -- 2) Un producto de otro negocio se rechaza.
  begin
    perform public.crear_cuenta_dividida(_org_a, _neg_a, null, 'X', 'iguales', null, 2, null,
      jsonb_build_array(jsonb_build_object('producto_id', _ajeno, 'descripcion', 'X', 'precio', 10)));
    raise exception 'FALLA 2: se aceptó un producto de otro negocio';
  exception when check_violation then null;
  end;

  -- 3) Un id que no es uuid se rechaza sin tronar.
  begin
    perform public.crear_cuenta_dividida(_org_a, _neg_a, null, 'X', 'iguales', null, 2, null,
      '[{"producto_id": "no-es-uuid", "descripcion": "X", "precio": 10}]'::jsonb);
    raise exception 'FALLA 3: se aceptó un producto inválido';
  exception when check_violation then null;
  end;

  -- 4) Borrar el producto no cambia la cuenta: el renglón conserva nombre y precio.
  delete from public.products where id = _taco;
  select count(*) into _n from public.split_bill_items
   where bill_id = _b and product_id is null and descripcion = 'Taco de pastor' and precio_unitario = 25;
  if _n <> 1 then
    raise exception 'FALLA 4: el renglón cambió al borrar el producto';
  end if;

  -- 5) La función sigue siendo solo del servidor.
  if has_function_privilege('authenticated',
       'public.crear_cuenta_dividida(uuid, uuid, uuid, text, public.modo_division, numeric, integer, numeric[], jsonb)',
       'execute') then
    raise exception 'FALLA 5: authenticated puede ejecutar crear_cuenta_dividida';
  end if;

  raise exception 'OK';
end
$$;
