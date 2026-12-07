-- ADMIN V1.3 security foundation, additive SQL Editor candidate.
-- Only project gntgpottpdtyrrytpaon. Do not rerun foundation-v1.sql.
-- No changes to existing access policies, existing users or products.
-- This file prepares authorization and audit storage; it does not enable
-- administrative mutations or change the current application.
begin;

create schema bia_admin_private;
revoke all on schema bia_admin_private from public, anon, authenticated;
grant usage on schema bia_admin_private to authenticated;

-- Narrow internal predicate. The schema MUST remain outside Data API exposed schemas.
-- The caller cannot choose the actor or session. No personal data is returned.
create function bia_admin_private.session_is_current()
returns boolean
language sql stable security definer
set search_path = ''
as $$
 select coalesce(
   auth.uid() is not null
   and (auth.jwt()->>'aal') = 'aal2'
   and exists (
     select 1 from public.platform_admins a
     join auth.users u on u.id = a.user_id
     where a.user_id = auth.uid() and u.email_confirmed_at is not null
   )
   and exists (
     select 1 from auth.sessions s
     where s.id::text = (auth.jwt()->>'session_id')
       and s.user_id = auth.uid()
       and s.created_at > now() - interval '8 hours'
       and (s.not_after is null or s.not_after > now())
   )
   and exists (
     select 1 from auth.mfa_factors f
     where f.user_id = auth.uid()
       and f.factor_type::text = 'totp'
       and f.status::text = 'verified'
   ), false)
$$;
revoke all on function bia_admin_private.session_is_current() from public, anon, authenticated;
grant execute on function bia_admin_private.session_is_current() to authenticated;

-- Public API wrapper does not run as definer and returns only caller's gate result.
create function public.admin_session_is_current()
returns boolean
language sql stable security invoker
set search_path = ''
as $$ select bia_admin_private.session_is_current() $$;
revoke all on function public.admin_session_is_current() from public, anon, authenticated;
grant execute on function public.admin_session_is_current() to authenticated;

-- Audit storage only. Future privileged transaction must record actor/action
-- atomically with the operation. No client or generic service-role write grants.
create table public.admin_audit_log (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 action text not null check (action in ('grant_access','revoke_access','reactivate_access','edit_product','invite_student')),
 target_user_id uuid,
 target_product_id uuid,
 created_at timestamptz not null default now()
);
create index admin_audit_log_created_idx on public.admin_audit_log(created_at desc);
alter table public.admin_audit_log enable row level security;
revoke all on table public.admin_audit_log from public, anon, authenticated, service_role;
grant select on table public.admin_audit_log to authenticated;
create policy admin_audit_select_current_admin
on public.admin_audit_log for select to authenticated
using ((select bia_admin_private.session_is_current()));

commit;
