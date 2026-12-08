select
 to_regclass('public.cakto_product_mapping') is not null as mapping_exists,
 (select relrowsecurity from pg_class where oid=to_regclass('public.cakto_product_mapping')) as mapping_rls,
 not has_table_privilege('anon','public.cakto_product_mapping','SELECT,INSERT,UPDATE,DELETE') as anon_blocked,
 (select count(*)=3 from pg_policies where schemaname='public' and tablename='cakto_product_mapping') as admin_policies,
 not has_column_privilege('authenticated','public.cakto_product_mapping','external_product_id','UPDATE') as mapping_key_frozen,
 exists(select 1 from pg_constraint where conrelid=to_regclass('public.cakto_product_mapping') and contype='p' and cardinality(conkey)=2) as composite_key;
-- All six expected true. Actual RLS and API tests still required.
