-- MerchBabes · faster daily upkeep (the band-count step timed out once thousands of shows were imported).
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.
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
         'Did you get it? Close the want if you did. Leave it open if a hero might still have extras.', '/wants/' || w.id
  from wants w
  where w.status = 'open' and w.show_date = today - 1
    and not exists (select 1 from notifications n where n.user_id = w.owner_id and n.link = '/wants/' || w.id and n.title like 'Show’s over:%');
  get diagnostics n_over = row_count;

  return jsonb_build_object('reminders', n_rem, 'nudges', n_over);
end $$;
