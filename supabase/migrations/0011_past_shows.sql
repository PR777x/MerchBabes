-- MerchBabes · past shows from Pit Log (a history on your profile, folded away by default).
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.
create table if not exists public.attended (
  user_id        uuid not null references public.profiles(id) on delete cascade,
  pitlog_show_id text not null check (char_length(pitlog_show_id) between 1 and 128),
  date           date not null,
  end_date       date,
  lineup         text[] not null default '{}' check (cardinality(lineup) <= 12),
  venue          text not null default '' check (char_length(venue) <= 100),
  city           text not null default '' check (char_length(city) <= 60),
  tour           text not null default '' check (char_length(tour) <= 100),
  primary key (user_id, pitlog_show_id)
);
create index if not exists attended_user_date on public.attended (user_id, date desc);
alter table public.attended enable row level security;
drop policy if exists "members see show history" on public.attended;
create policy "members see show history" on public.attended for select to authenticated using (true);
revoke all on public.attended from anon, authenticated;
grant select on public.attended to authenticated;
