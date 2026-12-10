-- MerchBabes · follow people (heroes and fans you like dealing with)
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.

create table if not exists public.user_follows (
  follower   uuid not null references public.profiles(id) on delete cascade,
  followee   uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
create index if not exists user_follows_followee on public.user_follows (followee);
alter table public.user_follows enable row level security;
drop policy if exists "follows are visible to members" on public.user_follows;
drop policy if exists "follow people" on public.user_follows;
drop policy if exists "unfollow people" on public.user_follows;
-- Signed-in members can see who follows whom (for counts and lists). Nobody can follow for someone else,
-- and you can't follow someone who blocked you (or whom you blocked).
create policy "follows are visible to members" on public.user_follows for select to authenticated using (true);
create policy "follow people" on public.user_follows for insert to authenticated with check (
  follower = auth.uid() and not public.is_banned() and not public.is_blocked(follower, followee)
  and (select count(*) from public.user_follows f where f.follower = auth.uid()) < 1000);
create policy "unfollow people" on public.user_follows for delete to authenticated using (follower = auth.uid());
revoke all on public.user_follows from anon, authenticated;
grant select, delete on public.user_follows to authenticated;
grant insert (follower, followee) on public.user_follows to authenticated;

-- Blocking someone also ends any follow between you.
create or replace function public.block_ends_follows() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from user_follows where (follower = new.blocker and followee = new.blocked) or (follower = new.blocked and followee = new.blocker);
  return new;
end $$;
drop trigger if exists blocks_end_follows on public.blocks;
create trigger blocks_end_follows after insert on public.blocks for each row execute function public.block_ends_follows();

-- Follower / following counts for profile pages (works signed out too).
create or replace function public.follow_counts(p_id uuid) returns table (followers integer, following integer)
language sql stable security definer set search_path = public as $$
  select (select count(*) from user_follows where followee = p_id)::int, (select count(*) from user_follows where follower = p_id)::int
$$;
revoke execute on function public.follow_counts(uuid) from public;
grant execute on function public.follow_counts(uuid) to anon, authenticated;

-- People you've done deals with (either side), most recent first — for quick re-follows.
create or replace function public.deal_partners(p_limit integer default 40)
returns table (id uuid, deals integer, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  select x.other, count(*)::int, max(x.at) from (
    select case when o.buyer_id = auth.uid() then o.seller_id else o.buyer_id end as other, coalesce(o.released_at, o.created_at) as at
    from orders o where auth.uid() in (o.buyer_id, o.seller_id) and o.status in ('released','handed_off','awaiting_handoff','shipped','delivered','paid')
  ) x where x.other is not null group by x.other order by max(x.at) desc limit least(greatest(p_limit, 1), 100)
$$;
revoke execute on function public.deal_partners(integer) from public, anon;
grant execute on function public.deal_partners(integer) to authenticated;
