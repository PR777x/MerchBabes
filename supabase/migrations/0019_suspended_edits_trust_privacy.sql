-- MerchBabes · suspended accounts can't edit or reopen listings; the trust line respects "Show my past shows".
--   * A suspended account can't edit its wants, drops or shows, or reopen them. It can still take one down
--     (cancel or close it with nothing else changed). Deal steps and the server are unaffected.
--   * The "N shows logged" count on the trust line only shows when that person shares their past shows,
--     or to the person themself. "Past" matches the profile rule: over by more than a day.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.

-- ===== Suspended accounts: no edits, no reopening =====
-- Security invoker on purpose: current_user is 'authenticated' only for edits a person sends directly.
-- Deal functions run as their owner and the server runs as service_role, so both pass.
create or replace function public.block_banned_edits() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if current_user = 'authenticated' and public.is_banned(auth.uid()) then
    -- Taking something down is still allowed, as long as nothing else changes with it.
    if new.status in ('cancelled', 'closed')
       and (to_jsonb(new) - 'status' - 'lineup_key') = (to_jsonb(old) - 'status' - 'lineup_key') then
      return new;
    end if;
    raise exception 'Your account is suspended. Contact the board admin.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists wants_ban_edits on public.wants;
drop trigger if exists drops_ban_edits on public.drops;
drop trigger if exists shows_ban_edits on public.shows;
create trigger wants_ban_edits before update on public.wants for each row execute function public.block_banned_edits();
create trigger drops_ban_edits before update on public.drops for each row execute function public.block_banned_edits();
create trigger shows_ban_edits before update on public.shows for each row execute function public.block_banned_edits();

-- ===== Trust line: past-show count only when shared =====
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
    -- Past shows: null (not shown) unless they share their history, or it's their own.
    case when p.id = auth.uid() or (p.history_public and not p.hidden) then
      ((select count(*) from attended a where a.user_id = p.id
          and coalesce(a.end_date, a.date) < (now() at time zone 'America/New_York')::date - 1)
        + (select count(*) from show_going g join shows s on s.id = g.show_id
           where g.user_id = p.id and coalesce(s.ends_on, s.starts_on) < (now() at time zone 'America/New_York')::date - 1))::int
    end,
    p.created_at
  from profiles p where p.id = any(p_ids[1:100])
$$;
revoke execute on function public.trust_stats(uuid[]) from public;
grant execute on function public.trust_stats(uuid[]) to anon, authenticated;

insert into public.migration_log (name) values ('0019_suspended_edits_trust_privacy') on conflict (name) do nothing;
