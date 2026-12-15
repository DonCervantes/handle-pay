-- =============================================================================
-- HND-125 · El pago de más de una persona no cubre a las demás
--
-- Bug encontrado al probar el excedente: la cuenta sumaba todo lo pagado, así
-- que si alguien pagaba de más (un cobro vencido que se pagó tarde), "Falta"
-- bajaba como si fuera abono de otra persona y la cuenta podía cerrarse sola
-- aunque alguien no hubiera pagado. Ahora cada persona aporta a la cuenta como
-- máximo su parte (least(pagado, monto)); lo demás es excedente que se devuelve
-- a mano.
-- =============================================================================

create or replace view public.split_bills_resumen with (security_invoker = true) as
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
       coalesce(sum(r.monto), 0)::numeric(12, 2)                                  as asignado,
       coalesce(sum(least(r.pagado, r.monto)), 0)::numeric(12, 2)                 as pagado,
       greatest(b.total - coalesce(sum(least(r.pagado, r.monto)), 0), 0)::numeric(12, 2) as falta,
       count(r.id)::integer                                                       as personas,
       count(r.id) filter (where r.falta = 0)::integer                            as personas_pagadas,
       coalesce(sum(r.excedente), 0)::numeric(12, 2)                              as excedente
  from public.split_bills b
  left join public.split_bill_parts_resumen r on r.bill_id = b.id
 group by b.id;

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

  -- Cada persona cuenta como máximo su parte: su pago de más no cubre a otra.
  select coalesce(sum(least(pp.pagado, p.monto)), 0) into _pagado
    from public.split_bill_parts p
    cross join lateral (
      select coalesce(sum(c.monto - c.descuento_puntos), 0) as pagado
        from public.charges c
       where c.split_part_id = p.id and c.estado = 'pagado'
    ) pp
   where p.bill_id = _cuenta.id;

  if _pagado >= _cuenta.total then
    update public.split_bills set estado = 'pagada', paid_at = now() where id = _cuenta.id;
  end if;
  return null;
end
$$;
revoke execute on function public.cerrar_cuenta_si_completa() from public, anon, authenticated;
