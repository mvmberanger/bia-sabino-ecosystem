-- Read-only structural checks, not proof of live RLS behavior.
select
 to_regclass('public.academy_lessons') is not null as lessons_exists,
 to_regclass('public.academy_progress') is not null as progress_exists,
 (select relrowsecurity from pg_class where oid=to_regclass('public.academy_lessons')) as lessons_rls,
 (select relrowsecurity from pg_class where oid=to_regclass('public.academy_progress')) as progress_rls,
 not has_table_privilege('anon','public.academy_lessons','SELECT') as anon_lessons_blocked,
 not has_table_privilege('anon','public.academy_progress','SELECT') as anon_progress_blocked,
 exists(select 1 from pg_trigger where tgrelid=to_regclass('public.catalog_products') and tgname='catalog_admin_audit' and not tgisinternal) as catalog_audit_exists,
 to_regclass('public.manual_purchase_records') is not null as purchases_exists,
 (select relrowsecurity from pg_class where oid=to_regclass('public.manual_purchase_records')) as purchases_rls,
 not has_table_privilege('anon','public.manual_purchase_records','SELECT') as anon_purchases_blocked;
-- All ten should be true.
