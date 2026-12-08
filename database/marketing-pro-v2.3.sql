-- V2.3 Marketing PRO, project gntgpottpdtyrrytpaon only.
-- Published material belongs to the platform; no customer data stored here.
begin;
create table public.marketing_materials(
 id uuid primary key default gen_random_uuid(),
 title text not null check(char_length(trim(title)) between 1 and 120),
 format text not null check(format in ('feed','story','whatsapp','reels','guide')),
 objective text not null check(objective in ('sales','engagement','prospecting','education')),
 occasion text not null check(char_length(trim(occasion)) between 1 and 80),
 headline text not null default '' check(char_length(headline)<=140),
 body text not null check(char_length(trim(body)) between 1 and 4000),
 asset_url text not null default '' check(char_length(asset_url)<=1000 and (asset_url='' or asset_url ~ '^https://[^[:space:]]+$')),
 published boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.marketing_materials enable row level security;
revoke all on public.marketing_materials from public,anon,authenticated,service_role;
grant select on public.marketing_materials to authenticated;
grant insert(title,format,objective,occasion,headline,body,asset_url,published),
 update(title,format,objective,occasion,headline,body,asset_url,published) on public.marketing_materials to authenticated;
create policy marketing_admin_read on public.marketing_materials for select to authenticated using((select bia_admin_private.session_is_current()));
create policy marketing_admin_insert on public.marketing_materials for insert to authenticated with check((select bia_admin_private.session_is_current()));
create policy marketing_admin_update on public.marketing_materials for update to authenticated using((select bia_admin_private.session_is_current())) with check((select bia_admin_private.session_is_current()));
create policy marketing_pro_read on public.marketing_materials for select to authenticated using(published and (select bia_pro_private.has_pro()));
-- Original reusable copy templates, no fictitious discounts, promises or photographs.
insert into public.marketing_materials(title,format,objective,occasion,headline,body,published) values
('Abra sua agenda de Natal','story','sales','Natal','Encomendas de Natal abertas','Que tal um {produto} artesanal para a sua celebração? Consulte sabores, disponibilidade e prazo com {marca}. Valor: {preco}. Encomendas: {contato}.',true),
('Presente artesanal','feed','sales','Natal','Um presente feito com carinho','Surpreenda alguém especial com {produto}. Produzido por {marca}. Consulte as opções de embalagem, retirada e entrega. {preco} — pedidos pelo {contato}.',true),
('Apresente seu produto','reels','engagement','Ano todo','Mostre os detalhes de {produto}','Roteiro: mostre o produto inteiro; filme o corte e a textura; finalize mostrando a embalagem. Narração: Conheça {produto}, da {marca}. Para saber mais, fale com {contato}.',true),
('Retome uma conversa','whatsapp','prospecting','Ano todo','Mensagem de atendimento','Olá! Aqui é da {marca}. Estou organizando a agenda de encomendas de {produto}. Se você quiser, posso enviar os sabores, valores e datas disponíveis. {contato}.',true),
('Fotografe o seu produto','guide','education','Ano todo','Guia rápido de fotografia','Use luz natural indireta, fundo limpo e um enquadramento que valorize a textura. Fotografe o produto inteiro, uma fatia e a embalagem. Use apenas imagens que representem o que você realmente entrega.',true),
('Mostre os bastidores','story','engagement','Ano todo','Da nossa cozinha para você','Mostre uma etapa real do preparo de {produto} e apresente o cuidado da {marca}. Convide o público a consultar as encomendas pelo {contato}.',true);
commit;
notify pgrst, 'reload schema';
select to_regclass('public.marketing_materials') is not null as library_exists,
 (select relrowsecurity from pg_class where oid='public.marketing_materials'::regclass) as rls_enabled,
 not has_table_privilege('anon','public.marketing_materials','SELECT,INSERT,UPDATE,DELETE') as anon_blocked,
 exists(select 1 from pg_policies where schemaname='public' and tablename='marketing_materials' and policyname='marketing_pro_read' and qual like '%has_pro%') as pro_policy,
 exists(select 1 from pg_policies where schemaname='public' and tablename='marketing_materials' and policyname='marketing_admin_update' and qual like '%session_is_current%') as admin_policy,
 not has_table_privilege('authenticated','public.marketing_materials','DELETE') as no_delete,
 (select count(*)>=6 from public.marketing_materials) as initial_templates;
