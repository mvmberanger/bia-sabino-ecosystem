-- V1.8 effective access. ONLY project gntgpottpdtyrrytpaon.
-- Requires foundation-v1, academy-v1.4, confeitaria-pro-v1,
-- cakto-purchase-sources-v1. No production order writes enabled.
begin;
alter policy academy_student_read on public.academy_lessons
 using(published and exists(select 1 from public.my_effective_products_preview() p
 where p.product_id=academy_lessons.product_id));

create or replace function bia_pro_private.has_pro()
returns boolean language sql stable security invoker set search_path=''
as $$
 select exists(select 1 from public.my_effective_products_preview() p where p.slug='confeitaria-pro')
$$;
alter policy workspaces_select_pro_member on public.workspaces
 using(exists(select 1 from public.workspace_members m where m.workspace_id=workspaces.id and m.user_id=(select auth.uid()))
 and bia_pro_private.has_pro());

-- A separate self-scoped order history never returns another user's data.
create function public.my_cakto_orders()
returns table(order_id text,status text,amount_minor bigint,currency text,created_at timestamptz,products text[])
language sql stable security invoker set search_path=''
as $$
 select o.order_id,o.status,o.amount_minor,o.currency,o.created_at,
 coalesce(array(select p.name from public.cakto_order_grants g
 join public.catalog_products p on p.id=g.product_id
 where g.order_id=o.order_id and g.user_id=o.user_id order by p.name,p.id),array[]::text[])
 from public.cakto_orders o where o.user_id=(select auth.uid())
 order by o.created_at desc,o.order_id limit 100
$$;
revoke all on function public.my_cakto_orders() from public,anon,authenticated,service_role;
grant execute on function public.my_cakto_orders() to authenticated;
commit;

-- Read-only structural verification; all six values expected true.
select
 exists(select 1 from pg_policies where schemaname='public' and tablename='academy_lessons' and policyname='academy_student_read' and qual like '%my_effective_products_preview%') as academy_uses_effective_rights,
 pg_get_functiondef('bia_pro_private.has_pro()'::regprocedure) like '%my_effective_products_preview%' as pro_uses_effective_rights,
 exists(select 1 from pg_policies where schemaname='public' and tablename='workspaces' and policyname='workspaces_select_pro_member' and qual like '%has_pro%') as workspace_uses_effective_rights,
 has_function_privilege('authenticated','public.my_cakto_orders()','EXECUTE') and not has_function_privilege('anon','public.my_cakto_orders()','EXECUTE') as order_history_guarded,
 not has_table_privilege('service_role','public.cakto_orders','INSERT,UPDATE,DELETE') and not has_table_privilege('service_role','public.cakto_order_grants','INSERT,UPDATE,DELETE') as production_writes_disabled,
 exists(select 1 from pg_policies where schemaname='public' and tablename='academy_lessons' and policyname='academy_admin_read') as academy_admin_policy_preserved;
