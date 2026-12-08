-- V2.6: private dated supplier quotes. Project gntgpottpdtyrrytpaon.
begin;
create table public.pro_price_quotes(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 ingredient_id uuid not null,
 supplier text not null check(char_length(trim(supplier)) between 1 and 120),
 region text not null check(char_length(trim(region)) between 1 and 120),
 observed_on date not null check(observed_on between '2000-01-01'::date and '2100-12-31'::date),
 pack_qty numeric(12,3) not null check(pack_qty between 0.001 and 1000000),
 pack_price numeric(12,4) not null check(pack_price between 0 and 1000000),
 source_url text not null default '' check(char_length(source_url)<=1000 and (source_url='' or source_url ~ '^https://[^[:space:]]+$')),
 created_at timestamptz not null default now(),
 foreign key(workspace_id,ingredient_id) references public.pro_ingredients(workspace_id,id) on delete restrict
);
create index pro_price_quotes_lookup on public.pro_price_quotes(workspace_id,ingredient_id,observed_on desc,id);
alter table public.pro_price_quotes enable row level security;
revoke all on public.pro_price_quotes from public,anon,authenticated,service_role;
grant select on public.pro_price_quotes to authenticated;
grant insert(workspace_id,ingredient_id,supplier,region,observed_on,pack_qty,pack_price,source_url) on public.pro_price_quotes to authenticated;
create policy own_quote_read on public.pro_price_quotes for select to authenticated using(bia_pro_private.owner_access(workspace_id));
create policy own_quote_insert on public.pro_price_quotes for insert to authenticated with check(bia_pro_private.owner_access(workspace_id) and observed_on<=(now() at time zone 'America/Sao_Paulo')::date);
create function bia_pro_private.apply_price_quote(w uuid,q uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare r public.pro_price_quotes%rowtype;
begin
 if auth.uid() is null or not bia_pro_private.owner_access(w) then raise exception 'Workspace denied' using errcode='42501'; end if;
 select * into r from public.pro_price_quotes where workspace_id=w and id=q;
 if not found or r.observed_on>(now() at time zone 'America/Sao_Paulo')::date then raise exception 'Reference unavailable'; end if;
 update public.pro_ingredients set pack_qty=r.pack_qty,pack_price=r.pack_price,price_known=true where workspace_id=w and id=r.ingredient_id;
 if not found then raise exception 'Ingredient unavailable'; end if;
 if not bia_pro_private.owner_access(w) then raise exception 'Workspace denied' using errcode='42501'; end if;
 return q;
end $$;
revoke all on function bia_pro_private.apply_price_quote(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function bia_pro_private.apply_price_quote(uuid,uuid) to authenticated;
create function public.pro_apply_price_quote(p_workspace uuid,p_quote uuid)
returns uuid language sql security invoker set search_path=''
as $$ select bia_pro_private.apply_price_quote(p_workspace,p_quote) $$;
revoke all on function public.pro_apply_price_quote(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.pro_apply_price_quote(uuid,uuid) to authenticated;
commit;
notify pgrst,'reload schema';
select to_regclass('public.pro_price_quotes') is not null as quotes_exist,
 (select relrowsecurity from pg_class where oid='public.pro_price_quotes'::regclass) as rls_enabled,
 not has_table_privilege('anon','public.pro_price_quotes','SELECT,INSERT,UPDATE,DELETE') as anon_blocked,
 not has_table_privilege('authenticated','public.pro_price_quotes','UPDATE,DELETE') as history_immutable,
 not has_column_privilege('authenticated','public.pro_price_quotes','id','INSERT') as generated_id,
 has_function_privilege('authenticated','public.pro_apply_price_quote(uuid,uuid)','EXECUTE') and not has_function_privilege('anon','public.pro_apply_price_quote(uuid,uuid)','EXECUTE') as guarded_apply,
 exists(select 1 from pg_constraint where conrelid='public.pro_price_quotes'::regclass and contype='f' and cardinality(conkey)=2) as tenant_fk;
