-- V2.4: public digital menus. Run once on Bia Sabino gntgpottpdtyrrytpaon.
begin;
create schema bia_menu_private;
revoke all on schema bia_menu_private from public,anon,authenticated,service_role;
grant usage on schema bia_menu_private to anon,authenticated;
create table public.pro_menus(
 workspace_id uuid primary key references public.workspaces(id) on delete cascade,
 slug text not null unique check(char_length(slug) between 3 and 60 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 name text not null check(char_length(name) between 1 and 120),
 description text not null default '' check(char_length(description)<=1000),
 whatsapp text not null default '' check(whatsapp='' or whatsapp ~ '^[1-9][0-9]{7,14}$'),
 color text not null default '#432b21' check(color ~ '^#[0-9a-fA-F]{6}$'),
 logo_url text not null default '' check(char_length(logo_url)<=1000 and (logo_url='' or logo_url ~ '^https://')),
 published boolean not null default false,
 check(not published or whatsapp<>'')
);
create table public.pro_menu_items(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.pro_menus(workspace_id) on delete cascade,
 name text not null check(char_length(name) between 1 and 160),
 category text not null check(char_length(category) between 1 and 80),
 description text not null default '' check(char_length(description)<=1000),
 price_minor bigint not null check(price_minor between 0 and 100000000),
 photo_url text not null default '' check(char_length(photo_url)<=1000 and (photo_url='' or photo_url ~ '^https://')),
 sort_order integer not null default 0 check(sort_order between 0 and 9999),
 visible boolean not null default false
);
create index pro_menu_items_workspace_idx on public.pro_menu_items(workspace_id,sort_order,id);
alter table public.pro_menus enable row level security;
alter table public.pro_menu_items enable row level security;
revoke all on public.pro_menus,public.pro_menu_items from public,anon,authenticated,service_role;
grant select on public.pro_menus,public.pro_menu_items to authenticated;
grant insert(workspace_id,slug,name,description,whatsapp,color,logo_url,published),update(slug,name,description,whatsapp,color,logo_url,published) on public.pro_menus to authenticated;
grant insert(workspace_id,name,category,description,price_minor,photo_url,sort_order,visible),update(name,category,description,price_minor,photo_url,sort_order,visible) on public.pro_menu_items to authenticated;
create policy own_menu_read on public.pro_menus for select to authenticated using(bia_pro_private.owner_access(workspace_id));
create policy own_menu_insert on public.pro_menus for insert to authenticated with check(bia_pro_private.owner_access(workspace_id));
create policy own_menu_update on public.pro_menus for update to authenticated using(bia_pro_private.owner_access(workspace_id)) with check(bia_pro_private.owner_access(workspace_id));
create policy own_menu_items_read on public.pro_menu_items for select to authenticated using(bia_pro_private.owner_access(workspace_id));
create policy own_menu_items_insert on public.pro_menu_items for insert to authenticated with check(bia_pro_private.owner_access(workspace_id));
create policy own_menu_items_update on public.pro_menu_items for update to authenticated using(bia_pro_private.owner_access(workspace_id)) with check(bia_pro_private.owner_access(workspace_id));
-- Anonymous lookup has no direct table grants, never returns user/workspace IDs, checks current purchase rights.
create function bia_menu_private.public_menu(p_slug text)
returns jsonb language sql stable security definer set search_path=''
as $$
 select jsonb_build_object('slug',m.slug,'name',m.name,'description',m.description,'whatsapp',m.whatsapp,'color',m.color,'logo_url',m.logo_url,
 'items',coalesce((select jsonb_agg(jsonb_build_object('name',i.name,'category',i.category,'description',i.description,'price_minor',i.price_minor,'photo_url',i.photo_url) order by i.sort_order,i.id)
 from (select name,category,description,price_minor,photo_url,sort_order,id from public.pro_menu_items where workspace_id=m.workspace_id and visible order by sort_order,id limit 500) i),'[]'::jsonb))
 from public.pro_menus m
 where m.slug=p_slug and m.published and m.whatsapp<>''
 and exists(select 1 from public.pro_menu_items i where i.workspace_id=m.workspace_id and i.visible)
 and (select count(*) from public.pro_menu_items i where i.workspace_id=m.workspace_id and i.visible)<=500
 and exists(select 1 from bia_pro_private.personal_workspaces pw
 join public.workspace_members wm on wm.workspace_id=pw.workspace_id and wm.user_id=pw.user_id and wm.role='owner'
 join auth.users u on u.id=pw.user_id and u.email_confirmed_at is not null
 join public.catalog_products p on p.slug='confeitaria-pro' and p.active
 where pw.workspace_id=m.workspace_id and (
 exists(select 1 from public.entitlements e where e.user_id=pw.user_id and e.product_id=p.id and e.status='active' and e.starts_at<=now() and (e.expires_at is null or e.expires_at>now()))
 or exists(select 1 from public.cakto_order_grants g join public.cakto_orders o on o.order_id=g.order_id and o.user_id=g.user_id where g.user_id=pw.user_id and g.product_id=p.id and o.status='paid' and g.revoked_at is null and g.starts_at<=now() and (g.expires_at is null or g.expires_at>now()))
 ))
$$;
revoke all on function bia_menu_private.public_menu(text) from public,anon,authenticated,service_role;
grant execute on function bia_menu_private.public_menu(text) to anon,authenticated;
create function public.pro_public_menu(p_slug text)
returns jsonb language sql stable security invoker set search_path=''
as $$ select bia_menu_private.public_menu(p_slug) $$;
revoke all on function public.pro_public_menu(text) from public,anon,authenticated,service_role;
grant execute on function public.pro_public_menu(text) to anon,authenticated;
commit;
notify pgrst,'reload schema';
select to_regclass('public.pro_menus') is not null as menu_table,
 to_regclass('public.pro_menu_items') is not null as items_table,
 (select count(*)=2 from pg_class where oid in('public.pro_menus'::regclass,'public.pro_menu_items'::regclass) and relrowsecurity) as rls,
 not has_table_privilege('anon','public.pro_menus','SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('anon','public.pro_menu_items','SELECT,INSERT,UPDATE,DELETE') as anon_tables_blocked,
 has_function_privilege('anon','public.pro_public_menu(text)','EXECUTE') as public_rpc,
 not has_column_privilege('authenticated','public.pro_menu_items','workspace_id','UPDATE') as tenant_immutable,
 not has_table_privilege('authenticated','public.pro_menu_items','DELETE') as archive_only,
 public.pro_public_menu('nonexistent-verification-slug-4829') is null as missing_menu_hidden;
