-- =============================================================================
-- Prueba de 20261215000000_cuentas_abiertas_excedente.sql (HND-125)
--
-- Correr en el SQL editor de Supabase (como postgres). Termina con
-- raise exception 'OK': si ves "ERROR: OK" pasó y NADA quedó escrito.
-- =============================================================================
do $$
declare
  _org  uuid := gen_random_uuid();
  _neg  uuid;
  _b    uuid;
  _p    uuid;
  _c1   uuid;
  _c2   uuid;
  _fila record;
begin
  insert into public.organizations (id, name) values (_org, 'prueba excedente');
  insert into public.businesses (org_id, nombre_comercial, categoria)
  values (_org, 'Taquería Prueba Excedente', 'taqueria') returning id into _neg;

  _b := public.crear_cuenta_dividida(_org, _neg, null, 'Mesa 9', 'iguales', 100, 2);
  select id into _p from public.split_bill_parts where bill_id = _b and numero = 1;

  -- Primer cobro vence; se crea otro y se paga.
  insert into public.charges (business_id, monto, tipo, idempotency_key, split_part_id)
  values (_neg, 50, 'qr', 'prueba-exc-1', _p) returning id into _c1;
  update public.charges set estado = 'expirado' where id = _c1;
  insert into public.charges (business_id, monto, tipo, idempotency_key, split_part_id)
  values (_neg, 50, 'qr', 'prueba-exc-2', _p) returning id into _c2;
  update public.charges set estado = 'pagado', paid_at = now() where id = _c2;

  select * into _fila from public.split_bill_parts_resumen where id = _p;
  if _fila.excedente <> 0 or _fila.falta <> 0 then
    raise exception 'FALLA 1: sin pago tarde, excedente % falta %', _fila.excedente, _fila.falta;
  end if;

  -- El cobro vencido se paga tarde: la persona queda con $50 de más.
  update public.charges set estado = 'pagado', paid_at = now() where id = _c1;
  select * into _fila from public.split_bill_parts_resumen where id = _p;
  if _fila.excedente <> 50 or _fila.pagado <> 100 then
    raise exception 'FALLA 2: excedente % pagado %', _fila.excedente, _fila.pagado;
  end if;

  -- La cuenta suma el excedente, pero el pago de más NO cubre a la persona 2:
  -- sigue faltando su parte y la cuenta no se cierra (20261215000100).
  select * into _fila from public.split_bills_resumen where id = _b;
  if _fila.excedente <> 50 or _fila.pagado <> 50 or _fila.falta <> 50 or _fila.estado <> 'abierta' then
    raise exception 'FALLA 3: cuenta excedente % pagado % falta % estado %',
      _fila.excedente, _fila.pagado, _fila.falta, _fila.estado;
  end if;

  -- Cuando paga la persona 2, ahora sí se cierra.
  select id into _p from public.split_bill_parts where bill_id = _b and numero = 2;
  insert into public.charges (business_id, monto, tipo, idempotency_key, split_part_id)
  values (_neg, 50, 'qr', 'prueba-exc-3', _p) returning id into _c2;
  update public.charges set estado = 'pagado', paid_at = now() where id = _c2;
  select * into _fila from public.split_bills_resumen where id = _b;
  if _fila.estado <> 'pagada' or _fila.falta <> 0 then
    raise exception 'FALLA 4: la cuenta no se cerró al pagar todos (estado %)', _fila.estado;
  end if;

  raise exception 'OK';
end
$$;
