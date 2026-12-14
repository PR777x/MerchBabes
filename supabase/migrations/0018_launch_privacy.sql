-- MerchBabes · launch privacy and safety.
--   * Who's going to a show is private. Heroes who offer to grab are found one show at a time (show_heroes).
--   * Past shows (going + Pit Log history) are hidden unless the person turns "Show my past shows" on.
--   * Take a break: hide your profile, listings stay put.
--   * 18+ confirmation, recorded when someone ticks the box.
--   * Delete my account: scrub_account() clears a person who has deal history (orders keep the other person's record).
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.

-- ===== Profile switches =====
alter table public.profiles add column if not exists history_public boolean not null default false;
alter table public.profiles add column if not exists hidden         boolean not null default false;
alter table public.profiles add column if not exists adult_at       timestamptz;
grant select (history_public, hidden) on public.profiles to anon, authenticated;
grant update (history_public, hidden) on public.profiles to authenticated;
-- adult_at has no column grant: people set it with confirm_adult() and read their own with adult_confirmed().

create or replace function public.confirm_adult() returns void
language sql security definer set search_path = public as $$
  update profiles set adult_at = coalesce(adult_at, now()) where id = auth.uid();
$$;
create or replace function public.adult_confirmed() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select adult_at is not null from profiles where id = auth.uid()), false);
$$;
revoke execute on function public.confirm_adult() from public, anon;
revoke execute on function public.adult_confirmed() from public, anon;
grant execute on function public.confirm_adult() to authenticated;
grant execute on function public.adult_confirmed() to authenticated;

-- ===== Who's going: your own rows, and other people's past shows only if they share their history =====
drop policy if exists "members see who's going" on public.show_going;
drop policy if exists "see own going" on public.show_going;
drop policy if exists "see shared past shows" on public.show_going;
create policy "see own going" on public.show_going for select to authenticated using (user_id = auth.uid());
create policy "see shared past shows" on public.show_going for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = show_going.user_id and p.history_public and not p.hidden)
  -- "Past" means over by more than a day, so tonight's show never shows up as history.
  and exists (select 1 from public.shows s where s.id = show_going.show_id
              and coalesce(s.ends_on, s.starts_on) < (now() at time zone 'America/New_York')::date - 1));

drop policy if exists "members see show history" on public.attended;
drop policy if exists "see own or shared history" on public.attended;
create policy "see own or shared history" on public.attended for select to authenticated using (
  user_id = auth.uid()
  or (exists (select 1 from public.profiles p where p.id = attended.user_id and p.history_public and not p.hidden)
      and coalesce(attended.end_date, attended.date) < (now() at time zone 'America/New_York')::date - 1));

-- Heroes who said they can grab at one show. Signed-in only, upcoming shows only, never someone who blocked you.
create or replace function public.show_heroes(p_show uuid) returns table (user_id uuid, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select g.user_id, g.created_at
  from show_going g join shows s on s.id = g.show_id join profiles p on p.id = g.user_id
  where auth.uid() is not null and g.show_id = p_show and g.can_grab
    and s.status = 'listed' and coalesce(s.ends_on, s.starts_on) >= (now() at time zone 'America/New_York')::date
    and not p.banned and not p.hidden
    and not exists (select 1 from blocks b where b.blocker = g.user_id and b.blocked = auth.uid())
  order by g.created_at
  limit 300
$$;
revoke execute on function public.show_heroes(uuid) from public, anon;
grant execute on function public.show_heroes(uuid) to authenticated;

-- Asking a hero checks their "can grab" row, which the fan can no longer read directly.
create or replace function public.is_grabbing(p_show uuid, p_hero uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from show_going g join shows s on s.id = g.show_id
                 where g.show_id = p_show and g.user_id = p_hero and g.can_grab and s.status = 'listed');
$$;
revoke execute on function public.is_grabbing(uuid, uuid) from public, anon;
grant execute on function public.is_grabbing(uuid, uuid) to authenticated;
drop policy if exists "ask a hero going to the show" on public.hero_requests;
create policy "ask a hero going to the show" on public.hero_requests for insert to authenticated with check (
  fan_id = auth.uid() and status = 'open' and want_id is null and public.is_grabbing(hero_requests.show_id, hero_requests.hero_id));

-- ===== Delete my account (for people with deal history; people without any are deleted outright) =====
-- Deals stay on the other person's record, under "Deleted account". Everything personal goes.
create or replace function public.scrub_account(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if exists (select 1 from orders where p_user in (buyer_id, seller_id) and status not in ('released','refunded','cancelled')) then
    raise exception 'Finish or cancel your open deals first.' using errcode = 'P0001';
  end if;
  update profiles set handle = 'deleted_' || left(replace(id::text, '-', ''), 12), display_name = 'Deleted account',
    avatar_url = null, banner_url = null, bio = '', about = '', instagram = '', home_metro = '',
    hidden = true, history_public = false, banned = true, email_digest = false
  where id = p_user;
  update wants set status = 'removed' where owner_id = p_user and status = 'open';
  update drops set status = 'removed' where hero_id = p_user and status = 'available';
  update offers set status = 'withdrawn' where hero_id = p_user and status = 'pending';
  update claims set status = 'withdrawn' where fan_id = p_user and status = 'pending';
  for r in select * from (values
      ('show_going','user_id'), ('attended','user_id'), ('follows','user_id'), ('user_follows','follower'), ('user_follows','followee'),
      ('saved_searches','user_id'), ('push_subs','user_id'), ('notify_prefs','user_id'), ('notifications','user_id'),
      ('pitlog_links','user_id'), ('ship_from','owner_id'), ('cal_tokens','user_id'), ('blocks','blocker'),
      ('show_photos','user_id'), ('user_screens','user_id')) as t(tbl, col)
  loop
    if to_regclass('public.' || r.tbl) is not null then
      execute format('delete from public.%I where %I = $1', r.tbl, r.col) using p_user;
    end if;
  end loop;
end $$;
revoke execute on function public.scrub_account(uuid) from public, anon, authenticated;
grant execute on function public.scrub_account(uuid) to service_role;

insert into public.migration_log (name) values ('0018_launch_privacy') on conflict (name) do nothing;
