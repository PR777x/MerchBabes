-- MerchBabes · Phase 5a core schema
-- Rule of thumb: clients may create and edit their own listings through RLS.
-- Anything that moves money or changes an order happens in security-definer
-- functions (atomic, with row locks) or in server code using the service role.

create extension if not exists pgcrypto;

-- ---------- settings ----------
create table public.app_settings (
  key   text primary key,
  value integer not null
);
insert into public.app_settings (key, value) values
  ('shipping_cents', 850),      -- flat shipping charged to the fan
  ('fee_cents', 250),           -- minimum trust fee
  ('fee_bps', 0),               -- percentage trust fee in basis points (500 = 5%); the larger of the two applies
  ('max_label_cents', 1500),    -- refuse labels more expensive than this
  ('pay_window_hours', 48),
  ('ship_window_days', 7),
  ('auto_release_days', 3);
alter table public.app_settings enable row level security;
create policy "settings are public" on public.app_settings for select using (true);
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to anon, authenticated;

create or replace function public.setting(k text) returns integer
language sql stable security definer set search_path = public as $$
  select value from public.app_settings where key = k
$$;

-- ---------- profiles ----------
create table public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  handle            text not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
  display_name      text not null default '' check (char_length(display_name) <= 60),
  avatar_url        text check (avatar_url is null or avatar_url ~ '^https://'),
  bio               text not null default '' check (char_length(bio) <= 200),
  home_metro        text not null default '' check (char_length(home_metro) <= 60),
  is_admin          boolean not null default false,
  stripe_account_id text unique,
  payouts_ready     boolean not null default false,
  legacy_hero_points integer not null default 0,
  legacy_fan_points  integer not null default 0,
  created_at        timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "profiles are public" on public.profiles for select using (true);
create policy "edit own profile" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
-- Column privileges: the Stripe account id and admin flag are never readable or writable by clients.
revoke all on public.profiles from anon, authenticated;
grant select (id, handle, display_name, avatar_url, bio, home_metro, payouts_ready, created_at) on public.profiles to anon, authenticated;
grant update (handle, display_name, bio, home_metro, avatar_url) on public.profiles to authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, handle, display_name, avatar_url)
  values (
    new.id,
    'fan_' || substr(md5(new.id::text), 1, 12),
    coalesce(left(new.raw_user_meta_data->>'full_name', 60), ''),
    case when (new.raw_user_meta_data->>'avatar_url') ~ '^https://' then new.raw_user_meta_data->>'avatar_url' end
  );
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

-- ---------- wants & hero offers ----------
create table public.wants (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  artist      text not null check (char_length(artist) between 1 and 80),
  item        text not null check (char_length(item) between 1 and 120),
  size        text not null default 'None' check (char_length(size) <= 12),
  max_cents   integer check (max_cents is null or max_cents between 100 and 1000000),
  show_name   text not null default '' check (char_length(show_name) <= 100),
  show_date   date,
  venue       text not null default '' check (char_length(venue) <= 100),
  city        text not null default '' check (char_length(city) <= 60),
  notes       text not null default '' check (char_length(notes) <= 600),
  photo_url   text check (photo_url is null or photo_url ~ '^https://'),
  status      text not null default 'open' check (status in ('open','claimed','fulfilled','cancelled','removed')),
  created_at  timestamptz not null default now()
);
create index on public.wants (status, created_at desc);
alter table public.wants enable row level security;
create policy "read wants" on public.wants for select using (status <> 'removed' or owner_id = auth.uid() or public.is_admin());
create policy "post wants" on public.wants for insert with check (owner_id = auth.uid() and status = 'open');
-- Owners can edit, cancel or reopen; 'claimed' and 'fulfilled' are set only by order functions.
create policy "edit own wants" on public.wants for update
  using (owner_id = auth.uid() and status in ('open','cancelled'))
  with check (owner_id = auth.uid() and status in ('open','cancelled'));

create table public.offers (
  id          uuid primary key default gen_random_uuid(),
  want_id     uuid not null references public.wants(id) on delete cascade,
  hero_id     uuid not null references public.profiles(id) on delete cascade,
  price_cents integer not null check (price_cents between 100 and 1000000),
  note        text not null default '' check (char_length(note) <= 200),
  status      text not null default 'pending' check (status in ('pending','accepted','declined','withdrawn')),
  created_at  timestamptz not null default now()
);
create unique index one_live_offer on public.offers (want_id, hero_id) where status in ('pending','accepted');
alter table public.offers enable row level security;
create policy "offer parties read" on public.offers for select using (
  offers.hero_id = auth.uid() or exists (select 1 from public.wants w where w.id = offers.want_id and w.owner_id = auth.uid()) or public.is_admin());
create policy "heroes offer" on public.offers for insert with check (
  offers.hero_id = auth.uid() and offers.status = 'pending'
  and exists (select 1 from public.wants w where w.id = offers.want_id and w.status = 'open' and w.owner_id <> auth.uid()));
create policy "hero withdraws" on public.offers for update
  using (hero_id = auth.uid() and status = 'pending') with check (hero_id = auth.uid() and status = 'withdrawn');
create policy "fan declines" on public.offers for update
  using (offers.status = 'pending' and exists (select 1 from public.wants w where w.id = offers.want_id and w.owner_id = auth.uid()))
  with check (status = 'declined');
revoke update on public.offers from authenticated;
grant update (status) on public.offers to authenticated;

-- ---------- hero drops & fan claims ----------
create table public.drops (
  id            uuid primary key default gen_random_uuid(),
  hero_id       uuid not null references public.profiles(id) on delete cascade,
  availability  text not null check (availability in ('planned','in_hand')),
  artist        text not null check (char_length(artist) between 1 and 80),
  item          text not null check (char_length(item) between 1 and 120),
  price_cents   integer not null check (price_cents between 100 and 1000000),
  qty           integer not null default 1 check (qty between 1 and 50),
  accept_offers boolean not null default true,
  sizes         text[] not null default '{}' check (cardinality(sizes) <= 12),
  show_name     text not null default '' check (char_length(show_name) <= 100),
  show_date     date,
  venue         text not null default '' check (char_length(venue) <= 100),
  city          text not null default '' check (char_length(city) <= 60),
  notes         text not null default '' check (char_length(notes) <= 600),
  photo_urls    text[] not null default '{}' check (cardinality(photo_urls) <= 3),
  status        text not null default 'available' check (status in ('available','closed','removed')),
  created_at    timestamptz not null default now()
);
create index on public.drops (status, created_at desc);
alter table public.drops enable row level security;
create policy "read drops" on public.drops for select using (status <> 'removed' or hero_id = auth.uid() or public.is_admin());
create policy "post drops" on public.drops for insert with check (hero_id = auth.uid() and status = 'available');
create policy "edit own drops" on public.drops for update
  using (hero_id = auth.uid() and status in ('available','closed'))
  with check (hero_id = auth.uid() and status in ('available','closed'));

create table public.claims (
  id          uuid primary key default gen_random_uuid(),
  drop_id     uuid not null references public.drops(id) on delete cascade,
  fan_id      uuid not null references public.profiles(id) on delete cascade,
  size        text not null default '' check (char_length(size) <= 12),
  price_cents integer not null check (price_cents between 100 and 1000000),
  note        text not null default '' check (char_length(note) <= 200),
  status      text not null default 'pending' check (status in ('pending','accepted','declined','withdrawn')),
  created_at  timestamptz not null default now()
);
create unique index one_live_claim on public.claims (drop_id, fan_id) where status = 'pending';
alter table public.claims enable row level security;
create policy "claim parties read" on public.claims for select using (
  claims.fan_id = auth.uid() or exists (select 1 from public.drops d where d.id = claims.drop_id and d.hero_id = auth.uid()) or public.is_admin());
create policy "fans claim" on public.claims for insert with check (
  claims.fan_id = auth.uid() and claims.status = 'pending'
  and exists (select 1 from public.drops d where d.id = claims.drop_id and d.status = 'available' and d.hero_id <> auth.uid()
              and (d.accept_offers or claims.price_cents = d.price_cents)
              and (cardinality(d.sizes) = 0 or claims.size = any(d.sizes))));
create policy "fan withdraws" on public.claims for update
  using (fan_id = auth.uid() and status = 'pending') with check (fan_id = auth.uid() and status = 'withdrawn');
create policy "hero declines" on public.claims for update
  using (claims.status = 'pending' and exists (select 1 from public.drops d where d.id = claims.drop_id and d.hero_id = auth.uid()))
  with check (status = 'declined');
revoke update on public.claims from authenticated;
grant update (status) on public.claims to authenticated;
