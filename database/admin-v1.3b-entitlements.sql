-- ADMIN V1.3B: manual entitlements, before any payment integration.
-- Target gntgpottpdtyrrytpaon only. Requires admin-v1.3-security.sql.
-- Keep bia_admin_private outside Data API exposed schemas.
begin;

alter table public.admin_audit_log
 add column before_state jsonb,
 add column after_state jsonb;

create function bia_admin_private.access_snapshot(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
 if not bia_admin_private.session_is_current() then raise exception 'Access denied' using errcode='42501'; end if;
 if p_user_id is null or not exists(select 1 from auth.users u where u.id=p_user_id)
 or exists(select 1 from public.platform_admins a where a.user_id=p_user_id)
 then raise exception 'Student not found' using errcode='22023'; end if;
 select jsonb_build_object('user_id',u.id,'email',u.email,'confirmed',u.email_confirmed_at is not null,
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'slug',p.slug,'name',p.name,
 'active',p.active,'status',e.status,'starts_at',e.starts_at,'expires_at',e.expires_at)
 order by p.name,p.id)
 from public.catalog_products p left join public.entitlements e
 on e.product_id=p.id and e.user_id=u.id),'[]'::jsonb))
 into result from auth.users u where u.id=p_user_id;
 return result;
end $$;
revoke all on function bia_admin_private.access_snapshot(uuid) from public,anon,authenticated;
grant execute on function bia_admin_private.access_snapshot(uuid) to authenticated;

create function public.admin_access_snapshot(p_user_id uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$ select bia_admin_private.access_snapshot(p_user_id) $$;
revoke all on function public.admin_access_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.admin_access_snapshot(uuid) to authenticated;

-- Manual access only. Never use this RPC to revoke paid purchases or package
-- components after payment integration until purchase-origin grants are modeled.
create function bia_admin_private.change_access(p_user_id uuid,p_product_id uuid,p_action text,p_expires_at timestamptz)
returns text language plpgsql volatile security definer set search_path=''
as $$
declare old_row public.entitlements%rowtype;
        new_row public.entitlements%rowtype;
        old_state jsonb;
        audit_action text;
begin
 if not bia_admin_private.session_is_current() then raise exception 'Access denied' using errcode='42501'; end if;
 if p_user_id is null or p_product_id is null or p_action is null or p_action not in ('grant','revoke')
 then raise exception 'Invalid input' using errcode='22023'; end if;
 if p_action='grant' and p_expires_at is not null and p_expires_at<=now()
 then raise exception 'Expiration must be in the future' using errcode='22023'; end if;
 if p_action='revoke' and p_expires_at is not null
 then raise exception 'Invalid expiration' using errcode='22023'; end if;

 -- Serialize operations per actor and entitlement, including first grants.
 perform pg_catalog.pg_advisory_xact_lock(71301,pg_catalog.hashtext(auth.uid()::text));
 perform pg_catalog.pg_advisory_xact_lock(71302,pg_catalog.hashtext(p_user_id::text||':'||p_product_id::text));
 if not bia_admin_private.session_is_current() then raise exception 'Access denied' using errcode='42501'; end if;
 if (select count(*) from public.admin_audit_log a where a.actor_id=auth.uid()
     and a.created_at>now()-interval '1 minute')>=30
 then raise exception 'Too many changes' using errcode='22023'; end if;
 if not exists(select 1 from auth.users u where u.id=p_user_id)
 or exists(select 1 from public.platform_admins a where a.user_id=p_user_id)
 then raise exception 'Student not found' using errcode='22023'; end if;
 if not exists(select 1 from public.catalog_products p where p.id=p_product_id and (p_action='revoke' or p.active))
 then raise exception 'Product unavailable' using errcode='22023'; end if;

 select * into old_row from public.entitlements e where e.user_id=p_user_id and e.product_id=p_product_id for update;
 if found then old_state=to_jsonb(old_row); end if;
 if p_action='revoke' then
   if old_state is null or old_row.status='revoked' then return 'unchanged'; end if;
   update public.entitlements e set status='revoked'
     where e.user_id=p_user_id and e.product_id=p_product_id returning * into new_row;
   audit_action='revoke_access';
 else
   if old_state is not null and old_row.status='active' and old_row.starts_at<=now()
      and (old_row.expires_at is null or old_row.expires_at>now()) then
     if old_row.expires_at is not distinct from p_expires_at then return 'unchanged'; end if;
     update public.entitlements e set expires_at=p_expires_at
       where e.user_id=p_user_id and e.product_id=p_product_id returning * into new_row;
     audit_action='grant_access';
   else
     insert into public.entitlements(user_id,product_id,status,starts_at,expires_at)
       values(p_user_id,p_product_id,'active',now(),p_expires_at)
       on conflict(user_id,product_id) do update set status='active',starts_at=now(),expires_at=excluded.expires_at
       returning * into new_row;
     audit_action=case when old_state is null then 'grant_access' else 'reactivate_access' end;
   end if;
 end if;
 insert into public.admin_audit_log(actor_id,action,target_user_id,target_product_id,before_state,after_state)
 values(auth.uid(),audit_action,p_user_id,p_product_id,old_state,to_jsonb(new_row));
 return 'changed';
end $$;
revoke all on function bia_admin_private.change_access(uuid,uuid,text,timestamptz) from public,anon,authenticated;
grant execute on function bia_admin_private.change_access(uuid,uuid,text,timestamptz) to authenticated;

create function public.admin_change_access(p_user_id uuid,p_product_id uuid,p_action text,p_expires_at timestamptz)
returns text language sql volatile security invoker set search_path=''
as $$ select bia_admin_private.change_access(p_user_id,p_product_id,p_action,p_expires_at) $$;
revoke all on function public.admin_change_access(uuid,uuid,text,timestamptz) from public,anon,authenticated;
grant execute on function public.admin_change_access(uuid,uuid,text,timestamptz) to authenticated;
commit;
