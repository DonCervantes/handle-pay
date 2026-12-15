-- =============================================================================
-- HND-125 · Cuentas abiertas: excedente por persona
--
-- Si una persona paga tarde un cobro que ya había vencido y además pagó el cobro
-- nuevo, queda con pago de más. Las vistas de resumen ahora lo muestran
-- (excedente = pagado − monto, nunca negativo) para que la caja lo devuelva a mano.
-- CoDi no hace devoluciones automáticas. Las columnas nuevas van al final:
-- create or replace view solo permite agregar columnas ahí.
-- =============================================================================

create or replace view public.split_bill_parts_resumen with (security_invoker = true) as
select p.id,
       p.org_id,
       p.bill_id,
       p.numero,
       p.monto,
       coalesce(pg.pagado, 0)::numeric(12, 2)                       as pagado,
       greatest(p.monto - coalesce(pg.pagado, 0), 0)::numeric(12, 2) as falta,
       pend.id                                                       as cobro_pendiente_id,
       greatest(coalesce(pg.pagado, 0) - p.monto, 0)::numeric(12, 2) as excedente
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
       coalesce(sum(r.monto), 0)::numeric(12, 2)                     as asignado,
       coalesce(sum(r.pagado), 0)::numeric(12, 2)                    as pagado,
       greatest(b.total - coalesce(sum(r.pagado), 0), 0)::numeric(12, 2) as falta,
       count(r.id)::integer                                          as personas,
       count(r.id) filter (where r.falta = 0)::integer               as personas_pagadas,
       coalesce(sum(r.excedente), 0)::numeric(12, 2)                 as excedente
  from public.split_bills b
  left join public.split_bill_parts_resumen r on r.bill_id = b.id
 group by b.id;
