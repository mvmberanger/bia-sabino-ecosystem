-- Structural checks only; execute after admin-v1.3-security.sql.
select
 to_regprocedure('public.admin_session_is_current()') is not null as session_gate_exists,
 to_regclass('public.admin_audit_log') is not null as audit_exists,
 (select relrowsecurity from pg_class where oid=to_regclass('public.admin_audit_log')) as audit_rls,
 has_function_privilege('anon','public.admin_session_is_current()','EXECUTE') as anon_can_execute,
 has_table_privilege('authenticated','public.admin_audit_log','INSERT,UPDATE,DELETE') as user_can_write_audit,
 has_table_privilege('service_role','public.admin_audit_log','INSERT,UPDATE,DELETE') as generic_service_can_write_audit,
 public.admin_session_is_current() as editor_without_user_session;
-- Expected: true, true, true, false, false, false, false.
-- This is not a substitute for real authenticated tests of the gate or RLS.
