-- Bia Sabino Academy V1.4: run once in project gntgpottpdtyrrytpaon.
-- Requires foundation-v1 and admin-v1.3-security. Independent of entitlement RPC v1.3b.
begin;
create table public.academy_lessons (
 id uuid primary key default gen_random_uuid(),
 product_id uuid not null references public.catalog_products(id) on delete restrict,
 module_title text not null check (char_length(module_title) between 1 and 120),
 module_order integer not null default 1 check(module_order between 1 and 9999),
 title text not null check (char_length(title) between 1 and 160),
 lesson_order integer not null default 1 check(lesson_order between 1 and 9999),
 description text not null default '' check(char_length(description)<=4000),
 youtube_id text check(youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
 published boolean not null default false,
 created_at timestamptz not null default now(),
 check(not published or youtube_id is not null)
);
create index academy_lessons_product_idx on public.academy_lessons(product_id,module_order,lesson_order);
alter table public.academy_lessons enable row level security;
revoke all on public.academy_lessons from public,anon,authenticated;
grant select on public.academy_lessons to authenticated;
grant insert(product_id,module_title,module_order,title,lesson_order,description,youtube_id,published),
 update(product_id,module_title,module_order,title,lesson_order,description,youtube_id,published)
 on public.academy_lessons to authenticated;
create policy academy_student_read on public.academy_lessons for select to authenticated
using(published and exists(select 1 from public.entitlements e
 join public.catalog_products p on p.id=e.product_id
 where e.product_id=academy_lessons.product_id and e.user_id=(select auth.uid())
 and e.status='active' and e.starts_at<=now() and (e.expires_at is null or e.expires_at>now()) and p.active));
create policy academy_admin_read on public.academy_lessons for select to authenticated
using((select bia_admin_private.session_is_current()));
create policy academy_admin_insert on public.academy_lessons for insert to authenticated
with check((select bia_admin_private.session_is_current()));
create policy academy_admin_update on public.academy_lessons for update to authenticated
using((select bia_admin_private.session_is_current()))
with check((select bia_admin_private.session_is_current()));

-- Admin can manage catalog entries, including individual bonuses. No deletion.
create policy catalog_admin_read on public.catalog_products for select to authenticated
using((select bia_admin_private.session_is_current()));
grant insert(slug,name,active),update(name,active) on public.catalog_products to authenticated;
create policy catalog_admin_insert on public.catalog_products for insert to authenticated
with check((select bia_admin_private.session_is_current()));
create policy catalog_admin_update on public.catalog_products for update to authenticated
using((select bia_admin_private.session_is_current()))
with check((select bia_admin_private.session_is_current()));

-- Progress is explicit completion, not automatic video tracking.
create table public.academy_progress(
 user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
 lesson_id uuid not null references public.academy_lessons(id) on delete cascade,
 completed_at timestamptz not null default now(),
 primary key(user_id,lesson_id)
);
alter table public.academy_progress enable row level security;
revoke all on public.academy_progress from public,anon,authenticated;
grant select,delete on public.academy_progress to authenticated;
grant insert(lesson_id) on public.academy_progress to authenticated;
create policy progress_self_read on public.academy_progress for select to authenticated
using(user_id=(select auth.uid()) and exists(select 1 from public.academy_lessons l where l.id=lesson_id));
create policy progress_self_insert on public.academy_progress for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.academy_lessons l where l.id=lesson_id));
create policy progress_self_delete on public.academy_progress for delete to authenticated
using(user_id=(select auth.uid()) and exists(select 1 from public.academy_lessons l where l.id=lesson_id));
-- Catalog changes from authenticated administrators are audited in the same transaction.
create function bia_admin_private.audit_catalog_change()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is not null and bia_admin_private.session_is_current() then
  insert into public.admin_audit_log(actor_id,action,target_product_id)
  values(auth.uid(),'edit_product',new.id);
 end if;
 return new;
end $$;
revoke all on function bia_admin_private.audit_catalog_change() from public,anon,authenticated;
create trigger catalog_admin_audit after insert or update on public.catalog_products
for each row execute function bia_admin_private.audit_catalog_change();
-- Manual purchase registry: distinct from entitlements. This is an operator record,
-- not payment verification, checkout or automatic fulfillment.
create table public.manual_purchase_records(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete restrict,
 product_id uuid not null references public.catalog_products(id) on delete restrict,
 external_reference text not null check(char_length(external_reference) between 1 and 120),
 amount_minor bigint not null check(amount_minor between 0 and 99999999999),
 currency text not null default 'BRL' check(currency in ('BRL','USD','EUR')),
 recorded_by uuid not null default auth.uid(),
 recorded_at timestamptz not null default now(),
 unique(product_id,external_reference)
);
create index manual_purchase_user_idx on public.manual_purchase_records(user_id,recorded_at desc);
alter table public.manual_purchase_records enable row level security;
revoke all on public.manual_purchase_records from public,anon,authenticated;
grant select on public.manual_purchase_records to authenticated;
grant insert(user_id,product_id,external_reference,amount_minor,currency) on public.manual_purchase_records to authenticated;
create policy manual_purchase_admin_read on public.manual_purchase_records for select to authenticated
using((select bia_admin_private.session_is_current()));
create policy manual_purchase_admin_insert on public.manual_purchase_records for insert to authenticated
with check((select bia_admin_private.session_is_current()) and recorded_by=(select auth.uid()));
commit;
