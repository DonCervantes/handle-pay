-- =============================================================================
-- HND-121 · Catálogo de productos del negocio
--
-- El dueño o un administrador da de alta sus productos con precio en /negocio
-- (fuera del expediente KYB: se edita en cualquier momento). La caja los lee
-- para armar cuentas divididas (HND-122). Los renglones de una cuenta copian
-- nombre y precio, así que editar o borrar un producto no cambia cuentas
-- pasadas.
-- =============================================================================

create table public.products (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  nombre      text not null check (char_length(btrim(nombre)) between 1 and 80),
  precio      numeric(12, 2) not null check (precio > 0 and precio <= 1000000),
  activo      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
-- Sin nombres repetidos en el mismo negocio (sin importar mayúsculas ni espacios).
create unique index products_business_nombre_unique
  on public.products (business_id, lower(btrim(nombre)));
create index products_org_id_idx on public.products (org_id);

create trigger tg_10_set_org before insert or update of business_id on public.products
  for each row execute function public.set_org_from_business();
create trigger tg_90_updated_at before update on public.products
  for each row execute function public.set_updated_at();

alter table public.products enable row level security;
revoke all on public.products from anon;

-- Leen la caja y la gerencia de la org; escriben solo dueño y administradores.
create policy products_select on public.products for select to authenticated
  using (org_id = (select public.current_org_id())
         and (select public.has_role(array['owner', 'admin', 'finance', 'cajero'])));
create policy products_write on public.products for all to authenticated
  using (org_id = (select public.current_org_id()) and (select public.has_role(array['owner', 'admin'])))
  with check (org_id = (select public.current_org_id()) and (select public.has_role(array['owner', 'admin'])));
