-- MerchBabes · Pit Log link: upcoming shows stay in step between the two sites.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.

-- Who is linked. Only the server writes these; you can see your own link.
create table if not exists public.pitlog_links (
  user_id       uuid primary key references public.profiles(id) on delete cascade,
  pitlog_uid    text not null unique check (char_length(pitlog_uid) between 1 and 128),
  pitlog_handle text not null default '' check (char_length(pitlog_handle) <= 40),
  linked_at     timestamptz not null default now()
);
alter table public.pitlog_links enable row level security;
drop policy if exists "see own pit log link" on public.pitlog_links;
create policy "see own pit log link" on public.pitlog_links for select to authenticated using (user_id = auth.uid());
revoke all on public.pitlog_links from anon, authenticated;
grant select on public.pitlog_links to authenticated;

-- Which Pit Log show matches which MerchBabes show, per person. Server only.
create table if not exists public.pitlog_shows (
  user_id        uuid not null references public.profiles(id) on delete cascade,
  pitlog_show_id text not null check (char_length(pitlog_show_id) between 1 and 128),
  show_id        uuid not null references public.shows(id) on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (user_id, pitlog_show_id)
);
create index if not exists pitlog_shows_show on public.pitlog_shows (user_id, show_id);
alter table public.pitlog_shows enable row level security;
revoke all on public.pitlog_shows from anon, authenticated;
