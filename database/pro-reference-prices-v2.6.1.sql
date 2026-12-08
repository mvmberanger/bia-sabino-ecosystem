-- V2.6.1 — Bia's editable suggested SP market prices. Project gntgpottpdtyrrytpaon.
-- Run once after V2.6. No invented prices, no bulk overwrite.
begin;
create table public.official_price_references(
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(trim(name)) between 1 and 120),
 kind text not null check(kind in ('ingredient','packaging')),
 unit text not null check(unit in ('g','ml','un')),
 region text not null check(char_length(trim(region)) between 1 and 120),
 source text not null check(char_length(trim(source)) between 1 and 160),
 source_url text not null default '' check(char_length(source_url)<=1000 and (source_url='' or source_url ~ '^https://[^[:space:]]+$')),
 observed_on date not null check(observed_on between '2000-01-01'::date and '2100-12-31'::date),
 pack_qty numeric(12,3) not null check(pack_qty between 0.001 and 1000000),
 pack_price numeric(12,4) not null check(pack_price between 0 and 1000000),
 published boolean not null default false
);
create unique index official_price_reference_key on public.official_price_references(lower(trim(name)),kind,unit);
alter table public.official_price_references enable row level security;
revoke all on public.official_price_references from public,anon,authenticated,service_role;
grant select on public.official_price_references to authenticated;
grant insert(name,kind,unit,region,source,source_url,observed_on,pack_qty,pack_price,published),update(name,kind,unit,region,source,source_url,observed_on,pack_qty,pack_price,published) on public.official_price_references to authenticated;
create policy reference_admin_read on public.official_price_references for select to authenticated using((select bia_admin_private.session_is_current()));
create policy reference_admin_insert on public.official_price_references for insert to authenticated with check((select bia_admin_private.session_is_current()) and observed_on<=(now() at time zone 'America/Sao_Paulo')::date);
create policy reference_admin_update on public.official_price_references for update to authenticated using((select bia_admin_private.session_is_current())) with check((select bia_admin_private.session_is_current()) and observed_on<=(now() at time zone 'America/Sao_Paulo')::date);
create policy reference_pro_read on public.official_price_references for select to authenticated using(published and observed_on<=(now() at time zone 'America/Sao_Paulo')::date and (select bia_pro_private.has_pro()));
alter table public.pro_ingredients add column reference_note text not null default '' check(char_length(reference_note)<=500);
grant update(reference_note) on public.pro_ingredients to authenticated;
-- If the physical price or item identity changes without an updated provenance, clear the old note.
create function bia_pro_private.clear_stale_reference()
returns trigger language plpgsql set search_path=''
as $$
begin
 if new.reference_note=old.reference_note and (new.pack_qty is distinct from old.pack_qty or new.pack_price is distinct from old.pack_price or new.price_known is distinct from old.price_known or new.name is distinct from old.name or new.kind is distinct from old.kind) then new.reference_note:=''; end if;
 if not new.price_known then new.reference_note:=''; end if;
 return new;
end $$;
revoke all on function bia_pro_private.clear_stale_reference() from public,anon,authenticated,service_role;
create trigger pro_ingredient_reference_guard before update on public.pro_ingredients for each row execute function bia_pro_private.clear_stale_reference();
create function bia_pro_private.reference_note(p public.official_price_references)
returns text language sql stable set search_path=''
as $$ select 'Referência estimada · '||(p).region||' · '||(p).source||' · '||to_char((p).observed_on,'YYYY-MM-DD')||' · '||(p).pack_qty::text||' '||(p).unit||' / R$ '||(p).pack_price::text $$;
revoke all on function bia_pro_private.reference_note(public.official_price_references) from public,anon,authenticated,service_role;
create function bia_pro_private.apply_reference(w uuid,i uuid,r uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare p public.official_price_references%rowtype; ingredient public.pro_ingredients%rowtype;
begin
 if auth.uid() is null or not bia_pro_private.owner_access(w) then raise exception 'Workspace denied' using errcode='42501'; end if;
 select * into ingredient from public.pro_ingredients where workspace_id=w and id=i for update;
 if not found then raise exception 'Ingredient unavailable'; end if;
 select * into p from public.official_price_references where id=r and published and observed_on<=(now() at time zone 'America/Sao_Paulo')::date and lower(trim(name))=lower(trim(ingredient.name)) and kind=ingredient.kind and unit=ingredient.unit;
 if not found then raise exception 'Matching reference unavailable'; end if;
 update public.pro_ingredients set pack_qty=p.pack_qty,pack_price=p.pack_price,price_known=true,reference_note=bia_pro_private.reference_note(p) where workspace_id=w and id=i;
 return i;
end $$;
revoke all on function bia_pro_private.apply_reference(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function bia_pro_private.apply_reference(uuid,uuid,uuid) to authenticated;
create function public.pro_apply_reference(p_workspace uuid,p_ingredient uuid,p_reference uuid)
returns uuid language sql security invoker set search_path=''
as $$ select bia_pro_private.apply_reference(p_workspace,p_ingredient,p_reference) $$;
revoke all on function public.pro_apply_reference(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.pro_apply_reference(uuid,uuid,uuid) to authenticated;
create or replace function bia_pro_private.import_official_recipe(p_recipe uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare w uuid; r public.official_recipes%rowtype; recipe uuid; ingredient uuid; i jsonb; n integer; ref public.official_price_references%rowtype;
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
   select * into ref from public.official_price_references p where p.published and lower(trim(p.name))=lower(trim(i->>'name')) and p.kind=i->>'kind' and p.unit=i->>'unit' and p.observed_on<=(now() at time zone 'America/Sao_Paulo')::date;
   if found then
    insert into public.pro_ingredients(workspace_id,name,kind,unit,pack_qty,pack_price,price_known,reference_note)
    values(w,i->>'name',i->>'kind',i->>'unit',ref.pack_qty,ref.pack_price,true,bia_pro_private.reference_note(ref)) returning id into ingredient;
   else
    insert into public.pro_ingredients(workspace_id,name,kind,unit,pack_qty,pack_price,price_known)
    values(w,i->>'name',i->>'kind',i->>'unit',case when i->>'unit'='un' then 1 else 1000 end,0,false) returning id into ingredient;
   end if;
  end if;
  insert into public.pro_recipe_items(workspace_id,recipe_id,ingredient_id,qty)
  values(w,recipe,ingredient,(i->>'qty')::numeric);
 end loop;
 return recipe;
end $$;

-- Private supplier quotes are the student's own price basis, not admin estimates.
create or replace function bia_pro_private.apply_price_quote(w uuid,q uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare r public.pro_price_quotes%rowtype;
begin
 if auth.uid() is null or not bia_pro_private.owner_access(w) then raise exception 'Workspace denied' using errcode='42501'; end if;
 select * into r from public.pro_price_quotes where workspace_id=w and id=q;
 if not found or r.observed_on>(now() at time zone 'America/Sao_Paulo')::date then raise exception 'Reference unavailable'; end if;
 update public.pro_ingredients set pack_qty=r.pack_qty,pack_price=r.pack_price,price_known=true,reference_note='' where workspace_id=w and id=r.ingredient_id;
 if not found then raise exception 'Ingredient unavailable'; end if;
 if not bia_pro_private.owner_access(w) then raise exception 'Workspace denied' using errcode='42501'; end if;
 return q;
end $$;
commit;
notify pgrst,'reload schema';
select to_regclass('public.official_price_references') is not null as reference_catalog,
 (select relrowsecurity from pg_class where oid='public.official_price_references'::regclass) as rls_enabled,
 not has_table_privilege('anon','public.official_price_references','SELECT,INSERT,UPDATE,DELETE') as anon_blocked,
 exists(select 1 from pg_policies where schemaname='public' and tablename='official_price_references' and policyname='reference_admin_update' and qual like '%session_is_current%') as admin_guard,
 exists(select 1 from pg_policies where schemaname='public' and tablename='official_price_references' and policyname='reference_pro_read' and qual like '%has_pro%') as pro_guard,
 has_function_privilege('authenticated','public.pro_apply_reference(uuid,uuid,uuid)','EXECUTE') and not has_function_privilege('anon','public.pro_apply_reference(uuid,uuid,uuid)','EXECUTE') as apply_guard,
 pg_get_functiondef('bia_pro_private.import_official_recipe(uuid)'::regprocedure) like '%official_price_references%' as importer_updated,
 exists(select 1 from information_schema.columns where table_schema='public' and table_name='pro_ingredients' and column_name='reference_note') as provenance_supported;
