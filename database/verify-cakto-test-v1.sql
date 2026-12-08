-- Read-only verification of Cakto test inbox. Only project gntgpottpdtyrrytpaon.
select
 to_regclass('public.cakto_test_events') is not null as inbox_exists,
 (select relrowsecurity from pg_class where oid=to_regclass('public.cakto_test_events')) as inbox_rls,
 not has_table_privilege('anon','public.cakto_test_events','SELECT,INSERT,UPDATE,DELETE') as anon_blocked,
 not has_table_privilege('authenticated','public.cakto_test_events','INSERT,UPDATE,DELETE') as client_writes_blocked,
 has_table_privilege('service_role','public.cakto_test_events','INSERT') as server_insert_allowed,
 exists(select 1 from pg_constraint where conrelid=to_regclass('public.cakto_test_events') and contype='u' and cardinality(conkey)=3) as duplicate_protection;
-- Expected: six true values. Real webhook delivery test still needed.
