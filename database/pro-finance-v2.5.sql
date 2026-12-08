-- V2.5 agenda and cash. Only project gntgpottpdtyrrytpaon. Requires V2.1.
begin;
create table public.pro_finance_bills(
 id uuid primary key,
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160),
 day date not null check(day between '2000-01-01'::date and '2100-12-31'::date),
 amount_minor bigint not null check(amount_minor between 1 and 5000000000000),
 status text not null default 'open' check(status in ('open','paid','canceled')),
 created_at timestamptz not null default now(),
 unique(workspace_id,id)
);
create table public.pro_cash_entries(
 id uuid primary key,
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 kind text not null check(kind in ('receipt','refund','income','expense','bill_payment')),
 day date not null check(day between '2000-01-01'::date and '2100-12-31'::date),
 amount_minor bigint not null check(amount_minor between 1 and 5000000000000),
 title text not null default '' check(char_length(title)<=160),
 order_id uuid,
 bill_id uuid,
 payload jsonb not null,
 created_at timestamptz not null default now(),
 foreign key(workspace_id,order_id) references public.pro_orders(workspace_id,id) on delete restrict,
 foreign key(workspace_id,bill_id) references public.pro_finance_bills(workspace_id,id) on delete restrict,
 check((kind in ('receipt','refund'))=(order_id is not null)),
 check((kind='bill_payment')=(bill_id is not null)),
 unique(workspace_id,bill_id)
);
create table public.pro_agenda_tasks(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160),
 day date not null check(day between '2000-01-01'::date and '2100-12-31'::date),
 notes text not null default '' check(char_length(notes)<=500),
 done boolean not null default false
);
create index pro_cash_day_idx on public.pro_cash_entries(workspace_id,day,id);
create index pro_bills_day_idx on public.pro_finance_bills(workspace_id,day,status);
create index pro_tasks_day_idx on public.pro_agenda_tasks(workspace_id,day,id);
do $$
declare t text;
begin
 foreach t in array array['pro_finance_bills','pro_cash_entries','pro_agenda_tasks'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy own_read on public.%I for select to authenticated using (bia_pro_private.owner_access(workspace_id))',t);
 end loop;
end $$;
grant insert(workspace_id,title,day,notes,done),update(title,day,notes,done) on public.pro_agenda_tasks to authenticated;
create policy own_task_insert on public.pro_agenda_tasks for insert to authenticated with check(bia_pro_private.owner_access(workspace_id));
create policy own_task_update on public.pro_agenda_tasks for update to authenticated using(bia_pro_private.owner_access(workspace_id)) with check(bia_pro_private.owner_access(workspace_id));
-- Preserve historical order balances; they are not backdated cash events.
alter table public.pro_orders add column legacy_received_minor bigint not null default 0 check(legacy_received_minor>=0);
update public.pro_orders set legacy_received_minor=received_minor where received_minor>0;
create or replace function bia_pro_private.save_order(p_workspace uuid,p_order jsonb,p_items jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 oid uuid; cid uuid; due date; st text; note text; ver integer; paid bigint; total bigint:=0;
 i jsonb; rid uuid; qty integer; price bigint; recname text; ids uuid[]:=array[]::uuid[];
 current_order public.pro_orders%rowtype;
begin
 if auth.uid() is null or not bia_pro_private.owner_access(p_workspace) then raise exception 'Workspace denied' using errcode='42501'; end if;
 if jsonb_typeof(p_order) is distinct from 'object' or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Invalid order'; end if;
 if jsonb_array_length(p_items) not between 1 and 50 then raise exception 'Invalid line count'; end if;
 oid:=(p_order->>'id')::uuid; cid:=(p_order->>'customer_id')::uuid; due:=(p_order->>'due_date')::date;
 st:=p_order->>'status'; note:=coalesce(p_order->>'notes','');
 if coalesce(p_order->>'version','') !~ '^[0-9]{1,9}$' or coalesce(p_order->>'received_minor','') !~ '^[0-9]{1,13}$' then raise exception 'Invalid numeric fields'; end if;
 ver:=(p_order->>'version')::integer; paid:=(p_order->>'received_minor')::bigint;
 if oid is null or cid is null or due is null or due not between '2000-01-01'::date and '2100-12-31'::date
 or st is null or st not in ('quote','confirmed','production','ready','delivered','canceled')
 or char_length(note)>1000 then raise exception 'Invalid order fields'; end if;
 perform pg_catalog.pg_advisory_xact_lock(71305,pg_catalog.hashtext(p_workspace::text));
 select * into current_order from public.pro_orders where workspace_id=p_workspace and id=oid for update;
 if found then
  if current_order.version<>ver or current_order.status in ('delivered','canceled') then raise exception 'Stale or closed order'; end if;
 else
  if ver<>0 or st in ('delivered','canceled') then raise exception 'Invalid initial order'; end if;
 end if;
 if not exists(select 1 from public.pro_customers c where c.workspace_id=p_workspace and c.id=cid and (c.active or current_order.customer_id=cid)) then raise exception 'Customer unavailable'; end if;
 for i in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(i) is distinct from 'object' or coalesce(i->>'quantity','') !~ '^[1-9][0-9]{0,5}$' or coalesce(i->>'unit_price_minor','') !~ '^[0-9]{1,9}$' then raise exception 'Invalid item'; end if;
  rid:=(i->>'recipe_id')::uuid; qty:=(i->>'quantity')::integer; price:=(i->>'unit_price_minor')::bigint;
  if rid is null or rid=any(ids) or qty>100000 or price>100000000 then raise exception 'Invalid item values'; end if;
  perform 1 from public.pro_recipes r where r.workspace_id=p_workspace and r.id=rid for share;
  if not found then raise exception 'Recipe unavailable'; end if;
  ids:=array_append(ids,rid); total:=total+qty::bigint*price;
 end loop;
 if paid<>coalesce(current_order.received_minor,0) then raise exception 'Register payments through finance'; end if;
 if paid>total or total>5000000000000 then raise exception 'Invalid received amount or total'; end if;
 if not bia_pro_private.owner_access(p_workspace) then raise exception 'Workspace denied' using errcode='42501'; end if;
 if ver=0 then
  insert into public.pro_orders(id,workspace_id,customer_id,due_date,status,notes,total_minor,received_minor)
  values(oid,p_workspace,cid,due,st,note,total,paid);
 else
  update public.pro_orders set customer_id=cid,due_date=due,status=st,notes=note,total_minor=total,received_minor=paid,version=ver+1,updated_at=now()
  where workspace_id=p_workspace and id=oid and version=ver;
  if not found then raise exception 'Stale order'; end if;
 end if;
 -- Upsert retains original snapshot name for existing line; remove only lines omitted by caller.
 for i in select value from jsonb_array_elements(p_items) loop
  rid:=(i->>'recipe_id')::uuid;
  select name into recname from public.pro_recipes where workspace_id=p_workspace and id=rid;
  insert into public.pro_order_items(workspace_id,order_id,recipe_id,recipe_name,quantity,unit_price_minor)
  values(p_workspace,oid,rid,recname,(i->>'quantity')::integer,(i->>'unit_price_minor')::bigint)
  on conflict(workspace_id,order_id,recipe_id) do update set quantity=excluded.quantity,unit_price_minor=excluded.unit_price_minor;
 end loop;
 delete from public.pro_order_items where workspace_id=p_workspace and order_id=oid and not(recipe_id=any(ids));
 return oid;
end $$;

create function bia_pro_private.finance_apply(w uuid,p jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare op uuid; k text; d date; amount bigint; title text; oid uuid; bid uuid;
 o public.pro_orders%rowtype; b public.pro_finance_bills%rowtype; prev public.pro_cash_entries%rowtype;
begin
 if auth.uid() is null or not bia_pro_private.owner_access(w) then raise exception 'Workspace denied' using errcode='42501'; end if;
 if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p)>4096 then raise exception 'Invalid operation'; end if;
 op:=(p->>'id')::uuid;k:=p->>'kind';title:=coalesce(p->>'title','');
 if op is null or k is null or k not in ('receipt','refund','income','expense','bill_payment','bill_create','bill_cancel') or char_length(title)>160 then raise exception 'Invalid operation'; end if;
 perform pg_catalog.pg_advisory_xact_lock(71305,pg_catalog.hashtext(w::text));
 if k='bill_create' then
  if coalesce(p->>'amount_minor','') !~ '^[1-9][0-9]{0,12}$' then raise exception 'Invalid amount'; end if;
  amount:=(p->>'amount_minor')::bigint;d:=(p->>'day')::date;
  if amount>5000000000000 or d is null or char_length(trim(title))=0 then raise exception 'Invalid bill'; end if;
  select * into b from public.pro_finance_bills where workspace_id=w and id=op;
  if found then
   if b.amount_minor<>amount or b.day<>d or b.title<>title then raise exception 'Operation conflict'; end if;
   return op;
  end if;
  insert into public.pro_finance_bills(id,workspace_id,title,day,amount_minor) values(op,w,title,d,amount);
  return op;
 end if;
 if k='bill_cancel' then
  select * into b from public.pro_finance_bills where workspace_id=w and id=op for update;
  if not found or b.status='paid' then raise exception 'Bill unavailable'; end if;
  update public.pro_finance_bills set status='canceled' where workspace_id=w and id=op;
  return op;
 end if;
 select * into prev from public.pro_cash_entries where workspace_id=w and id=op;
 if found then
  if prev.payload is distinct from p then raise exception 'Operation conflict'; end if;
  return op;
 end if;
 d:=(p->>'day')::date;
 if d is null or d>'2100-12-31'::date or d<'2000-01-01'::date or d>(now() at time zone 'America/Sao_Paulo')::date then raise exception 'Invalid cash date'; end if;
 if k='bill_payment' then
  bid:=(p->>'bill_id')::uuid;
  select * into b from public.pro_finance_bills where workspace_id=w and id=bid for update;
  if not found or b.status<>'open' then raise exception 'Bill not open'; end if;
  amount:=b.amount_minor;title:=b.title;
  update public.pro_finance_bills set status='paid' where workspace_id=w and id=bid;
 else
  if coalesce(p->>'amount_minor','') !~ '^[1-9][0-9]{0,12}$' then raise exception 'Invalid amount'; end if;
  amount:=(p->>'amount_minor')::bigint;
  if amount>5000000000000 then raise exception 'Invalid amount'; end if;
  if k in ('receipt','refund') then
   oid:=(p->>'order_id')::uuid;
   select * into o from public.pro_orders where workspace_id=w and id=oid for update;
   if not found then raise exception 'Order unavailable'; end if;
   if k='receipt' and (o.status in ('quote','canceled') or amount>o.total_minor-o.received_minor) then raise exception 'Invalid receipt'; end if;
   if k='refund' and amount>o.received_minor then raise exception 'Invalid refund'; end if;
   update public.pro_orders set received_minor=received_minor+case when k='receipt' then amount else -amount end,version=version+1,updated_at=now() where workspace_id=w and id=oid;
  elsif char_length(trim(title))=0 then raise exception 'Description required';
  end if;
 end if;
 insert into public.pro_cash_entries(id,workspace_id,kind,day,amount_minor,title,order_id,bill_id,payload)
 values(op,w,k,d,amount,title,oid,bid,p);
 if not bia_pro_private.owner_access(w) then raise exception 'Workspace denied' using errcode='42501'; end if;
 return op;
end $$;
revoke all on function bia_pro_private.finance_apply(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function bia_pro_private.finance_apply(uuid,jsonb) to authenticated;
create function public.pro_finance_apply(p_workspace uuid,p_operation jsonb)
returns uuid language sql security invoker set search_path=''
as $$ select bia_pro_private.finance_apply(p_workspace,p_operation) $$;
revoke all on function public.pro_finance_apply(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pro_finance_apply(uuid,jsonb) to authenticated;
commit;
notify pgrst,'reload schema';
select to_regclass('public.pro_cash_entries') is not null as cash_exists,
 to_regclass('public.pro_finance_bills') is not null as bills_exists,
 to_regclass('public.pro_agenda_tasks') is not null as tasks_exists,
 (select count(*)=3 from pg_class where oid in('public.pro_cash_entries'::regclass,'public.pro_finance_bills'::regclass,'public.pro_agenda_tasks'::regclass) and relrowsecurity) as rls,
 not has_table_privilege('anon','public.pro_cash_entries','SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('anon','public.pro_finance_bills','SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('anon','public.pro_agenda_tasks','SELECT,INSERT,UPDATE,DELETE') as anon_blocked,
 not has_table_privilege('authenticated','public.pro_cash_entries','INSERT,UPDATE,DELETE') and not has_table_privilege('authenticated','public.pro_finance_bills','INSERT,UPDATE,DELETE') as direct_finance_writes_blocked,
 has_function_privilege('authenticated','public.pro_finance_apply(uuid,jsonb)','EXECUTE') and not has_function_privilege('anon','public.pro_finance_apply(uuid,jsonb)','EXECUTE') as guarded_rpc,
 pg_get_functiondef('bia_pro_private.save_order(uuid,jsonb,jsonb)'::regprocedure) like '%Register payments through finance%' as order_receipt_guard,
 not exists(select 1 from public.pro_orders where legacy_received_minor<>received_minor) as legacy_balances_preserved;
