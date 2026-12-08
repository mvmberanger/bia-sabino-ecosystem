-- V2.8 Cakto reconciliation hardening; target gntgpottpdtyrrytpaon.
-- Apply with live delivery DISABLED. No payment or entitlement is changed by migration.
begin;
create or replace function bia_delivery_private.enqueue(p_events jsonb)
returns integer language plpgsql security definer set search_path=''
as $$
declare x jsonb; n integer:=0;
begin
 if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) not between 1 and 50 then raise exception 'Invalid events'; end if;
 for x in select value from jsonb_array_elements(p_events) loop
  if x->>'event' not in ('purchase_approved','refund','chargeback') or x->>'event' is null then raise exception 'Invalid event'; end if;
  insert into public.cakto_live_jobs as existing(order_id,external_product_id,external_offer_id,offer_type,event)
  values(x->>'order_id',x->>'external_product_id',x->>'external_offer_id',x->>'offer_type',x->>'event')
  on conflict(order_id) do update set event=case when existing.event in ('refund','chargeback') and excluded.event='purchase_approved' then existing.event else excluded.event end,generation=existing.generation+1,state='pending',attempts=0,
   next_attempt_at=now(),lease_id=null,lease_until=null,outcome=null,updated_at=now()
  where existing.external_product_id=excluded.external_product_id
   and existing.external_offer_id=excluded.external_offer_id and existing.offer_type=excluded.offer_type;
  if not found then raise exception 'Order identity mismatch'; end if;
  n:=n+1;
 end loop;
 return n;
end $$;

create or replace function bia_delivery_private.apply_order(p_order_id text,p_lease uuid,p_api jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare j public.cakto_live_jobs%rowtype; o public.cakto_orders%rowtype;
 u uuid; cnt integer; result text; st text:=p_api->>'status';
 buyer_email text:=lower(trim(p_api->>'email')); amount bigint;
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
 if result is null and j.event in ('refund','chargeback') and st='paid' then
  return jsonb_build_object('result','awaiting_terminal');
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
  elsif buyer_email is null or char_length(buyer_email)>254 or buyer_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then result:='customer_review';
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
      where lower(a.email)=buyer_email and a.deleted_at is null;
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


commit;
notify pgrst,'reload schema';
select pg_get_functiondef('bia_delivery_private.enqueue(jsonb)'::regprocedure) like '%existing.event in (%' as terminal_event_priority,
 pg_get_functiondef('bia_delivery_private.apply_order(text,uuid,jsonb)'::regprocedure) like '%awaiting_terminal%' as delayed_terminal_guard,
 not has_function_privilege('authenticated','public.cakto_live_apply(text,uuid,jsonb)','EXECUTE') as client_blocked,
 has_function_privilege('service_role','public.cakto_live_apply(text,uuid,jsonb)','EXECUTE') as worker_allowed;
