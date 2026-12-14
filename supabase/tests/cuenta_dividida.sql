-- =============================================================================
-- Prueba de 20261214000000_cuenta_dividida.sql (HND-120 · Cuenta dividida)
--
-- Correr DESPUÉS de aplicar la migración, en el SQL editor de Supabase (como
-- postgres). Todo ocurre dentro de un bloque que termina con
-- raise exception 'OK': si ves "ERROR: OK" pasaron todos los escenarios y
-- NADA quedó escrito (la transacción se revierte). Cualquier otro error indica
-- qué escenario falló.
--
-- Los pagos se simulan con un update directo a charges (como postgres); en la
-- app los hace registrar_pago_pey(), que dispara los mismos triggers.
-- =============================================================================
do $$
declare
  _org_a  uuid := gen_random_uuid();
  _org_b  uuid := gen_random_uuid();
  _neg_a  uuid;
  _neg_b  uuid;
  _cajero uuid := gen_random_uuid();  -- cajero del negocio A
  _ajeno  uuid := gen_random_uuid();  -- dueño del negocio B
  _b      uuid;
  _p      uuid;
  _c      uuid;
  _n      int;
  _txt    text;
  _fila   record;
begin
  insert into public.organizations (id, name) values
    (_org_a, 'prueba cuenta A'), (_org_b, 'prueba cuenta B');
  insert into public.businesses (org_id, nombre_comercial, categoria)
  values (_org_a, 'Taquería Prueba Cuenta', 'taqueria') returning id into _neg_a;
  insert into public.businesses (org_id, nombre_comercial, categoria)
  values (_org_b, 'Abarrotes Prueba Cuenta', 'abarrotes') returning id into _neg_b;

  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
  values
    (_cajero, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'cajero-cuenta@handle-prueba.mx', '{}', '{}'),
    (_ajeno, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'ajeno-cuenta@handle-prueba.mx', '{}', '{}');
  update public.profiles set org_id = _org_a, role = 'cajero' where id = _cajero;
  update public.profiles set org_id = _org_b, role = 'owner' where id = _ajeno;

  -- 1) Partes iguales: los centavos que sobran van a las primeras personas.
  _b := public.crear_cuenta_dividida(_org_a, _neg_a, _cajero, 'Mesa 4', 'iguales', 100, 3);
  select string_agg(monto::text, ',' order by numero) into _txt
    from public.split_bill_parts where bill_id = _b;
  if _txt <> '33.34,33.33,33.33' then
    raise exception 'FALLA 1: reparto en partes iguales = %', _txt;
  end if;

  -- 2) Un cobro no puede pasar de lo que le falta a la persona.
  select id into _p from public.split_bill_parts where bill_id = _b and numero = 1;
  begin
    insert into public.charges (business_id, monto, tipo, idempotency_key, split_part_id)
    values (_neg_a, 40, 'qr', 'prueba-cuenta-excede', _p);
    raise exception 'FALLA 2: se aceptó un cobro mayor a la parte';
  exception when check_violation then null;
  end;

  -- 3) A lo más un cobro pendiente por persona; si vence, se crea otro.
  insert into public.charges (business_id, monto, tipo, idempotency_key, split_part_id)
  values (_neg_a, 33.34, 'qr', 'prueba-cuenta-1', _p) returning id into _c;
  begin
    insert into public.charges (business_id, monto, tipo, idempotency_key, split_part_id)
    values (_neg_a, 1, 'qr', 'prueba-cuenta-1b', _p);
    raise exception 'FALLA 3a: dos cobros pendientes para la misma persona';
  exception when unique_violation then null;
  end;
  update public.charges set estado = 'expirado' where id = _c;
  insert into public.charges (business_id, monto, tipo, idempotency_key, split_part_id)
  values (_neg_a, 33.34, 'push', 'prueba-cuenta-2', _p) returning id into _c;
  update public.charges set estado = 'pagado', paid_at = now() where id = _c;

  select * into _fila from public.split_bills_resumen where id = _b;
  if _fila.pagado <> 33.34 or _fila.falta <> 66.66 or _fila.personas_pagadas <> 1
     or _fila.estado <> 'abierta' then
    raise exception 'FALLA 3b: resumen tras el primer pago = %', row_to_json(_fila);
  end if;

  -- 4) Persona que ya pagó no acepta más cobros.
  begin
    insert into public.charges (business_id, monto, tipo, idempotency_key, split_part_id)
    values (_neg_a, 0.01, 'qr', 'prueba-cuenta-3', _p);
    raise exception 'FALLA 4: se cobró de más a una persona que ya pagó';
  exception when check_violation then null;
  end;

  -- 5) Al pagar todos, la cuenta se cierra sola.
  for _p in select id from public.split_bill_parts where bill_id = _b and numero > 1 loop
    insert into public.charges (business_id, monto, tipo, idempotency_key, split_part_id)
    values (_neg_a, 33.33, 'qr', 'prueba-cuenta-' || _p, _p) returning id into _c;
    update public.charges set estado = 'pagado', paid_at = now() where id = _c;
  end loop;
  select * into _fila from public.split_bills where id = _b;
  if _fila.estado <> 'pagada' or _fila.paid_at is null then
    raise exception 'FALLA 5: la cuenta no se cerró al completarse';
  end if;

  -- 6) Montos libres: se agregan personas sin pasar del total.
  _b := public.crear_cuenta_dividida(_org_a, _neg_a, _cajero, 'Pastel de Lupita', 'montos', 300, null,
                                     array[100, 50]::numeric[]);
  _p := public.agregar_parte_cuenta(_org_a, _b, 150);
  select numero into _n from public.split_bill_parts where id = _p;
  if _n <> 3 then
    raise exception 'FALLA 6a: la persona agregada quedó con número %', _n;
  end if;
  begin
    perform public.agregar_parte_cuenta(_org_a, _b, 0.01);
    raise exception 'FALLA 6b: se repartió más que el total';
  exception when check_violation then null;
  end;
  begin
    perform public.crear_cuenta_dividida(_org_a, _neg_a, _cajero, 'X', 'montos', 100, null,
                                         array[80, 30]::numeric[]);
    raise exception 'FALLA 6c: montos iniciales mayores al total';
  exception when check_violation then null;
  end;

  -- 7) Por producto: cada persona paga lo suyo y el total es la suma.
  _b := public.crear_cuenta_dividida(_org_a, _neg_a, _cajero, 'Barra', 'productos', null, null, null,
    '[{"descripcion": "Taco pastor", "precio": 25, "cantidad": 3, "persona": 1},
      {"descripcion": "Refresco", "precio": 30, "persona": 2},
      {"descripcion": "Gringa", "precio": 55.5, "persona": 1}]'::jsonb);
  select total::text into _txt from public.split_bills where id = _b;
  if _txt <> '160.50' then
    raise exception 'FALLA 7a: total por producto = %', _txt;
  end if;
  select string_agg(monto::text, ',' order by numero) into _txt
    from public.split_bill_parts where bill_id = _b;
  if _txt <> '130.50,30.00' then
    raise exception 'FALLA 7b: partes por producto = %', _txt;
  end if;
  select count(*) into _n from public.split_bill_items i
    join public.split_bill_parts p on p.id = i.part_id where i.bill_id = _b;
  if _n <> 3 then
    raise exception 'FALLA 7c: renglones ligados a su persona = %', _n;
  end if;
  begin
    perform public.crear_cuenta_dividida(_org_a, _neg_a, _cajero, 'X', 'productos', null, null, null,
      '[{"descripcion": "A", "precio": 10, "persona": 1}, {"descripcion": "B", "precio": 10, "persona": 3}]'::jsonb);
    raise exception 'FALLA 7d: se aceptaron personas saltadas';
  exception when check_violation then null;
  end;
  begin
    perform public.crear_cuenta_dividida(_org_a, _neg_a, _cajero, 'X', 'productos', null, null, null,
      '[{"descripcion": "A", "persona": 1}]'::jsonb);
    raise exception 'FALLA 7e: se aceptó un producto sin precio';
  exception when check_violation then null;
  end;

  -- 8) Partes iguales con detalle de productos: el total sale de la suma.
  _b := public.crear_cuenta_dividida(_org_a, _neg_a, _cajero, 'Roomies', 'iguales', null, 2, null,
    '[{"descripcion": "Despensa", "precio": 201.01}]'::jsonb);
  select string_agg(monto::text, ',' order by numero) into _txt
    from public.split_bill_parts where bill_id = _b;
  if _txt <> '100.51,100.50' then
    raise exception 'FALLA 8: iguales con productos = %', _txt;
  end if;

  -- 9) Otro negocio no puede cobrar la parte; un cobro de parte no lleva canje.
  select id into _p from public.split_bill_parts where bill_id = _b and numero = 1;
  begin
    insert into public.charges (business_id, monto, tipo, idempotency_key, split_part_id)
    values (_neg_b, 1, 'qr', 'prueba-cuenta-ajeno', _p);
    raise exception 'FALLA 9a: otro negocio cobró una parte ajena';
  exception when check_violation then null;
  end;
  begin
    insert into public.charges (business_id, monto, tipo, idempotency_key, split_part_id, descuento_puntos)
    values (_neg_a, 50, 'qr', 'prueba-cuenta-canje', _p, 1);
    raise exception 'FALLA 9b: se aceptó canje de puntos en una cuenta dividida';
  exception when check_violation then null;
  end;

  -- 10) RLS: el cajero ve sus cuentas pero no escribe directo ni llama las funciones.
  perform set_config('request.jwt.claims', json_build_object('sub', _cajero, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into _n from public.split_bills_resumen;
  if _n <> 4 then
    raise exception 'FALLA 10a: el cajero ve % cuentas (esperaba 4)', _n;
  end if;
  select count(*) into _n from public.split_bill_parts_resumen;
  if _n <> 10 then
    raise exception 'FALLA 10b: el cajero ve % partes (esperaba 10)', _n;
  end if;
  begin
    insert into public.split_bills (business_id, nombre, modo, total) values (_neg_a, 'X', 'iguales', 10);
    raise exception 'FALLA 10c: el cajero insertó una cuenta directo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.crear_cuenta_dividida(_org_a, _neg_a, _cajero, 'X', 'iguales', 10, 2);
    raise exception 'FALLA 10d: el cajero llamó crear_cuenta_dividida';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- 11) Otra org no ve nada.
  perform set_config('request.jwt.claims', json_build_object('sub', _ajeno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into _n from public.split_bills_resumen;
  if _n <> 0 then
    raise exception 'FALLA 11: otra org ve % cuentas ajenas', _n;
  end if;
  reset role;

  raise exception 'OK';
end
$$;
