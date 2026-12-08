-- V1.7A: durable purchase source model; project gntgpottpdtyrrytpaon only.
-- Requires foundation-v1, admin-v1.3-security, cakto-reconciliation-v1.
-- This migration is additive. Existing manual entitlements, student access,
-- test webhook events and current orders are not modified.
-- No application role can create or change production purchases yet.
begin;
create table public.cakto_orders (
 order_id text primary key check(order_id ~ '^[A-Za-z0-9_-]{1,120}$'),
 user_id uuid not null references auth.users(id) on delete restrict,
 external_product_id text not null check(external_product_id ~ '^[A-Za-z0-9_-]{1,120}$'),
 external_offer_id text check(external_offer_id ~ '^[A-Za-z0-9_-]{1,120}$'),
 offer_type text not null check(offer_type in ('main','orderbump','upsell','downsell')),
 status text not null check(status in ('paid','refunded','chargedback')),
 amount_minor bigint not null check(amount_minor>=0 and amount_minor<=999999999999),
 currency text not null check(currency in ('BRL','USD','EUR')),
 verified_at timestamptz not null,
 created_at timestamptz not null default now(),
 unique(order_id,user_id)
);
create index cakto_orders_user_idx on public.cakto_orders(user_id);
create table public.cakto_order_grants (
 order_id text not null,
 user_id uuid not null,
 product_id uuid not null references public.catalog_products(id) on delete restrict,
 starts_at timestamptz not null,
 expires_at timestamptz,
 revoked_at timestamptz,
 created_at timestamptz not null default now(),
 primary key(order_id,product_id),
 foreign key(order_id,user_id) references public.cakto_orders(order_id,user_id) on delete restrict,
 check(expires_at is null or expires_at>starts_at)
);
create index cakto_order_grants_user_product_idx on public.cakto_order_grants(user_id,product_id);
alter table public.cakto_orders enable row level security;
alter table public.cakto_order_grants enable row level security;
revoke all on public.cakto_orders,public.cakto_order_grants from public,anon,authenticated,service_role;
grant select on public.cakto_orders,public.cakto_order_grants to authenticated;
create policy paid_order_admin_read on public.cakto_orders for select to authenticated
 using((select bia_admin_private.session_is_current()));
create policy paid_grant_admin_read on public.cakto_order_grants for select to authenticated
 using((select bia_admin_private.session_is_current()));
create policy paid_order_owner_read on public.cakto_orders for select to authenticated
 using(user_id=(select auth.uid()));
create policy paid_grant_owner_read on public.cakto_order_grants for select to authenticated
 using(user_id=(select auth.uid()));

-- Staging read-only evaluator. Not yet consumed by Academy or PRO.
-- Explicit self filter also prevents an administrator querying another
-- customer's product rights through this RPC. Payment sources are independent:
-- refund/chargeback of order A does not cancel order B or a manual grant.
create function public.my_effective_products_preview()
returns table(product_id uuid,slug text)
language sql stable security invoker set search_path=''
as $$
 select p.id,p.slug from public.catalog_products p
 where p.active and (
   exists(select 1 from public.entitlements e
    where e.product_id=p.id and e.user_id=(select auth.uid())
    and e.status='active' and e.starts_at<=now()
    and (e.expires_at is null or e.expires_at>now()))
   or exists(select 1 from public.cakto_order_grants g
    join public.cakto_orders o on o.order_id=g.order_id and o.user_id=g.user_id
    where g.product_id=p.id and g.user_id=(select auth.uid())
    and o.status='paid' and g.revoked_at is null and g.starts_at<=now()
    and (g.expires_at is null or g.expires_at>now()))
 )
$$;
revoke all on function public.my_effective_products_preview() from public,anon,authenticated,service_role;
grant execute on function public.my_effective_products_preview() to authenticated;
commit;

-- Structural verification (all eight values expected true).
select
 to_regclass('public.cakto_orders') is not null as orders_exists,
 to_regclass('public.cakto_order_grants') is not null as grants_exists,
 (select count(*)=2 from pg_class where oid in (to_regclass('public.cakto_orders'),to_regclass('public.cakto_order_grants')) and relrowsecurity) as rls_enabled,
 not has_table_privilege('anon','public.cakto_orders','SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('anon','public.cakto_order_grants','SELECT,INSERT,UPDATE,DELETE') as anon_blocked,
 not has_table_privilege('authenticated','public.cakto_orders','INSERT,UPDATE,DELETE') and not has_table_privilege('authenticated','public.cakto_order_grants','INSERT,UPDATE,DELETE') as authenticated_writes_blocked,
 not has_table_privilege('service_role','public.cakto_orders','INSERT,UPDATE,DELETE') and not has_table_privilege('service_role','public.cakto_order_grants','INSERT,UPDATE,DELETE') as fulfillment_still_disabled,
 exists(select 1 from pg_constraint where conrelid=to_regclass('public.cakto_order_grants') and contype='f' and cardinality(conkey)=2) as order_owner_composite_fk,
 has_function_privilege('authenticated','public.my_effective_products_preview()','EXECUTE') and not has_function_privilege('anon','public.my_effective_products_preview()','EXECUTE') as preview_rpc_guarded;
