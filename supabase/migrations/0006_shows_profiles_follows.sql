-- MerchBabes · Shows & Cons, profile customization, artist follows
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.

-- A storage URL in the public "photos" bucket, inside the given user's own folder.
create or replace function public.own_photo(url text, owner uuid) returns boolean
language sql immutable as $$
  select url ~ '^https://' and position('/storage/v1/object/public/photos/' || owner::text || '/' in url) > 0
$$;

-- ===== Profiles: banner, about, accent, Instagram =====
alter table public.profiles add column if not exists about        text not null default '' check (char_length(about) <= 800);
alter table public.profiles add column if not exists banner_url   text;
alter table public.profiles add column if not exists banner_style text not null default 'ember'
  check (banner_style in ('ember','midnight','violet','toxic','blood','steel','ocean','dusk'));
alter table public.profiles add column if not exists accent       text not null default 'ember'
  check (accent in ('ember','rose','violet','sky','emerald','amber'));
alter table public.profiles add column if not exists instagram    text not null default '' check (instagram ~ '^[A-Za-z0-9._]{0,30}$');
alter table public.profiles drop constraint if exists profiles_banner_own;
alter table public.profiles add constraint profiles_banner_own check (banner_url is null or public.own_photo(banner_url, id));
grant select (about, banner_url, banner_style, accent, instagram) on public.profiles to anon, authenticated;
grant update (about, banner_url, banner_style, accent, instagram) on public.profiles to authenticated;

-- ===== Shows & Cons =====
create table if not exists public.shows (
  id          uuid primary key default gen_random_uuid(),
  created_by  uuid not null references public.profiles(id) on delete cascade,
  kind        text not null default 'concert' check (kind in ('concert','con','festival','signing','premiere','meet_greet','sports','other')),
  name        text not null check (char_length(name) between 2 and 100),
  lineup      text[] not null default '{}' check (cardinality(lineup) <= 20 and char_length(array_to_string(lineup, ',')) <= 400),
  starts_on   date not null,
  ends_on     date,
  doors       text not null default '' check (doors ~ '^(([01][0-9]|2[0-3]):[0-5][0-9])?$'),
  venue       text not null check (char_length(venue) between 1 and 100),
  address     text not null default '' check (char_length(address) <= 140),
  city        text not null check (char_length(city) between 2 and 60),
  notes       text not null default '' check (char_length(notes) <= 600),
  poster_url  text,
  status      text not null default 'listed' check (status in ('listed','cancelled','removed')),
  going_count integer not null default 0,
  created_at  timestamptz not null default now(),
  constraint shows_dates check (ends_on is null or ends_on >= starts_on),
  constraint shows_poster_own check (poster_url is null or public.own_photo(poster_url, created_by))
);
create index if not exists shows_upcoming on public.shows (starts_on) where status = 'listed';
alter table public.shows enable row level security;
drop policy if exists "read shows" on public.shows;
drop policy if exists "add shows" on public.shows;
drop policy if exists "edit own shows" on public.shows;
create policy "read shows" on public.shows for select using (status <> 'removed' or created_by = auth.uid() or public.is_admin());
create policy "add shows" on public.shows for insert with check (created_by = auth.uid() and status = 'listed');
create policy "edit own shows" on public.shows for update using (created_by = auth.uid() and status <> 'removed')
  with check (created_by = auth.uid() and status in ('listed','cancelled'));
revoke all on public.shows from anon, authenticated;
grant select on public.shows to anon, authenticated;
grant insert (created_by, kind, name, lineup, starts_on, ends_on, doors, venue, address, city, notes, poster_url) on public.shows to authenticated;
grant update (kind, name, lineup, starts_on, ends_on, doors, venue, address, city, notes, poster_url, status) on public.shows to authenticated;

-- Who's going. Visible to signed-in members only; everyone sees the count.
create table if not exists public.show_going (
  show_id    uuid not null references public.shows(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  can_grab   boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (show_id, user_id)
);
create index if not exists show_going_user on public.show_going (user_id);
alter table public.show_going enable row level security;
drop policy if exists "members see who's going" on public.show_going;
drop policy if exists "mark own going" on public.show_going;
drop policy if exists "change own going" on public.show_going;
drop policy if exists "unmark own going" on public.show_going;
create policy "members see who's going" on public.show_going for select to authenticated using (true);
create policy "mark own going" on public.show_going for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.shows s where s.id = show_going.show_id and s.status = 'listed'));
create policy "change own going" on public.show_going for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "unmark own going" on public.show_going for delete to authenticated using (user_id = auth.uid());
revoke all on public.show_going from anon, authenticated;
grant select, delete on public.show_going to authenticated;
grant insert (show_id, user_id, can_grab) on public.show_going to authenticated;
grant update (can_grab) on public.show_going to authenticated;

create or replace function public.count_going() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update shows set going_count = (select count(*) from show_going g where g.show_id = coalesce(new.show_id, old.show_id))
  where id = coalesce(new.show_id, old.show_id);
  return null;
end $$;
drop trigger if exists show_going_count on public.show_going;
create trigger show_going_count after insert or delete on public.show_going for each row execute function public.count_going();

-- Merch booth photos anyone signed in can add to a show.
create table if not exists public.show_photos (
  id         uuid primary key default gen_random_uuid(),
  show_id    uuid not null references public.shows(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  url        text not null,
  created_at timestamptz not null default now(),
  constraint show_photos_own check (public.own_photo(url, user_id))
);
create index if not exists show_photos_show on public.show_photos (show_id, created_at);
alter table public.show_photos enable row level security;
drop policy if exists "booth photos are public" on public.show_photos;
drop policy if exists "add own booth photos" on public.show_photos;
drop policy if exists "remove own booth photos" on public.show_photos;
create policy "booth photos are public" on public.show_photos for select using (true);
create policy "add own booth photos" on public.show_photos for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.shows s where s.id = show_photos.show_id and s.status = 'listed'));
create policy "remove own booth photos" on public.show_photos for delete to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on public.show_photos from anon, authenticated;
grant select on public.show_photos to anon, authenticated;
grant insert (show_id, user_id, url), delete on public.show_photos to authenticated;

-- ===== Artist follows: shown on profiles, used for alerts =====
create table if not exists public.follows (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  artist     text not null check (char_length(btrim(artist)) between 1 and 80),
  created_at timestamptz not null default now()
);
create unique index if not exists follows_one on public.follows (user_id, lower(artist));
create index if not exists follows_artist on public.follows (lower(artist));
alter table public.follows enable row level security;
drop policy if exists "follows are public" on public.follows;
drop policy if exists "follow as self" on public.follows;
drop policy if exists "unfollow as self" on public.follows;
create policy "follows are public" on public.follows for select using (true);
create policy "follow as self" on public.follows for insert to authenticated with check (user_id = auth.uid());
create policy "unfollow as self" on public.follows for delete to authenticated using (user_id = auth.uid());
revoke all on public.follows from anon, authenticated;
grant select on public.follows to anon, authenticated;
grant insert (user_id, artist), delete on public.follows to authenticated;

-- ===== Wants and drops can be tied to a listed show =====
alter table public.wants add column if not exists show_id uuid references public.shows(id) on delete set null;
alter table public.drops add column if not exists show_id uuid references public.shows(id) on delete set null;
create index if not exists wants_show on public.wants (show_id) where show_id is not null;
create index if not exists drops_show on public.drops (show_id) where show_id is not null;

-- ===== Reports can target a show =====
alter table public.reports drop constraint if exists reports_target_kind_check;
alter table public.reports add constraint reports_target_kind_check check (target_kind in ('want','drop','user','show'));

-- ===== Suspended accounts can't add any of this =====
drop trigger if exists shows_ban on public.shows;
drop trigger if exists show_going_ban on public.show_going;
drop trigger if exists show_photos_ban on public.show_photos;
drop trigger if exists follows_ban on public.follows;
create trigger shows_ban       before insert on public.shows       for each row execute function public.block_banned();
create trigger show_going_ban  before insert on public.show_going  for each row execute function public.block_banned();
create trigger show_photos_ban before insert on public.show_photos for each row execute function public.block_banned();
create trigger follows_ban     before insert on public.follows     for each row execute function public.block_banned();
