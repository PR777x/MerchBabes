-- MerchBabes · hand-off codes, photo checks, trust line, blocking, sold-out reports, saved searches, calendar links
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.

-- ===== Hand-off code: the fan holds a 4-digit code; the hero enters it in person to complete the deal =====
-- Nobody reads this table directly. The fan gets their code from my_handoff_code(); the hero checks it with handoff_with_code().
create table if not exists public.handoff_codes (
  order_id   uuid primary key references public.orders(id) on delete cascade,
  code       text not null check (code ~ '^[0-9]{4}$'),
  tries      integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.handoff_codes enable row level security;
revoke all on public.handoff_codes from anon, authenticated;

create or replace function public.my_handoff_code(p_order uuid) returns text
language plpgsql security definer set search_path = public as $$
declare o orders; c text;
begin
  select * into o from orders where id = p_order;
  if not found or o.mode <> 'direct' or o.buyer_id is distinct from auth.uid() then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status not in ('awaiting_handoff','handed_off') then return null; end if;
  insert into handoff_codes (order_id, code) values (o.id, lpad((floor(random() * 10000))::int::text, 4, '0')) on conflict (order_id) do nothing;
  select code into c from handoff_codes where order_id = o.id;
  return c;
end $$;

-- Returns 'ok' (deal complete), 'wrong', 'locked' (5 wrong tries) or 'no_code' (the fan hasn't opened the deal yet).
create or replace function public.handoff_with_code(p_order uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare o orders; h handoff_codes;
begin
  select * into o from orders where id = p_order for update;
  if not found or o.mode <> 'direct' then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.seller_id is distinct from auth.uid() then raise exception 'Only the hero enters the code' using errcode = '42501'; end if;
  if o.status not in ('awaiting_handoff','handed_off') then raise exception 'This deal already moved on' using errcode = 'P0001'; end if;
  select * into h from handoff_codes where order_id = o.id for update;
  if not found then return 'no_code'; end if;
  if h.tries >= 5 then return 'locked'; end if;
  if h.code <> btrim(coalesce(p_code, '')) then
    update handoff_codes set tries = tries + 1 where order_id = o.id;
    return case when h.tries + 1 >= 5 then 'locked' else 'wrong' end;
  end if;
  update orders set status = 'released', shipped_at = coalesce(shipped_at, now()), delivered_at = coalesce(delivered_at, now()),
    released_at = now(), closed_at = now() where id = o.id;
  if o.kind = 'want' then update wants set status = 'fulfilled' where id = o.want_id; end if;
  insert into order_events (order_id, actor_id, type) values (o.id, auth.uid(), 'handoff_code_verified');
  insert into order_events (order_id, actor_id, type) values (o.id, auth.uid(), 'released');
  return 'ok';
end $$;
revoke execute on function public.my_handoff_code(uuid) from public, anon;
revoke execute on function public.handoff_with_code(uuid, text) from public, anon;
grant execute on function public.my_handoff_code(uuid) to authenticated;
grant execute on function public.handoff_with_code(uuid, text) to authenticated;

-- ===== Photo check: the hero snaps the item at the table, the fan approves before the hero pays =====
create table if not exists public.photo_checks (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders(id) on delete cascade,
  author_id   uuid not null references public.profiles(id) on delete cascade,
  photo_url   text not null check (photo_url ~ '^https://' and char_length(photo_url) <= 500),
  note        text not null default '' check (char_length(note) <= 200),
  status      text not null default 'pending' check (status in ('pending','approved','rejected')),
  answer_note text not null default '' check (char_length(answer_note) <= 200),
  created_at  timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists photo_checks_order on public.photo_checks (order_id, created_at);
alter table public.photo_checks enable row level security;
drop policy if exists "deal parties see photo checks" on public.photo_checks;
drop policy if exists "hero posts photo checks" on public.photo_checks;
create policy "deal parties see photo checks" on public.photo_checks for select to authenticated using (
  public.is_admin() or exists (select 1 from public.orders o where o.id = photo_checks.order_id and auth.uid() in (o.buyer_id, o.seller_id)));
create policy "hero posts photo checks" on public.photo_checks for insert to authenticated with check (
  author_id = auth.uid() and status = 'pending'
  and exists (select 1 from public.orders o where o.id = photo_checks.order_id and o.seller_id = auth.uid() and o.mode = 'direct' and o.status = 'awaiting_handoff'));
revoke all on public.photo_checks from anon, authenticated;
grant select on public.photo_checks to authenticated;
grant insert (order_id, author_id, photo_url, note) on public.photo_checks to authenticated;

create or replace function public.answer_photo_check(p_id uuid, p_ok boolean, p_note text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare c photo_checks; o orders;
begin
  select * into c from photo_checks where id = p_id for update;
  if not found then raise exception 'Photo not found' using errcode = 'P0002'; end if;
  select * into o from orders where id = c.order_id;
  if o.buyer_id is distinct from auth.uid() then raise exception 'Only the fan answers a photo check' using errcode = '42501'; end if;
  if c.status <> 'pending' then raise exception 'You already answered this one' using errcode = 'P0001'; end if;
  update photo_checks set status = case when p_ok then 'approved' else 'rejected' end,
    answer_note = left(btrim(coalesce(p_note, '')), 200), answered_at = now() where id = p_id;
  insert into order_events (order_id, actor_id, type) values (o.id, auth.uid(), case when p_ok then 'photo_approved' else 'photo_rejected' end);
  return o.id;
end $$;
revoke execute on function public.answer_photo_check(uuid, boolean, text) from public, anon;
grant execute on function public.answer_photo_check(uuid, boolean, text) to authenticated;

-- ===== Trust line: deals done, how reliably they finish as a hero, reply time, shows logged, member since =====
create or replace function public.trust_stats(p_ids uuid[])
returns table (id uuid, deals integer, hero_deals integer, hero_misses integer, reply_mins integer, shows integer, since timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id,
    (select count(*) from orders o where p.id in (o.buyer_id, o.seller_id) and o.status = 'released')::int,
    (select count(*) from orders o where o.seller_id = p.id and o.status = 'released')::int,
    -- Deals the hero didn't finish: disputes, refunds, and deals they called off themselves.
    (select count(*) from orders o where o.seller_id = p.id and (o.status in ('disputed','refunded')
       or (o.status = 'cancelled' and exists (select 1 from order_events e where e.order_id = o.id and e.type = 'cancelled' and e.detail->>'by' = p.id::text)))
    )::int,
    -- Median minutes from a deal starting to their first message in it (last 20 deals).
    (select round(percentile_cont(0.5) within group (order by x.mins))::int from (
       select extract(epoch from (fm.at - o.created_at)) / 60 as mins
       from (select o2.id, o2.created_at from orders o2 where p.id in (o2.buyer_id, o2.seller_id) order by o2.created_at desc limit 20) o
       cross join lateral (select min(m.created_at) as at from messages m where m.thread_kind = 'order' and m.thread_id = o.id and m.author_id = p.id) fm
       where fm.at is not null) x),
    ((select count(*) from attended a where a.user_id = p.id)
      + (select count(*) from show_going g join shows s on s.id = g.show_id where g.user_id = p.id and coalesce(s.ends_on, s.starts_on) < (now() at time zone 'America/New_York')::date))::int,
    p.created_at
  from profiles p where p.id = any(p_ids[1:100])
$$;
revoke execute on function public.trust_stats(uuid[]) from public;
grant execute on function public.trust_stats(uuid[]) to anon, authenticated;

-- ===== Blocking: a blocked person can't message, offer, claim or ask you =====
create table if not exists public.blocks (
  blocker    uuid not null references public.profiles(id) on delete cascade,
  blocked    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.blocks enable row level security;
drop policy if exists "see own blocks" on public.blocks;
drop policy if exists "add own blocks" on public.blocks;
drop policy if exists "remove own blocks" on public.blocks;
create policy "see own blocks" on public.blocks for select to authenticated using (blocker = auth.uid());
create policy "add own blocks" on public.blocks for insert to authenticated with check (blocker = auth.uid());
create policy "remove own blocks" on public.blocks for delete to authenticated using (blocker = auth.uid());
revoke all on public.blocks from anon, authenticated;
grant select, delete on public.blocks to authenticated;
grant insert (blocker, blocked) on public.blocks to authenticated;

create or replace function public.is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a))
$$;
revoke execute on function public.is_blocked(uuid, uuid) from public, anon;
grant execute on function public.is_blocked(uuid, uuid) to authenticated, service_role;

-- Messages: no posting into a thread run by someone you've blocked, or who blocked you.
create or replace function public.thread_blocked(k text, tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case k
    when 'want'  then exists (select 1 from wants w where w.id = tid and public.is_blocked(auth.uid(), w.owner_id))
    when 'drop'  then exists (select 1 from drops d where d.id = tid and public.is_blocked(auth.uid(), d.hero_id))
    when 'order' then exists (select 1 from orders o where o.id = tid and public.is_blocked(o.buyer_id, o.seller_id))
    else false end
$$;
drop policy if exists "thread members post" on public.messages;
create policy "thread members post" on public.messages for insert with check (
  author_id = auth.uid() and public.in_thread(thread_kind, thread_id) and not public.thread_blocked(thread_kind, thread_id));

create or replace function public.no_blocked_contact() returns trigger
language plpgsql security definer set search_path = public as $$
declare other uuid; me uuid;
begin
  if tg_table_name = 'offers' then me := new.hero_id; select owner_id into other from wants where id = new.want_id;
  elsif tg_table_name = 'claims' then me := new.fan_id; select hero_id into other from drops where id = new.drop_id;
  elsif tg_table_name = 'hero_requests' then me := new.fan_id; other := new.hero_id;
  end if;
  if other is not null and public.is_blocked(me, other) then
    raise exception 'You can’t contact this person' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists offers_blocked on public.offers;
create trigger offers_blocked before insert on public.offers for each row execute function public.no_blocked_contact();
drop trigger if exists claims_blocked on public.claims;
create trigger claims_blocked before insert on public.claims for each row execute function public.no_blocked_contact();
drop trigger if exists hero_requests_blocked on public.hero_requests;
create trigger hero_requests_blocked before insert on public.hero_requests for each row execute function public.no_blocked_contact();

-- ===== Sold-out reports on the price board: newest report per item and size wins =====
create table if not exists public.stock_reports (
  id         uuid primary key default gen_random_uuid(),
  show_id    uuid not null references public.shows(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  item       text not null check (char_length(btrim(item)) between 2 and 80),
  size       text not null default '' check (char_length(size) <= 12),
  sold_out   boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists stock_reports_show on public.stock_reports (show_id, created_at desc);
alter table public.stock_reports enable row level security;
drop policy if exists "stock reports are public" on public.stock_reports;
drop policy if exists "report stock at listed shows" on public.stock_reports;
drop policy if exists "remove own stock reports" on public.stock_reports;
create policy "stock reports are public" on public.stock_reports for select using (true);
create policy "report stock at listed shows" on public.stock_reports for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.shows s where s.id = stock_reports.show_id and s.status <> 'removed'));
create policy "remove own stock reports" on public.stock_reports for delete to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on public.stock_reports from anon, authenticated;
grant select on public.stock_reports to anon, authenticated;
grant insert (show_id, user_id, item, size, sold_out), delete on public.stock_reports to authenticated;
drop trigger if exists stock_reports_ban on public.stock_reports;
create trigger stock_reports_ban before insert on public.stock_reports for each row execute function public.block_banned();

-- ===== Saved searches: alert me when a matching drop or want goes up =====
create table if not exists public.saved_searches (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  artist     text not null default '' check (char_length(artist) <= 80),
  words      text not null default '' check (char_length(words) <= 80),
  size       text not null default '' check (char_length(size) <= 12),
  max_cents  integer check (max_cents is null or max_cents between 100 and 1000000),
  kind       text not null default 'drops' check (kind in ('drops','wants','both')),
  created_at timestamptz not null default now(),
  check (artist <> '' or words <> '')
);
create index if not exists saved_searches_user on public.saved_searches (user_id);
alter table public.saved_searches enable row level security;
drop policy if exists "own saved searches" on public.saved_searches;
drop policy if exists "add saved searches" on public.saved_searches;
drop policy if exists "remove saved searches" on public.saved_searches;
create policy "own saved searches" on public.saved_searches for select to authenticated using (user_id = auth.uid());
create policy "add saved searches" on public.saved_searches for insert to authenticated with check (
  user_id = auth.uid() and (select count(*) from public.saved_searches x where x.user_id = auth.uid()) < 20);
create policy "remove saved searches" on public.saved_searches for delete to authenticated using (user_id = auth.uid());
revoke all on public.saved_searches from anon, authenticated;
grant select, delete on public.saved_searches to authenticated;
grant insert (user_id, artist, words, size, max_cents, kind) on public.saved_searches to authenticated;

-- ===== Private calendar links: one secret token per person; only the server reads it =====
create table if not exists public.cal_tokens (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  token      text not null unique check (token ~ '^[A-Za-z0-9_-]{32,64}$'),
  created_at timestamptz not null default now()
);
alter table public.cal_tokens enable row level security;
revoke all on public.cal_tokens from anon, authenticated;

-- ===== Daily upkeep: "show's over" nudge now points to the one-tap move to the next date =====
create or replace function public.daily_jobs(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'America/New_York')::date; n_rem int := 0; n_over int := 0;
begin
  if not import_ok(p_token) then raise exception 'Import code not accepted' using errcode = '42501'; end if;

  -- Every followed band gets a profile row; refresh tour-date and follower counts.
  insert into artists (key, name) select lower(artist), min(artist) from follows group by lower(artist) on conflict (key) do nothing;
  -- Counted in one pass (lineups unnested once), not one scan per band, so it stays fast with thousands of shows.
  with up as (
    select lower(x) as k, count(*) as n from shows s, unnest(s.lineup) as x
    where s.status = 'listed' and coalesce(s.ends_on, s.starts_on) >= today group by 1),
  fl as (select lower(artist) as k, count(*) as n from follows group by 1),
  want as (
    select a2.key, coalesce(up.n, 0) as upc, coalesce(fl.n, 0) as fol
    from artists a2 left join up on up.k = a2.key left join fl on fl.k = a2.key)
  update artists a set upcoming_count = w.upc, followers = w.fol
  from want w
  where a.key = w.key and (a.upcoming_count <> w.upc or a.followers <> w.fol);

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
         'Did you get it? Close the want if you did. If not, move it to the next date near you in one tap.', '/wants/' || w.id
  from wants w
  where w.status = 'open' and w.show_date = today - 1
    and not exists (select 1 from notifications n where n.user_id = w.owner_id and n.link = '/wants/' || w.id and n.title like 'Show’s over:%');
  get diagnostics n_over = row_count;

  return jsonb_build_object('reminders', n_rem, 'nudges', n_over);
end $$;
