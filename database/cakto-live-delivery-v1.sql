-- V1.9: live delivery, isolated from test inbox. Target gntgpottpdtyrrytpaon.
-- Prerequisites: V1.7A and V1.8. No approved offers are seeded.
begin;
create schema bia_delivery_private;
revoke all on schema bia_delivery_private from public,anon,authenticated;
grant usage on schema bia_delivery_private to service_role;
create table public.cakto_live_rules(
 external_product_id text not null check(external_product_id ~ '^[A-Za-z0-9_-]{1,120}$'),
 external_offer_id text not null check(external_offer_id ~ '^[A-Za-z0-9_-]{1,120}$'),
 product_id uuid not null references public.catalog_products(id) on delete restrict,
 currency text not null check(currency in ('BRL','USD','EUR')),
 minimum_minor bigint not null check(minimum_minor between 1 and 999999999999),
 duration_days integer check(duration_days between 1 and 3650),
 enabled boolean not null default false,
 primary key(external_product_id,external_offer_id,product_id)
);
create table public.cakto_live_jobs(
 order_id text primary key check(order_id ~ '^[A-Za-z0-9_-]{1,120}$'),
 external_product_id text not null check(external_product_id ~ '^[A-Za-z0-9_-]{1,120}$'),
 external_offer_id text not null check(external_offer_id ~ '^[A-Za-z0-9_-]{1,120}$'),
 offer_type text not null check(offer_type in ('main','orderbump','upsell','downsell')),
 event text not null check(event in ('purchase_approved','refund','chargeback')),
 terminal_seen boolean not null default false,
 state text not null default 'pending' check(state in ('pending','processing','done','review')),
 generation bigint not null default 1,
 attempts integer not null default 0,
 next_attempt_at timestamptz not null default now(),
 lease_id uuid,
 lease_until timestamptz,
 outcome text,
 updated_at timestamptz not null default now()
);
create index cakto_live_jobs_pending_idx on public.cakto_live_jobs(state,next_attempt_at);
alter table public.cakto_live_rules enable row level security;
alter table public.cakto_live_jobs enable row level security;
revoke all on public.cakto_live_rules,public.cakto_live_jobs from public,anon,authenticated,service_role;
grant select on public.cakto_live_rules,public.cakto_live_jobs to authenticated;
create policy cakto_live_rule_admin_read on public.cakto_live_rules for select to authenticated using((select bia_admin_private.session_is_current()));
create policy cakto_live_job_admin_read on public.cakto_live_jobs for select to authenticated using((select bia_admin_private.session_is_current()));

create function bia_delivery_private.enqueue(p_events jsonb)
returns integer language plpgsql security definer set search_path=''
as $$
declare x jsonb; n integer:=0;
begin
 if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) not between 1 and 50 then raise exception 'Invalid events'; end if;
 for x in select value from jsonb_array_elements(p_events) loop
  if x->>'event' not in ('purchase_approved','refund','chargeback') or x->>'event' is null then raise exception 'Invalid event'; end if;
  insert into public.cakto_live_jobs(order_id,external_product_id,external_offer_id,offer_type,event)
  values(x->>'order_id',x->>'external_product_id',x->>'external_offer_id',x->>'offer_type',x->>'event')
  on conflict(order_id) do update set event=excluded.event,generation=public.cakto_live_jobs.generation+1,state='pending',attempts=0,
   next_attempt_at=now(),lease_id=null,lease_until=null,outcome=null,updated_at=now()
  where public.cakto_live_jobs.external_product_id=excluded.external_product_id
   and public.cakto_live_jobs.external_offer_id=excluded.external_offer_id and public.cakto_live_jobs.offer_type=excluded.offer_type;
  if not found then raise exception 'Order identity mismatch'; end if;
  n:=n+1;
 end loop;
 return n;
end $$;
create function bia_delivery_private.claim()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare j public.cakto_live_jobs%rowtype;
begin
 update public.cakto_live_jobs set state='review',outcome='retry_limit',lease_id=null,lease_until=null,updated_at=now()
 where state='processing' and lease_until<=now() and attempts>=8;
 select * into j from public.cakto_live_jobs
 where attempts<8 and ((state='pending' and next_attempt_at<=now()) or (state='processing' and lease_until<=now()))
 order by next_attempt_at,order_id for update skip locked limit 1;
 if not found then return null; end if;
 update public.cakto_live_jobs set state='processing',attempts=attempts+1,lease_id=gen_random_uuid(),lease_until=now()+interval '2 minutes',updated_at=now()
 where order_id=j.order_id returning * into j;
 return to_jsonb(j);
end $$;
create function bia_delivery_private.retry(p_order_id text,p_lease uuid,p_reason text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 update public.cakto_live_jobs set state=case when attempts>=8 then 'review' else 'pending' end,
  outcome=case when p_reason in ('upstream','invite','processing') then p_reason else 'processing' end,
  next_attempt_at=now()+make_interval(secs=>least(1800,30*(2^least(attempts,6))::integer)),
  lease_id=null,lease_until=null,updated_at=now()
 where order_id=p_order_id and state='processing' and lease_id=p_lease;
 return found;
end $$;

-- The server calls this only after a fresh authenticated GET from Cakto.
-- Keep one order and its grants atomic; refuse direct client access.
create function bia_delivery_private.apply_order(p_order_id text,p_lease uuid,p_api jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare j public.cakto_live_jobs%rowtype; o public.cakto_orders%rowtype;
 u uuid; cnt integer; result text; st text:=p_api->>'status';
 email text:=lower(trim(p_api->>'email')); amount bigint;
 paid_at timestamptz; verified timestamptz; curr text:=p_api->>'currency';
begin
 select * into j from public.cakto_live_jobs where order_id=p_order_id and state='processing' and lease_id=p_lease and lease_until>now() for update;
 if not found then return jsonb_build_object('result','stale'); end if;
 if p_api->>'id' is distinct from j.order_id or p_api->>'product_id' is distinct from j.external_product_id
  or p_api->>'offer_type' is distinct from j.offer_type then result:='identity_mismatch';
 elsif st not in ('paid','refunded','chargedback') or st is null then result:='status_review';
 elsif p_api->>'verified_at' is null then result:='invalid_verification';
 else
  verified:=(p_api->>'verified_at')::timestamptz;
  if verified<now()-interval '2 minutes' or verified>now()+interval '10 seconds' then result:='invalid_verification'; end if;
 end if;
 if result is null then
  select * into o from public.cakto_orders where order_id=j.order_id for update;
  if found then
   if o.external_product_id<>j.external_product_id or o.external_offer_id is distinct from j.external_offer_id or o.offer_type<>j.offer_type then result:='identity_mismatch';
   elsif st in ('refunded','chargedback') then
    update public.cakto_orders set status=st,verified_at=verified where order_id=j.order_id;
    update public.cakto_order_grants set revoked_at=coalesce(revoked_at,now()) where order_id=j.order_id;
    result:='revoked';
   elsif o.status in ('refunded','chargedback') then result:='terminal_order';
   else result:='already_delivered'; end if;
  elsif st in ('refunded','chargedback') then result:='terminal_without_delivery';
  elsif j.terminal_seen then result:='terminal_order';
  elsif j.event in ('refund','chargeback') then result:='status_review';
  elsif p_api->>'payment_type' is distinct from 'unique' or p_api->>'special_payment' is distinct from 'false' then result:='special_payment_review';
  elsif email is null or char_length(email)>254 or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then result:='customer_review';
  elsif curr is null or curr not in ('BRL','USD','EUR') or coalesce(p_api->>'amount_minor','') !~ '^[0-9]{1,12}$' or p_api->>'paid_at' is null then result:='amount_review';
  else
   amount:=(p_api->>'amount_minor')::bigint; paid_at:=(p_api->>'paid_at')::timestamptz;
   if paid_at>now()+interval '2 minutes' or amount<1 then result:='amount_review';
   else
    -- Freeze the approved rules and catalog rows while applying this order.
    lock table public.cakto_live_rules in share mode;
    perform 1 from public.cakto_live_rules r join public.catalog_products p on p.id=r.product_id
     where r.external_product_id=j.external_product_id and r.external_offer_id=j.external_offer_id and r.enabled for share of r,p;
    if not found then result:='offer_not_approved';
    elsif exists(select 1 from public.cakto_live_rules r join public.catalog_products p on p.id=r.product_id
     where r.external_product_id=j.external_product_id and r.external_offer_id=j.external_offer_id and r.enabled
     and (not p.active or r.currency<>curr or amount<r.minimum_minor)) then result:='offer_terms_mismatch';
    else
     select count(*),min(a.id::text)::uuid into cnt,u from auth.users a
      where lower(a.email)=email and a.deleted_at is null;
     if cnt=0 then return jsonb_build_object('result','needs_invite'); end if;
     if cnt<>1 or exists(select 1 from public.platform_admins a where a.user_id=u) then result:='customer_review';
     else
      insert into public.cakto_orders(order_id,user_id,external_product_id,external_offer_id,offer_type,status,amount_minor,currency,verified_at)
      values(j.order_id,u,j.external_product_id,j.external_offer_id,j.offer_type,'paid',amount,curr,verified);
      insert into public.cakto_order_grants(order_id,user_id,product_id,starts_at,expires_at)
      select j.order_id,u,r.product_id,least(paid_at,now()),case when r.duration_days is null then null else least(paid_at,now())+make_interval(days=>r.duration_days) end
      from public.cakto_live_rules r where r.external_product_id=j.external_product_id and r.external_offer_id=j.external_offer_id and r.enabled;
      if not found then raise exception 'Missing grants'; end if;
      result:='delivered';
     end if;
    end if;
   end if;
  end if;
 end if;
 update public.cakto_live_jobs set state=case when result in ('delivered','already_delivered','revoked','terminal_order','terminal_without_delivery') then 'done' else 'review' end,
  terminal_seen=terminal_seen or result in ('revoked','terminal_without_delivery','terminal_order'),outcome=result,lease_id=null,lease_until=null,updated_at=now() where order_id=j.order_id;
 return jsonb_build_object('result',result);
end $$;

-- Only service role may call these non-exposed functions / invoker wrappers.
revoke all on function bia_delivery_private.enqueue(jsonb),bia_delivery_private.claim(),bia_delivery_private.retry(text,uuid,text),bia_delivery_private.apply_order(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function bia_delivery_private.enqueue(jsonb),bia_delivery_private.claim(),bia_delivery_private.retry(text,uuid,text),bia_delivery_private.apply_order(text,uuid,jsonb) to service_role;
create function public.cakto_live_enqueue(p_events jsonb) returns integer language sql security invoker set search_path='' as $$ select bia_delivery_private.enqueue(p_events) $$;
create function public.cakto_live_claim() returns jsonb language sql security invoker set search_path='' as $$ select bia_delivery_private.claim() $$;
create function public.cakto_live_retry(p_order_id text,p_lease uuid,p_reason text) returns boolean language sql security invoker set search_path='' as $$ select bia_delivery_private.retry(p_order_id,p_lease,p_reason) $$;
create function public.cakto_live_apply(p_order_id text,p_lease uuid,p_api jsonb) returns jsonb language sql security invoker set search_path='' as $$ select bia_delivery_private.apply_order(p_order_id,p_lease,p_api) $$;
revoke all on function public.cakto_live_enqueue(jsonb),public.cakto_live_claim(),public.cakto_live_retry(text,uuid,text),public.cakto_live_apply(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cakto_live_enqueue(jsonb),public.cakto_live_claim(),public.cakto_live_retry(text,uuid,text),public.cakto_live_apply(text,uuid,jsonb) to service_role;
commit;

-- Six structural checks; no approved rules seeded and no order was processed.
select
 to_regclass('public.cakto_live_rules') is not null as rules_exists,
 to_regclass('public.cakto_live_jobs') is not null as queue_exists,
 (select count(*)=2 from pg_class where oid in(to_regclass('public.cakto_live_rules'),to_regclass('public.cakto_live_jobs')) and relrowsecurity) as rls_enabled,
 not has_function_privilege('authenticated','public.cakto_live_apply(text,uuid,jsonb)','EXECUTE') and not has_function_privilege('anon','public.cakto_live_enqueue(jsonb)','EXECUTE') as client_rpc_blocked,
 has_function_privilege('service_role','public.cakto_live_apply(text,uuid,jsonb)','EXECUTE') as server_rpc_enabled,
 not has_table_privilege('authenticated','public.cakto_orders','INSERT,UPDATE,DELETE') and not has_table_privilege('service_role','public.cakto_orders','INSERT,UPDATE,DELETE') as direct_order_writes_blocked;
