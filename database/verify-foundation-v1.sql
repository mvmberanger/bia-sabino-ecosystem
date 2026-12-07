-- Read-only structural checks. Expect six rows, RLS true, no anon access,
-- and no authenticated INSERT/UPDATE privileges on roles/entitlements.
with expected(name) as (values ('profiles'),('platform_admins'),('catalog_products'),
 ('entitlements'),('workspaces'),('workspace_members'))
select e.name, c.oid is not null as exists,
 coalesce(c.relrowsecurity,false) as rls_enabled,
 case when c.oid is not null then
 has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') end as anon_table_access,
 case when c.oid is not null then
 has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE') end as authenticated_full_table_write,
 case when c.oid is not null then
 has_any_column_privilege('authenticated',c.oid,'INSERT,UPDATE') end as authenticated_column_write
from expected e left join pg_namespace n on n.nspname='public'
left join pg_class c on c.relnamespace=n.oid and c.relname=e.name
order by e.name;

select tablename,policyname,roles,cmd,qual,with_check
from pg_policies where schemaname='public' and tablename in
('profiles','platform_admins','catalog_products','entitlements','workspaces','workspace_members')
order by tablename,policyname;
