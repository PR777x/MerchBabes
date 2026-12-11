-- MerchBabes · per-category notification choices: phone alert, email, or off
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.

-- Each person's choices, e.g. {"bands": {"p": true, "e": false, "off": false}}. Missing categories use the defaults.
create table if not exists public.notify_prefs (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  prefs      jsonb not null default '{}'::jsonb check (jsonb_typeof(prefs) = 'object' and pg_column_size(prefs) < 4000),
  updated_at timestamptz not null default now()
);
alter table public.notify_prefs enable row level security;
drop policy if exists "own notify prefs" on public.notify_prefs;
drop policy if exists "save notify prefs" on public.notify_prefs;
drop policy if exists "change notify prefs" on public.notify_prefs;
create policy "own notify prefs" on public.notify_prefs for select to authenticated using (user_id = auth.uid());
create policy "save notify prefs" on public.notify_prefs for insert to authenticated with check (user_id = auth.uid());
create policy "change notify prefs" on public.notify_prefs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.notify_prefs from anon, authenticated;
grant select on public.notify_prefs to authenticated;
grant insert (user_id, prefs, updated_at), update (prefs, updated_at) on public.notify_prefs to authenticated;

-- People who had turned the morning email off keep it off for the morning-email categories.
insert into public.notify_prefs (user_id, prefs)
select id, '{"shows":{"e":false},"bands":{"e":false},"matches":{"e":false},"people":{"e":false},"news":{"e":false}}'::jsonb
from public.profiles where email_digest = false
on conflict (user_id) do nothing;

-- Every bell notice has a category. Notices made by the daily upkeep (show reminders, "show's over") are 'shows'.
alter table public.notifications add column if not exists category text not null default 'shows';

-- A category someone switched Off doesn't reach their bell either (deal notices and admin messages always do).
create or replace function public.notification_prefs_filter() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.category in ('deals', 'admin') then return new; end if;
  if exists (select 1 from notify_prefs p where p.user_id = new.user_id and coalesce((p.prefs -> new.category ->> 'off')::boolean, false)) then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists notifications_prefs on public.notifications;
create trigger notifications_prefs before insert on public.notifications for each row execute function public.notification_prefs_filter();
