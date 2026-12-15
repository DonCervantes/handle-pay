-- =============================================================================
-- HND-114 · Rechazo por documento
--
-- Al rechazar un expediente, la red puede marcar QUÉ documentos debe corregir el
-- negocio (además de la nota obligatoria). Solo esos quedan "rechazado"; los demás
-- se quedan como estaban. Cuando el dueño sube un archivo nuevo, el documento
-- vuelve a "pendiente" (regla existente de kyb_documents).
--
-- Se reemplaza la firma de revisar_expediente: el cuarto parámetro es opcional,
-- así que las llamadas anteriores (3 argumentos) siguen funcionando.
-- =============================================================================

drop function if exists public.revisar_expediente(uuid, public.decision_kyb, text);

create or replace function public.revisar_expediente(
  _business_id           uuid,
  _decision              public.decision_kyb,
  _notas                 text default null,
  _documentos_rechazados public.tipo_documento_kyb[] default null
)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  _estado public.estado_kyb;
begin
  if not public.is_admin_red() then
    raise exception 'Solo la red Handle revisa expedientes' using errcode = 'insufficient_privilege';
  end if;

  select estado_kyb into _estado from public.businesses where id = _business_id for update;
  if _estado is null then
    raise exception 'Negocio no encontrado' using errcode = 'no_data_found';
  end if;
  if _estado <> 'en_revision' then
    raise exception 'El expediente no está en revisión (está %)', _estado using errcode = 'check_violation';
  end if;
  if _decision = 'rechazado' and nullif(trim(coalesce(_notas, '')), '') is null then
    raise exception 'Para rechazar hay que explicar el motivo' using errcode = 'check_violation';
  end if;
  if _decision = 'aprobado' and coalesce(cardinality(_documentos_rechazados), 0) > 0 then
    raise exception 'Para aprobar no se marcan documentos rechazados' using errcode = 'check_violation';
  end if;

  insert into public.kyb_reviews (business_id, reviewer_id, decision, notas)
  values (_business_id, auth.uid(), _decision, nullif(trim(coalesce(_notas, '')), ''));

  if _decision = 'aprobado' then
    update public.kyb_documents set estado = 'validado' where business_id = _business_id;
  elsif coalesce(cardinality(_documentos_rechazados), 0) > 0 then
    update public.kyb_documents
       set estado = 'rechazado'
     where business_id = _business_id and tipo = any (_documentos_rechazados);
  end if;

  update public.businesses
     set estado_kyb = _decision::text::public.estado_kyb,
         activo     = (_decision = 'aprobado')
   where id = _business_id;
end
$$;

revoke execute on function public.revisar_expediente(uuid, public.decision_kyb, text, public.tipo_documento_kyb[])
  from public, anon;
grant  execute on function public.revisar_expediente(uuid, public.decision_kyb, text, public.tipo_documento_kyb[])
  to authenticated;
