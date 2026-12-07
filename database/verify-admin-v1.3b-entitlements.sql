-- Read-only structural checks for ADMIN V1.3B. Target: gntgpottpdtyrrytpaon.
select
 to_regprocedure('public.admin_access_snapshot(uuid)') is not null as snapshot_exists,
 to_regprocedure('public.admin_change_access(uuid,uuid,text,timestamp with time zone)') is not null as change_exists,
 not has_function_privilege('anon','public.admin_access_snapshot(uuid)','EXECUTE') as anonymous_read_blocked,
 not has_function_privilege('anon','public.admin_change_access(uuid,uuid,text,timestamp with time zone)','EXECUTE') as anonymous_write_blocked,
 has_function_privilege('authenticated','public.admin_change_access(uuid,uuid,text,timestamp with time zone)','EXECUTE') as authenticated_can_call_guarded_rpc,
 not has_table_privilege('authenticated','public.entitlements','INSERT,UPDATE,DELETE') as direct_entitlement_writes_blocked,
 not has_table_privilege('authenticated','public.admin_audit_log','INSERT,UPDATE,DELETE') as direct_audit_writes_blocked,
 (select count(*)=2 from information_schema.columns where table_schema='public' and table_name='admin_audit_log' and column_name in ('before_state','after_state')) as audit_state_columns;
-- All eight values should be true. RPC execution privileges alone do not grant access:
-- the live administrator session predicate must also pass inside each function.
-- Actual login/MFA, non-admin denial, grant/revoke and atomic auditing still require live tests.
