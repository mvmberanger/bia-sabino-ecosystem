-- V1.6 mapping only, no access grants. Target gntgpottpdtyrrytpaon.
-- Requires admin-v1.3-security.sql and foundation-v1.sql.
begin;
create table public.cakto_product_mapping(
 external_product_id text not null check(external_product_id ~ '^[A-Za-z0-9_-]{1,120}$'),
 product_id uuid not null references public.catalog_products(id) on delete restrict,
 enabled boolean not null default true,
 created_at timestamptz not null default now(),
 primary key(external_product_id,product_id)
);
alter table public.cakto_product_mapping enable row level security;
revoke all on public.cakto_product_mapping from public,anon,authenticated,service_role;
grant select on public.cakto_product_mapping to authenticated;
grant insert(external_product_id,product_id,enabled),update(enabled) on public.cakto_product_mapping to authenticated;
create policy cakto_map_admin_read on public.cakto_product_mapping for select to authenticated
using((select bia_admin_private.session_is_current()));
create policy cakto_map_admin_insert on public.cakto_product_mapping for insert to authenticated
with check((select bia_admin_private.session_is_current()));
create policy cakto_map_admin_update on public.cakto_product_mapping for update to authenticated
using((select bia_admin_private.session_is_current())) with check((select bia_admin_private.session_is_current()));
commit;
