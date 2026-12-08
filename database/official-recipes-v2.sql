-- V2.0 official recipe library. Target gntgpottpdtyrrytpaon only.
-- Requires Academy V1.4, PRO V1 and effective access V1.8.
begin;
create function bia_pro_private.valid_official_items(items jsonb)
returns boolean language plpgsql immutable set search_path=''
as $$
declare i jsonb; n integer; distinct_n integer;
begin
 if jsonb_typeof(items) is distinct from 'array' then return false; end if;
 n:=jsonb_array_length(items);
 if n>80 then return false; end if;
 for i in select value from jsonb_array_elements(items) loop
  if jsonb_typeof(i) is distinct from 'object' or jsonb_typeof(i->'name') is distinct from 'string'
   or char_length(trim(i->>'name')) not between 1 and 120 or trim(i->>'name')<>i->>'name'
   or coalesce(i->>'kind','') not in ('ingredient','packaging')
   or coalesce(i->>'unit','') not in ('g','ml','un')
   or coalesce(i->>'qty','') !~ '^[0-9]{1,7}(\.[0-9]{1,3})?$' then return false; end if;
  if (i->>'qty')::numeric not between 0.001 and 1000000 then return false; end if;
 end loop;
 select count(distinct (lower(value->>'name'),value->>'kind',value->>'unit')) into distinct_n from jsonb_array_elements(items);
 return n=distinct_n;
end $$;
revoke all on function bia_pro_private.valid_official_items(jsonb) from public,anon,authenticated;
grant execute on function bia_pro_private.valid_official_items(jsonb) to authenticated;
create table public.official_recipes(
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(trim(name)) between 1 and 160),
 yield_qty integer not null check(yield_qty between 1 and 100000),
 preparation text not null default '' check(char_length(preparation)<=4000),
 lesson_id uuid references public.academy_lessons(id) on delete set null,
 items jsonb not null default '[]'::jsonb check(bia_pro_private.valid_official_items(items)),
 published boolean not null default false,
 check(not published or jsonb_array_length(items)>0)
);
alter table public.official_recipes enable row level security;
revoke all on public.official_recipes from public,anon,authenticated;
grant select on public.official_recipes to authenticated;
grant insert(name,yield_qty,preparation,lesson_id,items,published),
 update(name,yield_qty,preparation,lesson_id,items,published) on public.official_recipes to authenticated;
create policy official_admin_read on public.official_recipes for select to authenticated using((select bia_admin_private.session_is_current()));
create policy official_admin_insert on public.official_recipes for insert to authenticated with check((select bia_admin_private.session_is_current()));
create policy official_admin_update on public.official_recipes for update to authenticated using((select bia_admin_private.session_is_current())) with check((select bia_admin_private.session_is_current()));
create policy official_student_read on public.official_recipes for select to authenticated using(
 published and (bia_pro_private.has_pro() or exists(select 1 from public.academy_lessons l
 where l.id=official_recipes.lesson_id and l.published))
);
-- Preserve existing data. Imported ingredient costs are unknown until the owner fills them.
alter table public.pro_ingredients add column price_known boolean not null default true;
grant update(price_known) on public.pro_ingredients to authenticated;
alter table public.pro_recipes add column official_recipe_id uuid references public.official_recipes(id) on delete restrict;
create unique index pro_official_import_once on public.pro_recipes(workspace_id,official_recipe_id) where official_recipe_id is not null;
revoke insert,update on public.pro_recipes from authenticated;
grant insert(workspace_id,name,yield_qty,overhead,margin,fee,planned_qty),
 update(name,yield_qty,overhead,margin,fee,planned_qty) on public.pro_recipes to authenticated;

create function bia_pro_private.import_official_recipe(p_recipe uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare w uuid; r public.official_recipes%rowtype; recipe uuid; ingredient uuid; i jsonb; n integer;
begin
 if auth.uid() is null or not bia_pro_private.has_pro() then raise exception 'PRO required' using errcode='42501'; end if;
 w:=bia_pro_private.ensure_workspace();
 if not bia_pro_private.owner_access(w) then raise exception 'Workspace denied' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(71304,pg_catalog.hashtext(w::text));
 select * into r from public.official_recipes where id=p_recipe and published for share;
 if not found then raise exception 'Official recipe unavailable' using errcode='42501'; end if;
 select id into recipe from public.pro_recipes where workspace_id=w and official_recipe_id=r.id;
 if found then return recipe; end if;
 insert into public.pro_recipes(workspace_id,name,yield_qty,official_recipe_id) values(w,r.name,r.yield_qty,r.id) returning id into recipe;
 for i in select value from jsonb_array_elements(r.items) loop
  select count(*),min(id::text)::uuid into n,ingredient from public.pro_ingredients
  where workspace_id=w and lower(name)=lower(i->>'name') and kind=i->>'kind' and unit=i->>'unit';
  if n>1 then raise exception 'Ambiguous ingredient; resolve duplicate names first'; end if;
  if n=0 then
   insert into public.pro_ingredients(workspace_id,name,kind,unit,pack_qty,pack_price,price_known)
   values(w,i->>'name',i->>'kind',i->>'unit',case when i->>'unit'='un' then 1 else 1000 end,0,false) returning id into ingredient;
  end if;
  insert into public.pro_recipe_items(workspace_id,recipe_id,ingredient_id,qty)
  values(w,recipe,ingredient,(i->>'qty')::numeric);
 end loop;
 return recipe;
end $$;
revoke all on function bia_pro_private.import_official_recipe(uuid) from public,anon,authenticated;
grant execute on function bia_pro_private.import_official_recipe(uuid) to authenticated;
create function public.pro_import_official_recipe(p_recipe uuid)
returns uuid language sql security invoker set search_path=''
as $$ select bia_pro_private.import_official_recipe(p_recipe) $$;
revoke all on function public.pro_import_official_recipe(uuid) from public,anon,authenticated;
grant execute on function public.pro_import_official_recipe(uuid) to authenticated;
commit;
select to_regclass('public.official_recipes') is not null as library_exists,
 (select relrowsecurity from pg_class where oid='public.official_recipes'::regclass) as library_rls,
 not has_table_privilege('anon','public.official_recipes','SELECT,INSERT,UPDATE,DELETE') as anon_blocked,
 has_function_privilege('authenticated','public.pro_import_official_recipe(uuid)','EXECUTE') and not has_function_privilege('anon','public.pro_import_official_recipe(uuid)','EXECUTE') as import_guarded,
 exists(select 1 from information_schema.columns where table_schema='public' and table_name='pro_ingredients' and column_name='price_known') as unknown_price_supported,
 not has_column_privilege('authenticated','public.pro_recipes','official_recipe_id','UPDATE') as source_protected,
 to_regclass('public.pro_official_import_once') is not null as duplicate_protection;
