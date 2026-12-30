-- MerchBabes · tools for shows that have more than one page
-- Running this file joins NOTHING. It adds the tools and ends with a list of the shows that would be joined.
--   select * from duplicate_shows();            the list, any time. Changes nothing.
--   select merge_duplicate_shows();             joins them. Says how many, and prints the line that undoes it.
--   select undo_show_merge('…that batch id…');  puts everything back.
-- Joining deletes nothing: wants, drops, going, photos, prices, sold-out reports, asks and Pit Log links move to the page
-- that's kept, and the copy is marked removed. Old links to a copy open the kept page.
-- Only pages the daily import made are joined. A page a fan made is theirs, so it's left alone.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.

alter table public.shows add column if not exists merged_into uuid references public.shows(id) on delete set null;
create index if not exists shows_merged on public.shows (merged_into) where merged_into is not null;

-- What each merge did, row by row, so it can be put back. Server only.
create table if not exists public.show_merges (
  batch      uuid not null,
  copy_id    uuid not null references public.shows(id) on delete cascade,
  kept_id    uuid not null references public.shows(id) on delete cascade,
  before     jsonb not null,   -- the copy's old status
  moved      jsonb not null,   -- table → ids of the rows that moved
  merged_at  timestamptz not null default now(),
  undone_at  timestamptz,
  primary key (batch, copy_id)
);
alter table public.show_merges enable row level security;
revoke all on public.show_merges from anon, authenticated;

-- ===== Is this the same night, listed twice? The same rule as src/lib/sameShow.ts; change them together. =====
create or replace function public.show_norm(t text) returns text
language sql immutable as $$ select regexp_replace(replace(normalize(lower(coalesce(t, '')), nfkd), '&', 'and'), '[^a-z0-9]', '', 'g') $$;

-- "131 West 3rd Street" and "131 W. 3rd St" → "131 w 3rd"; null when there's no street number.
create or replace function public.show_street(t text) returns text
language sql immutable as $$
  select lower(m[1] || ' ' || coalesce(left(m[2], 1), '') || ' ' || m[3])
  from regexp_match(coalesce(t, ''), '^\s*(\d+)\s+(?:(n|s|e|w|north|south|east|west)\.?\s+)?([a-z0-9]+)', 'i') m where m is not null
$$;
-- Which show of the night a name says it is: "(Early Show)" → early.
create or replace function public.show_set(t text) returns text
language sql immutable as $$
  select coalesce((select lower(coalesce(m[1], 'matinee')) from regexp_match(coalesce(t, ''), '\m(early|late|matinee|evening|1st|2nd|first|second)[\s-]+(?:show|set|performance)\M|\mmatinee\M', 'i') m where m is not null), '')
$$;

create or replace function public.same_show(a public.shows, b public.shows) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  pass text := '\m(pass|passes|(?<!hotel )packages?|subscriptions?|(\d+|two|three|four)[\s-]*(day|night)s?|weekend[\s-]*(ticket|ga|vip|admission)s?|weekender)\M';
  h text; g text; x text; y text; sa text; sb text; same_city boolean; same_street boolean;
begin
  if a.starts_on <> b.starts_on or a.doors = '' or a.doors <> b.doors then return false; end if;
  if (a.name ~* pass) <> (b.name ~* pass) or show_set(a.name) <> show_set(b.name) then return false; end if;
  h := show_norm(coalesce(nullif(a.lineup[1], ''), a.name)); g := show_norm(coalesce(nullif(b.lineup[1], ''), b.name));
  if not ((h <> '' and h = g) or (show_norm(a.name) <> '' and show_norm(a.name) = show_norm(b.name))) then return false; end if;
  x := show_norm(regexp_replace(a.venue, '^\s*the\s+', '', 'i')); y := show_norm(regexp_replace(b.venue, '^\s*the\s+', '', 'i'));
  if x = '' or y = '' then return false; end if;
  same_city := show_norm(a.city) = show_norm(b.city);
  same_street := coalesce(show_street(a.address) = show_street(b.address), false);
  if not same_city then
    sa := case when position(',' in a.city) > 0 then show_norm(substr(a.city, position(',' in a.city) + 1)) else '' end;
    sb := case when position(',' in b.city) > 0 then show_norm(substr(b.city, position(',' in b.city) + 1)) else '' end;
    return x = y and same_street and sa <> '' and sa = sb;
  end if;
  if x = y then return true; end if;
  if least(length(x), length(y)) >= 5 and (position(x in y) > 0 or position(y in x) > 0) then return true; end if;
  return same_street;
end $$;

create or replace function public.is_resale_listing(ext text, url text) returns boolean
language sql immutable as $$ select coalesce(ext, '') ~* '^Z7r9' or coalesce(url, '') ~* 'ticketmaster\.com/event/Z7r9|//travel\.ticketmaster\.com/' $$;

-- ===== The list: every upcoming show with more than one imported page. Reads only. =====
create or replace function public.duplicate_shows() returns table (
  kept_id uuid, copy_id uuid, show_date date, start_time text, show text, kept_venue text, copy_venue text, city text,
  kept_has text, copy_has text, kept_link text, copy_link text)
language plpgsql stable security definer set search_path = public as $$
declare r record; k record; found_kept boolean; keeps uuid[] := '{}'; slot text := '';
begin
  for r in
    select s as rec, s.id, s.starts_on || ' ' || s.doors as slot, n.wants, n.drops, n.other, s.going_count
    from shows s cross join lateral (select
        (select count(*) from wants w where w.show_id = s.id and w.status <> 'removed') as wants,
        (select count(*) from drops d where d.show_id = s.id and d.status <> 'removed') as drops,
        (select count(*) from show_photos p where p.show_id = s.id) + (select count(*) from merch_prices p where p.show_id = s.id)
          + (select count(*) from stock_reports p where p.show_id = s.id) + (select count(*) from hero_requests p where p.show_id = s.id) as other) n
    where s.source = 'ticketmaster' and s.status <> 'removed' and s.doors <> '' and s.starts_on >= (now() at time zone 'America/New_York')::date
      and exists (select 1 from shows o where o.id <> s.id and o.starts_on = s.starts_on and o.doors = s.doors and o.source = 'ticketmaster' and o.status <> 'removed')
    -- Best page first: the box office listing, then one still on, then the busiest, then the oldest.
    order by s.starts_on, s.doors, is_resale_listing(s.external_id, s.ticket_url),
      (s.status = 'listed') desc, (n.wants + n.drops + n.other + s.going_count) desc, s.created_at, s.id
  loop
    if r.slot <> slot then slot := r.slot; keeps := '{}'; end if;
    found_kept := false;
    for k in select s as rec, s.id, s.name, s.venue, s.going_count, s.status from shows s where s.id = any(keeps) order by array_position(keeps, s.id) loop
      if same_show(k.rec, r.rec) then
        kept_id := k.id; copy_id := r.id; show_date := (r.rec).starts_on; start_time := (r.rec).doors; show := k.name || case when show_norm(k.name) <> show_norm((r.rec).name) then ' · copy: ' || (r.rec).name else '' end;
        kept_venue := k.venue; copy_venue := (r.rec).venue; city := (r.rec).city;
        kept_has := (select count(*) from wants w where w.show_id = k.id and w.status <> 'removed') || ' wants, ' || (select count(*) from drops d where d.show_id = k.id and d.status <> 'removed') || ' drops, ' || k.going_count || ' going' || case when k.status = 'cancelled' then ', CANCELLED' else '' end;
        copy_has := r.wants || ' wants, ' || r.drops || ' drops, ' || r.going_count || ' going' || case when (r.rec).status = 'cancelled' then ', CANCELLED' else '' end;
        kept_link := '/shows/' || k.id; copy_link := '/shows/' || r.id;
        found_kept := true; return next; exit;
      end if;
    end loop;
    if not found_kept then keeps := keeps || r.id; end if;
  end loop;
end $$;

-- ===== The merge. All of it happens, or none of it. =====
create or replace function public.merge_duplicate_shows() returns text
language plpgsql security definer set search_path = public as $$
declare
  p record; c shows; k shows; moved jsonb; before jsonb; ids jsonb; t text; b uuid := gen_random_uuid(); n int := 0; grabs jsonb;
begin
  lock table shows in share row exclusive mode; -- the daily import waits its turn
  for p in select * from duplicate_shows() loop
    select * into c from shows where id = p.copy_id; select * into k from shows where id = p.kept_id;
    moved := '{}';
    foreach t in array array['wants','drops','show_photos','merch_prices','stock_reports','hero_requests'] loop
      execute format('with u as (update public.%I set show_id = $1 where show_id = $2 returning id) select coalesce(jsonb_agg(id), ''[]'') from u', t) into ids using k.id, c.id;
      moved := moved || jsonb_build_object(t, ids);
    end loop;
    with u as (update pitlog_shows set show_id = k.id where show_id = c.id returning user_id, pitlog_show_id)
      select coalesce(jsonb_agg(jsonb_build_array(user_id, pitlog_show_id)), '[]') into ids from u;
    moved := moved || jsonb_build_object('pitlog_shows', ids);
    -- Someone going on both pages counts once: their row on the copy stays put, and an offer to grab carries over.
    with g as (update show_going x set can_grab = true from show_going y where x.show_id = k.id and y.show_id = c.id and y.user_id = x.user_id and y.can_grab and not x.can_grab returning x.user_id)
      select coalesce(jsonb_agg(user_id), '[]') into grabs from g;
    with u as (update show_going x set show_id = k.id where x.show_id = c.id and not exists (select 1 from show_going y where y.show_id = k.id and y.user_id = x.user_id) returning user_id)
      select coalesce(jsonb_agg(user_id), '[]') into ids from u;
    moved := moved || jsonb_build_object('show_going', ids, 'grabs', grabs);

    before := jsonb_build_object('status', c.status);
    update shows set status = 'removed', merged_into = k.id where id = c.id;
    update shows s set going_count = (select count(*) from show_going g where g.show_id = s.id) where s.id in (c.id, k.id);
    insert into show_merges (batch, copy_id, kept_id, before, moved) values (b, c.id, k.id, before, moved);
    n := n + 1;
  end loop;
  if n = 0 then return 'Nothing to join. Every upcoming show has one page.'; end if;
  return n || ' extra pages joined to the shows they copy. To put it all back: select undo_show_merge(''' || b || ''');';
end $$;

-- Puts one merge back. Rows somebody has moved or removed since are left as they are.
create or replace function public.undo_show_merge(p_batch uuid) returns text
language plpgsql security definer set search_path = public as $$
declare m record; t text; n int := 0;
begin
  lock table shows in share row exclusive mode;
  for m in select * from show_merges where batch = p_batch and undone_at is null order by merged_at desc, copy_id loop
    foreach t in array array['wants','drops','show_photos','merch_prices','stock_reports','hero_requests'] loop
      execute format('update public.%I set show_id = $1 where show_id = $2 and id::text in (select jsonb_array_elements_text($3))', t) using m.copy_id, m.kept_id, m.moved->t;
    end loop;
    update pitlog_shows set show_id = m.copy_id where show_id = m.kept_id and jsonb_build_array(user_id, pitlog_show_id) in (select jsonb_array_elements(m.moved->'pitlog_shows'));
    update show_going x set show_id = m.copy_id where x.show_id = m.kept_id and x.user_id::text in (select jsonb_array_elements_text(m.moved->'show_going'))
      and not exists (select 1 from show_going y where y.show_id = m.copy_id and y.user_id = x.user_id);
    update show_going set can_grab = false where show_id = m.kept_id and user_id::text in (select jsonb_array_elements_text(m.moved->'grabs'));
    update shows set status = m.before->>'status', merged_into = null where id = m.copy_id;
    update shows s set going_count = (select count(*) from show_going g where g.show_id = s.id) where s.id in (m.copy_id, m.kept_id);
    update show_merges set undone_at = now() where batch = m.batch and copy_id = m.copy_id;
    n := n + 1;
  end loop;
  return n || ' pages put back.';
end $$;

-- ===== Old links to a copy: which page is it now? Anyone can ask; it only answers for joined shows. =====
create or replace function public.merged_show(p_show uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare at uuid := p_show; nxt uuid;
begin
  for i in 1..10 loop
    select merged_into into nxt from shows where id = at;
    exit when nxt is null;
    at := nxt;
  end loop;
  return case when at <> p_show and exists (select 1 from shows where id = at and status <> 'removed') then at end;
end $$;

revoke execute on function public.duplicate_shows() from public, anon, authenticated;
revoke execute on function public.merge_duplicate_shows() from public, anon, authenticated;
revoke execute on function public.undo_show_merge(uuid) from public, anon, authenticated;
revoke execute on function public.merged_show(uuid) from public;
grant execute on function public.merged_show(uuid) to anon, authenticated, service_role;

insert into public.migration_log (name) values ('0021_merge_duplicate_shows') on conflict (name) do nothing;

-- The list. Nothing has been joined yet.
select * from public.duplicate_shows();
