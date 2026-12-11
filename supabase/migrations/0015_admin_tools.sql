-- MerchBabes · admin: per-account activity, app error log, site banner, admin broadcasts
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.

-- ===== Per-account activity: which page groups each signed-in person opens, per day (kept 90 days) =====
-- Server-only. Written by /api/hit through record_user_hit(); read by the admin page with the service role.
create table if not exists public.user_screens (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day     date not null,
  path    text not null check (char_length(path) <= 40),
  views   integer not null default 0,
  primary key (user_id, day, path)
);
create index if not exists user_screens_day on public.user_screens (day);
alter table public.user_screens enable row level security;
revoke all on public.user_screens from anon, authenticated;

create or replace function public.record_user_hit(p_user uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'America/New_York')::date;
begin
  if p_user is null then return; end if;
  insert into user_screens (user_id, day, path, views) values (p_user, d, left(coalesce(p_path, 'other'), 40), 1)
  on conflict (user_id, day, path) do update set views = user_screens.views + 1;
end $$;
revoke execute on function public.record_user_hit(uuid, text) from public, anon, authenticated;
grant execute on function public.record_user_hit(uuid, text) to service_role;

-- ===== App errors from people's browsers (kept 30 days), grouped on the admin Health tab =====
create table if not exists public.app_errors (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  user_id  uuid references public.profiles(id) on delete set null,
  path     text not null default '' check (char_length(path) <= 40),
  msg      text not null check (char_length(msg) <= 300),
  stack    text not null default '' check (char_length(stack) <= 2000),
  ua       text not null default '' check (char_length(ua) <= 40),
  build    text not null default '' check (char_length(build) <= 40),
  handled  boolean not null default false
);
create index if not exists app_errors_at on public.app_errors (at desc);
alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, authenticated;

-- ===== Site banner: one message across the top for everyone, until it ends or is cleared =====
create table if not exists public.site_banner (
  id         integer primary key default 1 check (id = 1),
  text       text not null default '' check (char_length(text) <= 200),
  link       text not null default '' check (link = '' or link ~ '^(/|https://)'),
  ends_at    timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.site_banner enable row level security;
drop policy if exists "banner is public" on public.site_banner;
create policy "banner is public" on public.site_banner for select using (true);
revoke all on public.site_banner from anon, authenticated;
grant select on public.site_banner to anon, authenticated;

-- ===== Admin broadcasts: a record of every "message everyone" sent =====
create table if not exists public.broadcasts (
  id         uuid primary key default gen_random_uuid(),
  sent_by    uuid references public.profiles(id) on delete set null,
  title      text not null check (char_length(title) between 2 and 120),
  body       text not null default '' check (char_length(body) <= 600),
  link       text not null default '',
  push       boolean not null default false,
  email      boolean not null default false,
  recipients integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.broadcasts enable row level security;
revoke all on public.broadcasts from anon, authenticated;

-- ===== Admin "handled" marks for attention items (errors, stale deals, unmatched wants) =====
create table if not exists public.admin_handled (
  key        text primary key check (char_length(key) <= 200),
  handled_at timestamptz not null default now()
);
alter table public.admin_handled enable row level security;
revoke all on public.admin_handled from anon, authenticated;
