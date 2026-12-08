-- Cakto homologation inbox. Target gntgpottpdtyrrytpaon only.
-- No financial, user, or entitlement side effects.
begin;
create table public.cakto_test_events(
 id uuid primary key default gen_random_uuid(),
 order_id text not null check(char_length(order_id) between 1 and 120),
 event text not null check(event in ('purchase_approved','purchase_refused','pix_gerado','refund','chargeback')),
 status text not null check(char_length(status) between 1 and 60),
 external_product_id text not null check(char_length(external_product_id) between 1 and 120),
 external_offer_id text check(char_length(external_offer_id)<=120),
 offer_type text not null check(offer_type in ('main','orderbump','upsell','downsell')),
 received_at timestamptz not null default now(),
 unique(order_id,event,status)
);
alter table public.cakto_test_events enable row level security;
revoke all on public.cakto_test_events from public,anon,authenticated,service_role;
grant select on public.cakto_test_events to authenticated;
grant select,insert on public.cakto_test_events to service_role;
create policy cakto_test_admin_read on public.cakto_test_events for select to authenticated
using((select bia_admin_private.session_is_current()));
commit;
