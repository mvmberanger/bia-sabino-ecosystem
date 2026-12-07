-- Bia Sabino Foundation V1 — installation candidate for a NEW project.
-- Target dashboard project reference: gntgpottpdtyrrytpaon.
-- Verify the project in the dashboard before running. Do not run in another project.
-- Run once in SQL Editor as database administrator. No destructive statements.
-- Admin account assignment is a separate privileged operation after Auth user creation.
begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 160),
  locale text not null default 'pt-BR' check (locale in ('pt-BR','es','en')),
  created_at timestamptz not null default now()
);

create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);

create table public.catalog_products (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 160),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.entitlements (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.catalog_products(id) on delete restrict,
  status text not null default 'active' check (status in ('active','revoked','expired')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  granted_at timestamptz not null default now(),
  primary key (user_id,product_id),
  check (expires_at is null or expires_at > starts_at)
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  country_code text not null default 'BR' check (country_code ~ '^[A-Z]{2}$'),
  currency_code text not null default 'BRL' check (currency_code ~ '^[A-Z]{3}$'),
  locale text not null default 'pt-BR' check (locale in ('pt-BR','es','en')),
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id,user_id)
);
create index workspace_members_user_idx on public.workspace_members(user_id,workspace_id);
create index entitlements_product_idx on public.entitlements(product_id);

alter table public.profiles enable row level security;
alter table public.platform_admins enable row level security;
alter table public.catalog_products enable row level security;
alter table public.entitlements enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

-- Explicitly strip inherited/default table privileges before granting minimum access.
revoke all privileges on table public.profiles, public.platform_admins,
  public.catalog_products, public.entitlements, public.workspaces,
  public.workspace_members from public, anon, authenticated;

grant select on table public.profiles, public.platform_admins,
  public.catalog_products, public.entitlements, public.workspaces,
  public.workspace_members to authenticated;
grant insert (id,display_name,locale), update (display_name,locale)
  on public.profiles to authenticated;
-- Provisioning, purchases, membership and admin grants are trusted backend only.
grant select,insert,update,delete on table public.profiles, public.platform_admins,
  public.catalog_products, public.entitlements, public.workspaces,
  public.workspace_members to service_role;

create policy profiles_select_self on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_insert_self on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy admins_select_self on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

create policy catalog_select_active on public.catalog_products for select to authenticated
  using (active);

create policy entitlements_select_self on public.entitlements for select to authenticated
  using (user_id = (select auth.uid()));

create policy membership_select_self on public.workspace_members for select to authenticated
  using (user_id = (select auth.uid()));

create policy workspaces_select_pro_member on public.workspaces for select to authenticated
  using (
    exists (
      select 1 from public.workspace_members m
      where m.workspace_id = workspaces.id and m.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.entitlements e
      join public.catalog_products p on p.id = e.product_id
      where e.user_id = (select auth.uid())
        and p.slug = 'confeitaria-pro' and p.active
        and e.status = 'active' and e.starts_at <= now()
        and (e.expires_at is null or e.expires_at > now())
    )
  );

-- These are entitlement identifiers, not prices or checkout offers.
insert into public.catalog_products (slug,name) values
  ('especial-de-natal','Especial de Natal'),
  ('confeitaria-pro','Confeitaria PRO'),
  ('ads-pro','ADS PRO');

commit;
