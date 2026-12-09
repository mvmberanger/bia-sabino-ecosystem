-- Password-only login for Bia Sabino (project gntgpottpdtyrrytpaon).
-- Deliberately removes AAL2/TOTP requirement from admin authorization.
-- Keeps current validated Auth session, confirmed email, administrator membership,
-- 8-hour maximum admin session age, existing RLS and audit permissions.
-- No users, factors, passwords, entitlements, orders or audit records are deleted.
begin;
create or replace function bia_admin_private.session_is_current()
returns boolean language sql stable security definer set search_path=''
as $$
 select coalesce(
   auth.uid() is not null
   and (auth.jwt()->>'role') = 'authenticated'
   and (auth.jwt()->>'aal') in ('aal1','aal2')
   and exists (
     select 1 from public.platform_admins a
     join auth.users u on u.id=a.user_id
     where a.user_id=auth.uid() and u.email_confirmed_at is not null
       and u.deleted_at is null
       and (u.banned_until is null or u.banned_until<=now())
   )
   and exists (
     select 1 from auth.sessions s
     where s.id::text=(auth.jwt()->>'session_id')
       and s.user_id=auth.uid()
       and s.created_at>now()-interval '8 hours'
       and (s.not_after is null or s.not_after>now())
   ),false)
$$;
revoke all on function bia_admin_private.session_is_current() from public,anon,authenticated;
grant execute on function bia_admin_private.session_is_current() to authenticated;
commit;
notify pgrst,'reload schema';
select
 pg_get_functiondef('bia_admin_private.session_is_current()'::regprocedure) like '%aal1%' as password_sessions_allowed,
 pg_get_functiondef('bia_admin_private.session_is_current()'::regprocedure) not like '%auth.mfa_factors%' as no_factor_requirement,
 pg_get_functiondef('bia_admin_private.session_is_current()'::regprocedure) like '%public.platform_admins%' as admin_membership_required,
 pg_get_functiondef('bia_admin_private.session_is_current()'::regprocedure) like '%auth.sessions%' as live_session_required,
 not has_function_privilege('anon','public.admin_session_is_current()','EXECUTE') as anonymous_blocked,
 not public.admin_session_is_current() as sql_editor_without_user_denied;
