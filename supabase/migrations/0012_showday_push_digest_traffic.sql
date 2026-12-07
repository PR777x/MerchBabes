-- MerchBabes · show-night tools, phone alerts, daily digest, traffic counter
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.

-- ===== Merch table price board: what's on the table at a show, and for how much =====
create table if not exists public.merch_prices (
  id          uuid primary key default gen_random_uuid(),
  show_id     uuid not null references public.shows(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  item        text not null check (char_length(btrim(item)) between 2 and 80),
  price_cents integer not null check (price_cents between 100 and 100000),
  note        text not null default '' check (char_length(note) <= 80),
  created_at  timestamptz not null default now()
);
create index if not exists merch_prices_show on public.merch_prices (show_id, created_at);
alter table public.merch_prices enable row level security;
drop policy if exists "prices are public" on public.merch_prices;
drop policy if exists "add prices at listed shows" on public.merch_prices;
drop policy if exists "remove own prices" on public.merch_prices;
create policy "prices are public" on public.merch_prices for select using (true);
create policy "add prices at listed shows" on public.merch_prices for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.shows s where s.id = merch_prices.show_id and s.status <> 'removed'));
create policy "remove own prices" on public.merch_prices for delete to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on public.merch_prices from anon, authenticated;
grant select on public.merch_prices to anon, authenticated;
grant insert (show_id, user_id, item, price_cents, note), delete on public.merch_prices to authenticated;
drop trigger if exists merch_prices_ban on public.merch_prices;
create trigger merch_prices_ban before insert on public.merch_prices for each row execute function public.block_banned();

-- ===== Ask a hero: a fan asks one hero who's going to a show to grab something =====
create table if not exists public.hero_requests (
  id         uuid primary key default gen_random_uuid(),
  show_id    uuid not null references public.shows(id) on delete cascade,
  fan_id     uuid not null references public.profiles(id) on delete cascade,
  hero_id    uuid not null references public.profiles(id) on delete cascade,
  item       text not null check (char_length(btrim(item)) between 2 and 120),
  size       text not null default '' check (char_length(size) <= 20),
  max_cents  integer check (max_cents is null or max_cents between 100 and 500000),
  note       text not null default '' check (char_length(note) <= 400),
  status     text not null default 'open' check (status in ('open','accepted','declined','cancelled')),
  want_id    uuid references public.wants(id) on delete set null,
  created_at timestamptz not null default now(),
  check (fan_id <> hero_id)
);
create index if not exists hero_requests_hero on public.hero_requests (hero_id, status);
create index if not exists hero_requests_fan on public.hero_requests (fan_id, status);
alter table public.hero_requests enable row level security;
drop policy if exists "the two people see a request" on public.hero_requests;
drop policy if exists "ask a hero going to the show" on public.hero_requests;
create policy "the two people see a request" on public.hero_requests for select to authenticated using (auth.uid() in (fan_id, hero_id) or public.is_admin());
create policy "ask a hero going to the show" on public.hero_requests for insert to authenticated with check (
  fan_id = auth.uid() and status = 'open' and want_id is null
  and exists (select 1 from public.show_going g join public.shows s on s.id = g.show_id
              where g.show_id = hero_requests.show_id and g.user_id = hero_requests.hero_id and g.can_grab and s.status = 'listed'));
revoke all on public.hero_requests from anon, authenticated;
grant select on public.hero_requests to authenticated;
grant insert (show_id, fan_id, hero_id, item, size, max_cents, note) on public.hero_requests to authenticated;
drop trigger if exists hero_requests_ban on public.hero_requests;
create trigger hero_requests_ban before insert on public.hero_requests for each row execute function public.block_banned();

-- ===== Phone alerts (web push): one row per device; only the server reads them =====
create table if not exists public.push_subs (
  endpoint   text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs (user_id);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;

-- ===== Daily digest: which notices already went out by email, and who wants the digest =====
alter table public.notifications add column if not exists emailed boolean not null default false;
alter table public.profiles add column if not exists email_digest boolean not null default true;
grant select (email_digest), update (email_digest) on public.profiles to authenticated;

-- ===== Traffic counter (admin only): page views and unique visitors per day, no IPs kept =====
create table if not exists public.traffic (
  day   date not null,
  path  text not null check (char_length(path) <= 40),
  views integer not null default 0,
  primary key (day, path)
);
create table if not exists public.traffic_visitors (
  day date not null,
  vid text not null check (char_length(vid) = 64),
  signed_in boolean not null default false,
  primary key (day, vid)
);
alter table public.traffic enable row level security;
alter table public.traffic_visitors enable row level security;
revoke all on public.traffic, public.traffic_visitors from anon, authenticated;
create or replace function public.record_hit(p_path text, p_vid text, p_signed_in boolean) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'America/New_York')::date;
begin
  if p_vid !~ '^[0-9a-f]{64}$' then return; end if;
  insert into traffic (day, path, views) values (d, left(coalesce(p_path, 'other'), 40), 1)
  on conflict (day, path) do update set views = traffic.views + 1;
  insert into traffic_visitors (day, vid, signed_in) values (d, p_vid, coalesce(p_signed_in, false))
  on conflict (day, vid) do update set signed_in = traffic_visitors.signed_in or excluded.signed_in;
end $$;
revoke execute on function public.record_hit(text, text, boolean) from public, anon, authenticated;
grant execute on function public.record_hit(text, text, boolean) to service_role;
