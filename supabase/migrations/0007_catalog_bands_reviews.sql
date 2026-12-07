-- MerchBabes · automatic tour dates (Ticketmaster), band profiles, deal reviews, daily reminders
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- The last line prints a code for GitHub (MB_IMPORT_TOKEN) the first time you run it.

-- ===== Shows can come from the daily import =====
create or replace function public.lineup_key(l text[]) returns text
language sql immutable as $$ select lower('|' || array_to_string(l, '|') || '|') $$;

alter table public.shows alter column created_by drop not null;
alter table public.shows add column if not exists source      text not null default 'user' check (source in ('user','ticketmaster'));
alter table public.shows add column if not exists external_id text;
alter table public.shows add column if not exists ticket_url  text check (ticket_url is null or ticket_url ~ '^https://');
alter table public.shows add column if not exists status_note text not null default '' check (char_length(status_note) <= 40);
alter table public.shows add column if not exists synced_at   timestamptz;
alter table public.shows add column if not exists lineup_key  text generated always as (public.lineup_key(lineup)) stored;
create unique index if not exists shows_external on public.shows (external_id) where external_id is not null;
alter table public.shows drop constraint if exists shows_poster_own;
alter table public.shows drop constraint if exists shows_poster_ok;
alter table public.shows add constraint shows_poster_ok check (
  poster_url is null
  or (created_by is not null and public.own_photo(poster_url, created_by))
  or poster_url ~ '^https://[a-z0-9.-]+\.(ticketm\.net|ticketmaster\.com)/');

-- ===== Band profiles =====
create table if not exists public.artists (
  key            text primary key check (key = lower(key) and char_length(key) between 1 and 80),
  name           text not null check (char_length(name) between 1 and 80),
  slug           text generated always as (btrim(regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g'), '-')) stored,
  tm_id          text,
  image_url      text check (image_url is null or image_url ~ '^https://'),
  genre          text not null default '' check (char_length(genre) <= 40),
  links          jsonb not null default '{}'::jsonb,
  bio            text not null default '' check (char_length(bio) <= 1500),
  wiki_url       text check (wiki_url is null or wiki_url ~ '^https://[a-z]+\.wikipedia\.org/'),
  fans           integer,
  upcoming_count integer not null default 0,
  followers      integer not null default 0,
  checked_at     timestamptz,
  updated_at     timestamptz not null default now()
);
create index if not exists artists_slug on public.artists (slug);
create index if not exists artists_rank on public.artists (upcoming_count desc, followers desc);
alter table public.artists enable row level security;
drop policy if exists "band profiles are public" on public.artists;
create policy "band profiles are public" on public.artists for select using (true);
revoke all on public.artists from anon, authenticated;
grant select on public.artists to anon, authenticated;

-- ===== Import access: a code only the daily GitHub job knows =====
create table if not exists public.import_keys (name text primary key, token_hash text not null, created_at timestamptz not null default now());
alter table public.import_keys enable row level security;
revoke all on public.import_keys from anon, authenticated;

create or replace function public.import_ok(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from import_keys where name = 'catalog' and token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex'))
$$;
revoke execute on function public.import_ok(text) from public, anon, authenticated;

create or replace function public.rotate_import_token() returns text
language plpgsql security definer set search_path = public as $$
declare t text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  insert into import_keys (name, token_hash) values ('catalog', encode(sha256(convert_to(t, 'UTF8')), 'hex'))
  on conflict (name) do update set token_hash = excluded.token_hash, created_at = now();
  return t;
end $$;
revoke execute on function public.rotate_import_token() from public, anon, authenticated;

-- Upserts a batch of tour dates and band details. Called by the daily job through merchbabes.com.
create or replace function public.import_catalog(p_token text, p_events jsonb, p_artists jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e jsonb; a jsonb; r record; l text[]; nm text; img text; links jsonb;
  n_new int := 0; n_upd int := 0; n_claim int := 0; n_skip int := 0;
  k text; d date; v text; c text; tkt text; tm text; kd text; st text; note text;
begin
  if not import_ok(p_token) then raise exception 'Import code not accepted' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_events, '[]')) <> 'array' or jsonb_array_length(coalesce(p_events, '[]')) > 500
     or jsonb_array_length(coalesce(p_artists, '[]')) > 500 then raise exception 'Batch too large'; end if;

  for a in select * from jsonb_array_elements(coalesce(p_artists, '[]')) loop
    nm := left(btrim(coalesce(a->>'name', '')), 80);
    continue when nm = '';
    img := nullif(a->>'image', ''); if img !~ '^https://' then img := null; end if;
    select coalesce(jsonb_object_agg(key, value), '{}') into links from jsonb_each_text(coalesce(a->'links', '{}'))
      where key in ('homepage','instagram','spotify','youtube','facebook','tiktok') and value ~ '^https://' and char_length(value) <= 300;
    insert into artists (key, name, tm_id, image_url, genre, links, updated_at)
    values (lower(nm), nm, nullif(a->>'tm_id', ''), img, left(coalesce(a->>'genre', ''), 40), links, now())
    on conflict (key) do update set
      tm_id = coalesce(excluded.tm_id, artists.tm_id),
      image_url = coalesce(excluded.image_url, artists.image_url),
      genre = case when excluded.genre <> '' then excluded.genre else artists.genre end,
      links = artists.links || excluded.links, updated_at = now();
  end loop;

  for e in select * from jsonb_array_elements(coalesce(p_events, '[]')) loop
    k := left(coalesce(e->>'id', ''), 80); v := left(btrim(coalesce(e->>'venue', '')), 100); c := left(btrim(coalesce(e->>'city', '')), 60);
    if k = '' or v = '' or char_length(c) < 2 or coalesce(e->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then n_skip := n_skip + 1; continue; end if;
    d := (e->>'date')::date;
    nm := left(btrim(coalesce(e->>'name', '')), 100); if char_length(nm) < 2 then nm := left(v, 100); end if;
    select coalesce(array_agg(x), '{}') into l from (select left(btrim(x), 60) as x from jsonb_array_elements_text(coalesce(e->'lineup', '[]')) x where btrim(x) <> '' limit 12) s;
    while char_length(array_to_string(l, ',')) > 400 loop l := l[1:cardinality(l) - 1]; end loop;
    tkt := nullif(e->>'url', ''); if tkt !~ '^https://' or char_length(tkt) > 500 then tkt := null; end if;
    img := nullif(e->>'image', ''); if img !~ '^https://[a-z0-9.-]+\.(ticketm\.net|ticketmaster\.com)/' then img := null; end if;
    tm := coalesce(e->>'time', ''); if tm !~ '^([01]\d|2[0-3]):[0-5]\d$' then tm := ''; end if;
    kd := coalesce(e->>'kind', 'concert'); if kd not in ('concert','con','festival','signing','premiere','meet_greet','sports','other') then kd := 'concert'; end if;
    st := case when (e->>'cancelled')::boolean is true then 'cancelled' else 'listed' end;
    note := left(coalesce(e->>'note', ''), 40);

    select id, source, status into r from shows where external_id = k limit 1;
    if found then
      if r.status = 'removed' then n_skip := n_skip + 1; continue; end if;
      if r.source = 'ticketmaster' then
        update shows set kind = kd, name = nm, lineup = l, starts_on = d, doors = tm, venue = v, city = c,
          address = left(coalesce(e->>'address', ''), 140), ticket_url = tkt, poster_url = coalesce(img, poster_url),
          status = st, status_note = note, synced_at = now() where id = r.id;
      else
        update shows set ticket_url = coalesce(tkt, ticket_url), status_note = note, synced_at = now() where id = r.id;
      end if;
      n_upd := n_upd + 1; continue;
    end if;

    -- A fan already listed this show by hand: link it instead of making a duplicate.
    update shows s set external_id = k, ticket_url = coalesce(s.ticket_url, tkt), status_note = note, synced_at = now()
     where s.id = (select id from shows where source = 'user' and external_id is null and status <> 'removed'
                    and starts_on = d and lower(city) = lower(c)
                    and (lower(venue) = lower(v) or (cardinality(l) > 0 and lineup_key like '%|' || lower(l[1]) || '|%'))
                    order by created_at limit 1)
    returning s.id into r;
    if found then n_claim := n_claim + 1; continue; end if;

    insert into shows (source, external_id, created_by, kind, name, lineup, starts_on, doors, venue, address, city, poster_url, ticket_url, status, status_note, synced_at)
    values ('ticketmaster', k, null, kd, nm, l, d, tm, v, left(coalesce(e->>'address', ''), 140), c, img, tkt, st, note, now());
    n_new := n_new + 1;
  end loop;
  return jsonb_build_object('new', n_new, 'updated', n_upd, 'linked', n_claim, 'skipped', n_skip);
end $$;
revoke execute on function public.import_catalog(text, jsonb, jsonb) from public;
grant execute on function public.import_catalog(text, jsonb, jsonb) to anon, authenticated;

-- Band details looked up when someone opens a band page (Wikipedia summary, Deezer photo). Server only.
create or replace function public.set_artist_profile(p_name text, p_bio text, p_wiki text, p_image text, p_fans integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into artists (key, name, bio, wiki_url, image_url, fans, checked_at)
  values (lower(left(btrim(p_name), 80)), left(btrim(p_name), 80), left(coalesce(p_bio, ''), 1500),
          case when p_wiki ~ '^https://[a-z]+\.wikipedia\.org/' then p_wiki end,
          case when p_image ~ '^https://' then p_image end, p_fans, now())
  on conflict (key) do update set
    bio = case when excluded.bio <> '' then excluded.bio else artists.bio end,
    wiki_url = coalesce(excluded.wiki_url, artists.wiki_url),
    image_url = coalesce(artists.image_url, excluded.image_url),
    fans = coalesce(excluded.fans, artists.fans), checked_at = now();
end $$;
revoke execute on function public.set_artist_profile(text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.set_artist_profile(text, text, text, text, integer) to service_role;

-- ===== Daily jobs: band counts, show reminders, "show's over" nudges =====
create or replace function public.daily_jobs(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'America/New_York')::date; n_rem int := 0; n_over int := 0;
begin
  if not import_ok(p_token) then raise exception 'Import code not accepted' using errcode = '42501'; end if;

  -- Every followed band gets a profile row; refresh tour-date and follower counts.
  insert into artists (key, name) select lower(artist), min(artist) from follows group by lower(artist) on conflict (key) do nothing;
  update artists a set
    upcoming_count = (select count(*) from shows s where s.status = 'listed' and coalesce(s.ends_on, s.starts_on) >= today
                        and s.lineup_key like '%|' || replace(replace(a.key, '%', '\%'), '_', '\_') || '|%'),
    followers = (select count(*) from follows f where lower(f.artist) = a.key)
  where a.key is not null; -- Supabase rejects UPDATEs without a WHERE clause from the API

  -- Tomorrow's shows: remind everyone going (once).
  insert into notifications (user_id, title, body, link)
  select g.user_id, left('Tomorrow: ' || s.name, 160),
         left(s.venue || ', ' || s.city || '. ' ||
           (select count(*) from wants w where w.show_id = s.id and w.status = 'open') || ' open wants for this show.'
           || case when g.can_grab then ' You said you can grab merch, so check them before doors.' else '' end, 400),
         '/shows/' || s.id
  from show_going g join shows s on s.id = g.show_id
  where s.status = 'listed' and s.starts_on = today + 1
    and not exists (select 1 from notifications n where n.user_id = g.user_id and n.link = '/shows/' || s.id and n.title like 'Tomorrow:%');
  get diagnostics n_rem = row_count;

  -- Shows that just happened: nudge fans whose want is still open (once).
  insert into notifications (user_id, title, body, link)
  select w.owner_id, left('Show’s over: ' || w.artist || ' — ' || w.item, 160),
         'Did you get it? Close the want if you did. Leave it open if a hero might still have extras.', '/wants/' || w.id
  from wants w
  where w.status = 'open' and w.show_date = today - 1
    and not exists (select 1 from notifications n where n.user_id = w.owner_id and n.link = '/wants/' || w.id and n.title like 'Show’s over:%');
  get diagnostics n_over = row_count;

  return jsonb_build_object('reminders', n_rem, 'nudges', n_over);
end $$;
revoke execute on function public.daily_jobs(text) from public;
grant execute on function public.daily_jobs(text) to anon, authenticated;

-- ===== Reviews after a completed deal =====
create table if not exists public.reviews (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  subject_id  uuid not null references public.profiles(id) on delete cascade,
  rating      text not null check (rating in ('up','down')),
  body        text not null default '' check (char_length(body) <= 280),
  created_at  timestamptz not null default now(),
  unique (order_id, reviewer_id)
);
create index if not exists reviews_subject on public.reviews (subject_id, created_at desc);
alter table public.reviews enable row level security;
drop policy if exists "reviews are public" on public.reviews;
drop policy if exists "review a completed deal" on public.reviews;
create policy "reviews are public" on public.reviews for select using (true);
create policy "review a completed deal" on public.reviews for insert to authenticated with check (
  reviewer_id = auth.uid() and exists (
    select 1 from public.orders o where o.id = reviews.order_id and o.status = 'released'
      and ((o.buyer_id = auth.uid() and o.seller_id = reviews.subject_id) or (o.seller_id = auth.uid() and o.buyer_id = reviews.subject_id))));
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to anon, authenticated;
grant insert (order_id, reviewer_id, subject_id, rating, body) on public.reviews to authenticated;
drop trigger if exists reviews_ban on public.reviews;
create trigger reviews_ban before insert on public.reviews for each row execute function public.block_banned();

-- ===== The code for GitHub (printed once; run "select public.rotate_import_token();" to make a new one) =====
select case when exists (select 1 from public.import_keys where name = 'catalog')
  then 'Already set. To make a new code, run: select public.rotate_import_token();'
  else public.rotate_import_token() end as "MB_IMPORT_TOKEN";
