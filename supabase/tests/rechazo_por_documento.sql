-- =============================================================================
-- Prueba de 20261215000200_rechazo_por_documento.sql (HND-114)
--
-- Correr en el SQL editor de Supabase (como postgres). Termina con
-- raise exception 'OK': si ves "ERROR: OK" pasó y NADA quedó escrito.
-- =============================================================================
do $$
declare
  _org     uuid := gen_random_uuid();
  _org_red uuid := gen_random_uuid();
  _neg     uuid;
  _red     uuid := gen_random_uuid();
  _txt     text;
begin
  insert into public.organizations (id, name) values (_org, 'prueba rechazo doc'), (_org_red, 'prueba red');
  insert into public.businesses
    (org_id, nombre_comercial, razon_social, tipo_persona, rfc, curp, categoria,
     telefono, direccion, cp)
  values
    (_org, 'Abarrotes Prueba Rechazo', 'JUANA PEREZ LOPEZ', 'fisica', 'PELJ800101AB1',
     'PELJ800101MDFRPN09', 'abarrotes', '5555555555', 'Calle Falsa 123, CDMX', '06000')
  returning id into _neg;
  insert into public.kyb_documents (business_id, tipo, storage_path) values
    (_neg, 'ine', 'x/ine.pdf'),
    (_neg, 'constancia_fiscal', 'x/csf.pdf'),
    (_neg, 'comprobante_domicilio', 'x/dom.pdf'),
    (_neg, 'titularidad_cuenta', 'x/cta.pdf');
  set local session_replication_role = replica;  -- saltar validaciones de envío en la prueba
  update public.businesses set estado_kyb = 'en_revision' where id = _neg;
  set local session_replication_role = origin;

  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
  values (_red, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'red-rechazo@handle-prueba.mx', '{}', '{}');
  update public.profiles set org_id = _org_red, role = 'admin_red' where id = _red;

  perform set_config('request.jwt.claims', json_build_object('sub', _red, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1) Aprobar marcando documentos no se permite.
  begin
    perform public.revisar_expediente(_neg, 'aprobado', null, array['ine']::public.tipo_documento_kyb[]);
    raise exception 'FALLA 1: se aprobó marcando documentos rechazados';
  exception when check_violation then null;
  end;

  -- 2) Rechazo marcando solo la INE: solo ella queda rechazada.
  perform public.revisar_expediente(_neg, 'rechazado', 'La INE está borrosa.',
                                    array['ine']::public.tipo_documento_kyb[]);
  reset role;
  select string_agg(tipo || '=' || estado, ',' order by tipo) into _txt
    from public.kyb_documents where business_id = _neg;
  if _txt <> 'ine=rechazado,constancia_fiscal=pendiente,comprobante_domicilio=pendiente,titularidad_cuenta=pendiente' then
    raise exception 'FALLA 2: estados = %', _txt;
  end if;

  -- 3) La llamada anterior de 3 argumentos sigue funcionando (rechazo sin marcar).
  set local session_replication_role = replica;
  update public.businesses set estado_kyb = 'en_revision' where id = _neg;
  set local session_replication_role = origin;
  set local role authenticated;
  perform public.revisar_expediente(_neg, 'rechazado', 'Revisa tus datos.');
  reset role;
  if (select estado_kyb from public.businesses where id = _neg) <> 'rechazado' then
    raise exception 'FALLA 3: el rechazo sin documentos no se aplicó';
  end if;

  raise exception 'OK';
end
$$;
