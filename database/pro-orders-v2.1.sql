-- V2.1 — customers and orders. Only gntgpottpdtyrrytpaon.
-- Requires V2.0. Does not mutate existing recipes, grants, cash or stock.
begin;
create table public.pro_customers(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null check(char_length(trim(name)) between 1 and 160),
 phone text not null default '' check(char_length(phone)<=40),
 notes text not null default '' check(char_length(notes)<=1000),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 unique(workspace_id,id)
);
create table public.pro_orders(
 id uuid primary key,
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 customer_id uuid not null,
 due_date date not null check(due_date between '2000-01-01'::date and '2100-12-31'::date),
 status text not null check(status in ('quote','confirmed','production','ready','delivered','canceled')),
 notes text not null default '' check(char_length(notes)<=1000),
 total_minor bigint not null check(total_minor between 0 and 5000000000000),
 received_minor bigint not null check(received_minor between 0 and total_minor),
 version integer not null default 1 check(version>0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(workspace_id,id),
 foreign key(workspace_id,customer_id) references public.pro_customers(workspace_id,id) on delete restrict
);
create table public.pro_order_items(
 workspace_id uuid not null,
 order_id uuid not null,
 recipe_id uuid not null,
 recipe_name text not null check(char_length(recipe_name) between 1 and 160),
 quantity integer not null check(quantity between 1 and 100000),
 unit_price_minor bigint not null check(unit_price_minor between 0 and 100000000),
 primary key(workspace_id,order_id,recipe_id),
 foreign key(workspace_id,order_id) references public.pro_orders(workspace_id,id) on delete cascade,
 foreign key(workspace_id,recipe_id) references public.pro_recipes(workspace_id,id) on delete restrict
);
create index pro_orders_due_idx on public.pro_orders(workspace_id,due_date,status);
create index pro_order_items_recipe_idx on public.pro_order_items(workspace_id,recipe_id);
do $$
declare t text;
begin
 foreach t in array array['pro_customers','pro_orders','pro_order_items'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy own_read on public.%I for select to authenticated using (bia_pro_private.owner_access(workspace_id))',t);
 end loop;
end $$;
grant insert(workspace_id,name,phone,notes,active),update(name,phone,notes,active) on public.pro_customers to authenticated;
create policy own_customer_insert on public.pro_customers for insert to authenticated with check(bia_pro_private.owner_access(workspace_id));
create policy own_customer_update on public.pro_customers for update to authenticated using(bia_pro_private.owner_access(workspace_id)) with check(bia_pro_private.owner_access(workspace_id));

-- Order + lines are committed atomically; price, customer and recipe links are validated.
-- All identity checks derive from auth.uid() and explicit same-workspace predicates.
create function bia_pro_private.save_order(p_workspace uuid,p_order jsonb,p_items jsonb)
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
revoke all on function bia_pro_private.save_order(uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function bia_pro_private.save_order(uuid,jsonb,jsonb) to authenticated;
create function public.pro_save_order(p_workspace uuid,p_order jsonb,p_items jsonb)
returns uuid language sql security invoker set search_path=''
as $$ select bia_pro_private.save_order(p_workspace,p_order,p_items) $$;
revoke all on function public.pro_save_order(uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pro_save_order(uuid,jsonb,jsonb) to authenticated;
commit;
notify pgrst, 'reload schema';
-- 7 structural checks, not a substitute for live authorization/transaction tests.
select
 to_regclass('public.pro_customers') is not null as customers_exists,
 to_regclass('public.pro_orders') is not null as orders_exists,
 to_regclass('public.pro_order_items') is not null as items_exists,
 (select count(*)=3 from pg_class where oid in('public.pro_customers'::regclass,'public.pro_orders'::regclass,'public.pro_order_items'::regclass) and relrowsecurity) as rls_enabled,
 not has_table_privilege('anon','public.pro_orders','SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('anon','public.pro_customers','SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('anon','public.pro_order_items','SELECT,INSERT,UPDATE,DELETE') as anon_blocked,
 not has_table_privilege('authenticated','public.pro_orders','INSERT,UPDATE,DELETE') and not has_table_privilege('authenticated','public.pro_order_items','INSERT,UPDATE,DELETE') as direct_order_writes_blocked,
 has_function_privilege('authenticated','public.pro_save_order(uuid,jsonb,jsonb)','EXECUTE') and not has_function_privilege('anon','public.pro_save_order(uuid,jsonb,jsonb)','EXECUTE') as guarded_rpc;
