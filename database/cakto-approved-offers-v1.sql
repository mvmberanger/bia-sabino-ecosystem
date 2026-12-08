-- V1.9B — owner approved R$67 and R$127, lifetime access.
-- Target project gntgpottpdtyrrytpaon ONLY. Requires V1.9.
-- Candidate codes extracted from owner-supplied checkout links.
-- CONFIRM both IDs/product UUIDs, prices and one-time/lifetime terms in Cakto
-- before enabling CAKTO_LIVE_ENABLED. Do not run for fictional test IDs.
-- Keep the worker OFF during configuration. No purchase/user/access mutation.
begin;
lock table public.cakto_live_rules in share row exclusive mode;
do $$
declare r record; p uuid; n integer;
begin
 for r in select * from (values
  ('cbcd50e8-9c3a-4ec4-83aa-0f9e27692b3c','mmojb8o','especial-de-natal',6700::bigint),
  ('a4dde873-f550-4c13-adf6-ca5d0e05ed83','i86p27r','especial-de-natal',12700::bigint),
  ('a4dde873-f550-4c13-adf6-ca5d0e05ed83','i86p27r','confeitaria-pro',12700::bigint)
 ) as approved(external_product_id,external_offer_id,slug,minimum_minor) loop
  select count(*),min(id::text)::uuid into n,p from public.catalog_products where slug=r.slug and active;
  if n<>1 then raise exception 'Active catalog slug missing or ambiguous: %',r.slug; end if;
  -- Do not silently override an existing commercial rule.
  if exists(select 1 from public.cakto_live_rules x
   where x.external_product_id=r.external_product_id and x.external_offer_id=r.external_offer_id and x.product_id=p
    and (x.currency<>'BRL' or x.minimum_minor<>r.minimum_minor or x.duration_days is not null or not x.enabled)) then
   raise exception 'Existing rule differs; review commercial terms before continuing';
  end if;
  insert into public.cakto_live_rules(external_product_id,external_offer_id,product_id,currency,minimum_minor,duration_days,enabled)
   values(r.external_product_id,r.external_offer_id,p,'BRL',r.minimum_minor,null,true)
   on conflict(external_product_id,external_offer_id,product_id) do nothing;
 end loop;
 -- These two offers must not grant any other active product.
 if exists(select 1 from public.cakto_live_rules x join public.catalog_products p on p.id=x.product_id
  where x.enabled and (
   (x.external_product_id='cbcd50e8-9c3a-4ec4-83aa-0f9e27692b3c' and x.external_offer_id='mmojb8o' and p.slug<>'especial-de-natal')
   or (x.external_product_id='a4dde873-f550-4c13-adf6-ca5d0e05ed83' and x.external_offer_id='i86p27r' and p.slug not in ('especial-de-natal','confeitaria-pro'))
  )) then raise exception 'Unexpected additional deliverable; review rules'; end if;
end $$;
commit;
-- Expect 3 rows, both Academy grants and one PRO grant; no expiration.
select r.external_product_id,r.external_offer_id,p.slug,r.currency,r.minimum_minor,
 r.duration_days is null as lifetime,r.enabled
from public.cakto_live_rules r join public.catalog_products p on p.id=r.product_id
where (r.external_product_id='cbcd50e8-9c3a-4ec4-83aa-0f9e27692b3c' and r.external_offer_id='mmojb8o')
 or (r.external_product_id='a4dde873-f550-4c13-adf6-ca5d0e05ed83' and r.external_offer_id='i86p27r')
order by r.external_offer_id,p.slug;

-- FUTURE order bumps, upsells, downsells: use a new explicit external product/offer
-- combination and one rule per granted internal product. Set its own actual minimum_minor,
-- currency and duration_days (NULL=lifetime). Never reuse an unrelated offer code.
-- Existing queue already supports those offer types. No extras seeded or enabled.
