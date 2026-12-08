-- V2.2. ONLY project gntgpottpdtyrrytpaon. Requires V2.0/V2.1.
begin;
lock table public.pro_ingredients in share row exclusive mode;
alter table public.pro_ingredients add column min_stock_qty numeric(12,3) not null default 0 check(min_stock_qty between 0 and 100000000);
create table public.pro_stock_lots(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 ingredient_id uuid not null,
 lot_code text not null default '' check(char_length(lot_code)<=100),
 expires_on date,
 remaining numeric(12,3) not null check(remaining between 0 and 100000000),
 created_at timestamptz not null default now(),
 unique(workspace_id,id,ingredient_id),
 foreign key(workspace_id,ingredient_id) references public.pro_ingredients(workspace_id,id) on delete restrict
);
create table public.pro_stock_operations(
 id uuid primary key,
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 kind text not null check(kind in ('opening','receipt','exit','loss','adjustment','production')),
 payload jsonb not null,
 recipe_name text,
 batches integer,
 produced_qty bigint,
 created_at timestamptz not null default now(),
 unique(workspace_id,id)
);
create table public.pro_stock_movements(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 operation_id uuid not null,
 lot_id uuid not null,
 ingredient_id uuid not null,
 delta numeric(12,3) not null,
 balance_after numeric(12,3) not null check(balance_after>=0),
 created_at timestamptz not null default now(),
 foreign key(workspace_id,operation_id) references public.pro_stock_operations(workspace_id,id) on delete cascade,
 foreign key(workspace_id,lot_id,ingredient_id) references public.pro_stock_lots(workspace_id,id,ingredient_id) on delete restrict
);
create index pro_stock_lots_lookup on public.pro_stock_lots(workspace_id,ingredient_id,expires_on,created_at);
create index pro_stock_movements_recent on public.pro_stock_movements(workspace_id,created_at desc);
do $$
declare t text;
begin
 foreach t in array array['pro_stock_lots','pro_stock_operations','pro_stock_movements'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy own_read on public.%I for select to authenticated using (bia_pro_private.owner_access(workspace_id))',t);
 end loop;
end $$;
-- Preserve previous balance, with no invented expiry or purchase information.
do $$
declare i record; l uuid; op uuid;
begin
 for i in select workspace_id,id,stock_qty from public.pro_ingredients where stock_qty>0 loop
  insert into public.pro_stock_lots(workspace_id,ingredient_id,lot_code,remaining)
   values(i.workspace_id,i.id,'Saldo inicial',i.stock_qty) returning id into l;
  op:=gen_random_uuid();
  insert into public.pro_stock_operations(id,workspace_id,kind,payload) values(op,i.workspace_id,'opening','{}');
  insert into public.pro_stock_movements(workspace_id,operation_id,lot_id,ingredient_id,delta,balance_after)
   values(i.workspace_id,op,l,i.id,i.stock_qty,i.stock_qty);
 end loop;
end $$;
-- Stock must only change through the controlled operation; new ingredients start at zero.
revoke insert,update on public.pro_ingredients from authenticated;
revoke update(stock_qty) on public.pro_ingredients from authenticated;
grant insert(workspace_id,name,kind,unit,pack_qty,pack_price,price_known,min_stock_qty),
 update(name,kind,pack_qty,pack_price,price_known,min_stock_qty) on public.pro_ingredients to authenticated;

create function bia_pro_private.stock_apply(w uuid,p jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 op uuid; k text; old public.pro_stock_operations%rowtype;
 iid uuid; lid uuid; rid uuid; qty numeric; diff numeric; remain numeric;
 expiry date; code text; note text; b integer; r public.pro_recipes%rowtype;
 l public.pro_stock_lots%rowtype; item record; today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 if auth.uid() is null or not bia_pro_private.owner_access(w) then raise exception 'Workspace denied' using errcode='42501'; end if;
 if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p)>8192 then raise exception 'Invalid operation'; end if;
 op:=(p->>'id')::uuid;k:=p->>'kind';note:=coalesce(p->>'notes','');
 if op is null or k is null or k not in ('receipt','exit','loss','adjustment','production') or char_length(note)>500 then raise exception 'Invalid operation'; end if;
 perform pg_catalog.pg_advisory_xact_lock(71306,pg_catalog.hashtext(w::text));
 select * into old from public.pro_stock_operations where workspace_id=w and id=op;
 if found then
  if old.payload is distinct from p then raise exception 'Operation ID conflict'; end if;
  return op;
 end if;
 if k='production' then
  rid:=(p->>'recipe_id')::uuid;
  if coalesce(p->>'batches','') !~ '^[1-9][0-9]{0,3}$' then raise exception 'Invalid batch count'; end if;
  b:=(p->>'batches')::integer;
  if b>1000 then raise exception 'Invalid batch count'; end if;
  select * into r from public.pro_recipes where workspace_id=w and id=rid for share;
  if not found then raise exception 'Recipe unavailable'; end if;
  insert into public.pro_stock_operations(id,workspace_id,kind,payload,recipe_name,batches,produced_qty)
   values(op,w,k,p,r.name,b,b::bigint*r.yield_qty);
  -- Read the recipe as a single statement snapshot. All consumption is atomic.
  for item in select ri.ingredient_id,ri.qty*b as needed from public.pro_recipe_items ri
   where ri.workspace_id=w and ri.recipe_id=rid order by ri.ingredient_id loop
   iid:=item.ingredient_id;qty:=item.needed;
   perform 1 from public.pro_ingredients i where i.workspace_id=w and i.id=iid for update;
   if not found then raise exception 'Ingredient unavailable'; end if;
   remain:=qty;
   for l in select * from public.pro_stock_lots s where s.workspace_id=w and s.ingredient_id=iid and s.remaining>0
    and (s.expires_on is null or s.expires_on>=today)
    order by s.expires_on asc nulls last,s.created_at,s.id for update loop
    diff:=least(remain,l.remaining);
    update public.pro_stock_lots set remaining=remaining-diff where workspace_id=w and id=l.id;
    insert into public.pro_stock_movements(workspace_id,operation_id,lot_id,ingredient_id,delta,balance_after)
     values(w,op,l.id,iid,-diff,l.remaining-diff);
    remain:=remain-diff;exit when remain=0;
   end loop;
   if remain>0 then raise exception 'Insufficient usable stock'; end if;
   update public.pro_ingredients set stock_qty=stock_qty-qty where workspace_id=w and id=iid;
  end loop;
  if not exists(select 1 from public.pro_stock_movements m where m.workspace_id=w and m.operation_id=op) then raise exception 'Empty recipe'; end if;
 else
  if coalesce(p->>'quantity','') !~ '^[0-9]{1,9}(\.[0-9]{1,3})?$' then raise exception 'Invalid quantity'; end if;
  qty:=(p->>'quantity')::numeric;
  if qty>100000000 or (qty=0 and k<>'adjustment') then raise exception 'Invalid quantity'; end if;
  if k='receipt' then
   iid:=(p->>'ingredient_id')::uuid; code:=coalesce(p->>'lot_code',''); expiry:=(nullif(p->>'expires_on',''))::date;
   if char_length(code)>100 or (expiry is not null and (expiry<today or expiry>'2100-12-31'::date)) then raise exception 'Invalid lot'; end if;
   perform 1 from public.pro_ingredients i where i.workspace_id=w and i.id=iid for update;
   if not found then raise exception 'Ingredient unavailable'; end if;
   insert into public.pro_stock_lots(workspace_id,ingredient_id,lot_code,expires_on,remaining)
    values(w,iid,code,expiry,qty) returning id into lid;
   diff:=qty;remain:=qty;
  else
   lid:=(p->>'lot_id')::uuid;
   select * into l from public.pro_stock_lots s where s.workspace_id=w and s.id=lid for update;
   if not found then raise exception 'Lot unavailable'; end if;
   iid:=l.ingredient_id;
   perform 1 from public.pro_ingredients i where i.workspace_id=w and i.id=iid for update;
   if not found then raise exception 'Ingredient unavailable'; end if;
   diff:=case when k='adjustment' then qty-l.remaining else -qty end;remain:=l.remaining+diff;
   if remain<0 then raise exception 'Insufficient lot stock'; end if;
   update public.pro_stock_lots set remaining=remain where workspace_id=w and id=lid;
  end if;
  insert into public.pro_stock_operations(id,workspace_id,kind,payload) values(op,w,k,p);
  insert into public.pro_stock_movements(workspace_id,operation_id,lot_id,ingredient_id,delta,balance_after) values(w,op,lid,iid,diff,remain);
  update public.pro_ingredients set stock_qty=stock_qty+diff where workspace_id=w and id=iid;
 end if;
 if not bia_pro_private.owner_access(w) then raise exception 'Workspace denied' using errcode='42501'; end if;
 return op;
end $$;
revoke all on function bia_pro_private.stock_apply(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function bia_pro_private.stock_apply(uuid,jsonb) to authenticated;
create function public.pro_stock_apply(p_workspace uuid,p_operation jsonb)
returns uuid language sql security invoker set search_path=''
as $$ select bia_pro_private.stock_apply(p_workspace,p_operation) $$;
revoke all on function public.pro_stock_apply(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pro_stock_apply(uuid,jsonb) to authenticated;

-- A single snapshot for lot balances and recent operation/movement history.
create function public.pro_stock_snapshot(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$
 select case when bia_pro_private.owner_access(p_workspace) then jsonb_build_object(
  'today',(now() at time zone 'America/Sao_Paulo')::date,
  'lots',coalesce((select jsonb_agg(to_jsonb(l)) from (select * from public.pro_stock_lots where workspace_id=p_workspace and remaining>0 order by expires_on asc nulls last,created_at,id limit 5001) l),'[]'::jsonb),
  'operations',coalesce((select jsonb_agg(to_jsonb(o)) from (select id,kind,recipe_name,batches,produced_qty,created_at,payload->>'notes' as notes from public.pro_stock_operations where workspace_id=p_workspace order by created_at desc,id limit 100) o),'[]'::jsonb),
  'movements',coalesce((select jsonb_agg(to_jsonb(m)) from (select m.operation_id,m.ingredient_id,m.lot_id,m.delta,m.balance_after,m.created_at,l.lot_code from public.pro_stock_movements m join public.pro_stock_lots l on l.workspace_id=m.workspace_id and l.id=m.lot_id where m.workspace_id=p_workspace order by m.created_at desc,m.id limit 300) m),'[]'::jsonb)
 ) else null end
$$;
revoke all on function public.pro_stock_snapshot(uuid) from public,anon,authenticated,service_role;
grant execute on function public.pro_stock_snapshot(uuid) to authenticated;
commit;
notify pgrst, 'reload schema';
select
 to_regclass('public.pro_stock_lots') is not null as lots_exists,
 to_regclass('public.pro_stock_operations') is not null as operations_exists,
 to_regclass('public.pro_stock_movements') is not null as movements_exists,
 (select count(*)=3 from pg_class where oid in('public.pro_stock_lots'::regclass,'public.pro_stock_operations'::regclass,'public.pro_stock_movements'::regclass) and relrowsecurity) as rls_enabled,
 not has_table_privilege('anon','public.pro_stock_lots','SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('anon','public.pro_stock_operations','SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('anon','public.pro_stock_movements','SELECT,INSERT,UPDATE,DELETE') as anon_blocked,
 not has_table_privilege('authenticated','public.pro_stock_lots','INSERT,UPDATE,DELETE') and not has_table_privilege('authenticated','public.pro_stock_movements','INSERT,UPDATE,DELETE') and not has_table_privilege('authenticated','public.pro_stock_operations','INSERT,UPDATE,DELETE') as direct_writes_blocked,
 not has_column_privilege('authenticated','public.pro_ingredients','stock_qty','INSERT') and not has_column_privilege('authenticated','public.pro_ingredients','stock_qty','UPDATE') as physical_balance_protected,
 has_function_privilege('authenticated','public.pro_stock_apply(uuid,jsonb)','EXECUTE') and not has_function_privilege('anon','public.pro_stock_apply(uuid,jsonb)','EXECUTE') as guarded_mutation,
 not exists(select 1 from public.pro_ingredients i where i.stock_qty<>coalesce((select sum(l.remaining) from public.pro_stock_lots l where l.workspace_id=i.workspace_id and l.ingredient_id=i.id),0)) as balances_reconciled;
