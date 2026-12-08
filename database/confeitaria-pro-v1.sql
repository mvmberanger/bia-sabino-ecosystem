-- Confeitaria PRO MVP. Execute once ONLY in project gntgpottpdtyrrytpaon.
-- Requires foundation-v1 and admin-v1.3-security. No existing grants changed.
begin;
create schema bia_pro_private;
revoke all on schema bia_pro_private from public,anon,authenticated;
grant usage on schema bia_pro_private to authenticated;
create table bia_pro_private.personal_workspaces (
 user_id uuid primary key references auth.users(id) on delete cascade,
 workspace_id uuid unique not null references public.workspaces(id) on delete cascade
);
alter table bia_pro_private.personal_workspaces enable row level security;
revoke all on bia_pro_private.personal_workspaces from public,anon,authenticated;
create function bia_pro_private.has_pro()
returns boolean language sql stable security invoker set search_path=''
as $$
 select exists(select 1 from public.entitlements e join public.catalog_products p on p.id=e.product_id
 where e.user_id=(select auth.uid()) and p.slug='confeitaria-pro' and p.active
 and e.status='active' and e.starts_at<=now() and (e.expires_at is null or e.expires_at>now()))
$$;
revoke all on function bia_pro_private.has_pro() from public,anon,authenticated;
grant execute on function bia_pro_private.has_pro() to authenticated;
create function bia_pro_private.owner_access(w uuid)
returns boolean language sql stable security invoker set search_path=''
as $$
 select bia_pro_private.has_pro() and exists(select 1 from public.workspace_members m
 where m.workspace_id=w and m.user_id=(select auth.uid()) and m.role='owner')
$$;
revoke all on function bia_pro_private.owner_access(uuid) from public,anon,authenticated;
grant execute on function bia_pro_private.owner_access(uuid) to authenticated;

-- Provision only a workspace for the authenticated account itself; no caller-selected identity.
create function bia_pro_private.ensure_workspace()
returns uuid language plpgsql volatile security definer set search_path=''
as $$
declare w uuid; u uuid := auth.uid();
begin
 if u is null or not bia_pro_private.has_pro() or not exists(select 1 from auth.users a where a.id=u and a.email_confirmed_at is not null)
 then raise exception 'PRO access required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(71303,pg_catalog.hashtext(u::text));
 select workspace_id into w from bia_pro_private.personal_workspaces where user_id=u;
 if w is null then
  insert into public.workspaces(name) values('Minha confeitaria') returning id into w;
  insert into public.workspace_members(workspace_id,user_id,role) values(w,u,'owner');
  insert into bia_pro_private.personal_workspaces(user_id,workspace_id) values(u,w);
 end if;
 if not bia_pro_private.owner_access(w) then raise exception 'Workspace unavailable' using errcode='42501'; end if;
 return w;
end $$;
revoke all on function bia_pro_private.ensure_workspace() from public,anon,authenticated;
grant execute on function bia_pro_private.ensure_workspace() to authenticated;
create function public.pro_ensure_workspace()
returns uuid language sql volatile security invoker set search_path=''
as $$ select bia_pro_private.ensure_workspace() $$;
revoke all on function public.pro_ensure_workspace() from public,anon,authenticated;
grant execute on function public.pro_ensure_workspace() to authenticated;

create table public.pro_settings(
 workspace_id uuid primary key references public.workspaces(id) on delete cascade,
 region text not null default '' check(char_length(region)<=120)
);
create table public.pro_ingredients(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null check(char_length(name) between 1 and 120),
 kind text not null check(kind in ('ingredient','packaging')),
 unit text not null check(unit in ('g','ml','un')),
 pack_qty numeric(12,3) not null check(pack_qty>=0.001 and pack_qty<=1000000),
 pack_price numeric(12,4) not null check(pack_price>=0 and pack_price<=1000000),
 stock_qty numeric(12,3) not null default 0 check(stock_qty>=0 and stock_qty<=100000000),
 unique(workspace_id,id)
);
create table public.pro_recipes(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null check(char_length(name) between 1 and 160),
 yield_qty integer not null check(yield_qty between 1 and 100000),
 overhead numeric(12,4) not null default 0 check(overhead>=0 and overhead<=1000000),
 margin numeric(5,2) not null default 30 check(margin>=0 and margin<100),
 fee numeric(5,2) not null default 0 check(fee>=0 and fee<100),
 planned_qty integer not null default 0 check(planned_qty between 0 and 100000),
 check(margin+fee<100),
 unique(workspace_id,id)
);
create table public.pro_recipe_items(
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 recipe_id uuid not null,
 ingredient_id uuid not null,
 qty numeric(12,3) not null check(qty>=0.001 and qty<=1000000),
 primary key(workspace_id,recipe_id,ingredient_id),
 foreign key(workspace_id,recipe_id) references public.pro_recipes(workspace_id,id) on delete cascade,
 foreign key(workspace_id,ingredient_id) references public.pro_ingredients(workspace_id,id) on delete restrict
);
create index pro_recipe_items_ingredient_idx on public.pro_recipe_items(workspace_id,ingredient_id);
-- All reads and writes require current PRO access and ownership. Direct API
-- requests cannot reference another workspace through composite foreign keys.
do $$
declare t text;
begin
 foreach t in array array['pro_settings','pro_ingredients','pro_recipes','pro_recipe_items'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  execute format('create policy pro_owner on public.%I for all to authenticated using (bia_pro_private.owner_access(workspace_id)) with check (bia_pro_private.owner_access(workspace_id))',t);
 end loop;
end $$;
-- Freeze ingredient base unit after insert, so existing recipes cannot be silently reinterpreted.
revoke update on public.pro_ingredients from authenticated;
grant update(name,kind,pack_qty,pack_price,stock_qty) on public.pro_ingredients to authenticated;
commit;
