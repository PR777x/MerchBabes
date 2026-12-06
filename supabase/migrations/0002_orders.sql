-- MerchBabes · Phase 5a orders, payments, shipping
-- Funds model (Stripe Connect, separate charges and transfers):
--   the fan pays the platform -> the order holds the money -> on confirmed delivery
--   the platform transfers item_cents to the hero's connected account.

create table public.orders (
  id                uuid primary key default gen_random_uuid(),
  kind              text not null check (kind in ('want','drop')),
  want_id           uuid references public.wants(id),
  offer_id          uuid references public.offers(id),
  drop_id           uuid references public.drops(id),
  claim_id          uuid references public.claims(id),
  buyer_id          uuid not null references public.profiles(id),
  seller_id         uuid not null references public.profiles(id),
  title             text not null,
  size              text not null default '',
  item_cents        integer not null check (item_cents > 0),
  shipping_cents    integer not null check (shipping_cents >= 0),
  fee_cents         integer not null check (fee_cents >= 0),
  total_cents       integer generated always as (item_cents + shipping_cents + fee_cents) stored,
  status            text not null default 'awaiting_payment' check (status in (
                      'awaiting_payment','paid','label_created','shipped','delivered',
                      'releasing','released','disputed','refunding','refunded','cancelled')),
  ship_to_masked    text,                -- e.g. "742*** ****, Philadelphia, PA 191**"
  checkout_session_id text,
  payment_intent_id text unique,
  charge_id         text unique,
  transfer_id       text,
  refund_id         text,
  shippo_transaction_id text,
  label_url         text,
  label_cost_cents  integer,
  carrier           text,
  tracking_number   text,
  tracking_url      text,
  dispute_reason    text check (dispute_reason is null or char_length(dispute_reason) <= 600),
  pay_by            timestamptz not null default now() + interval '48 hours',
  paid_at           timestamptz,
  label_at          timestamptz,
  shipped_at        timestamptz,
  delivered_at      timestamptz,
  released_at       timestamptz,
  closed_at         timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check ((kind = 'want' and want_id is not null and offer_id is not null) or (kind = 'drop' and drop_id is not null and claim_id is not null)),
  check (buyer_id <> seller_id)
);
create index on public.orders (buyer_id, created_at desc);
create index on public.orders (seller_id, created_at desc);
create index on public.orders (status);
create unique index one_live_order_per_offer on public.orders (offer_id) where status not in ('cancelled','refunded');
create unique index one_order_per_claim on public.orders (claim_id) where status not in ('cancelled','refunded');
alter table public.orders enable row level security;
create policy "order parties read" on public.orders for select using (buyer_id = auth.uid() or seller_id = auth.uid() or public.is_admin());
-- No insert/update/delete policies: clients can never write orders directly.
revoke insert, update, delete on public.orders from anon, authenticated;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();

-- The fan's real address. No client can read this table; only server code using the service role.
create table public.order_addresses (
  order_id  uuid primary key references public.orders(id) on delete cascade,
  name      text not null, street1 text not null, street2 text not null default '',
  city      text not null, state text not null, zip text not null, country text not null default 'US',
  phone     text not null default '',
  created_at timestamptz not null default now()
);
alter table public.order_addresses enable row level security;
revoke all on public.order_addresses from anon, authenticated;

-- A hero's own ship-from address, which they can read and edit.
create table public.ship_from (
  owner_id  uuid primary key references public.profiles(id) on delete cascade,
  name      text not null check (char_length(name) <= 80),
  street1   text not null check (char_length(street1) <= 120),
  street2   text not null default '' check (char_length(street2) <= 120),
  city      text not null check (char_length(city) <= 60),
  state     text not null check (char_length(state) <= 30),
  zip       text not null check (zip ~ '^[0-9]{5}(-[0-9]{4})?$'),
  country   text not null default 'US' check (country = 'US'),
  phone     text not null default '' check (char_length(phone) <= 30)
);
alter table public.ship_from enable row level security;
create policy "own ship-from" on public.ship_from for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create table public.order_events (
  id        bigserial primary key,
  order_id  uuid not null references public.orders(id) on delete cascade,
  actor_id  uuid references public.profiles(id),
  type      text not null,
  detail    jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.order_events enable row level security;
create policy "order event parties read" on public.order_events for select using (
  exists (select 1 from public.orders o where o.id = order_events.order_id and (o.buyer_id = auth.uid() or o.seller_id = auth.uid())) or public.is_admin());
revoke insert, update, delete on public.order_events from anon, authenticated;

create table public.stripe_events (
  id         text primary key,
  type       text not null,
  created_at timestamptz not null default now()
);
alter table public.stripe_events enable row level security;
revoke all on public.stripe_events from anon, authenticated;

-- ---------- threads ----------
create table public.messages (
  id          bigserial primary key,
  thread_kind text not null check (thread_kind in ('want','drop','order')),
  thread_id   uuid not null,
  author_id   uuid not null references public.profiles(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 600),
  created_at  timestamptz not null default now()
);
create index on public.messages (thread_kind, thread_id, created_at);

create or replace function public.in_thread(k text, tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case k
    when 'want' then exists (select 1 from wants w where w.id = tid and w.owner_id = auth.uid())
                  or exists (select 1 from offers o where o.want_id = tid and o.hero_id = auth.uid() and o.status in ('pending','accepted'))
    when 'drop' then exists (select 1 from drops d where d.id = tid and d.hero_id = auth.uid())
                  or exists (select 1 from claims c where c.drop_id = tid and c.fan_id = auth.uid() and c.status in ('pending','accepted'))
    when 'order' then exists (select 1 from orders o where o.id = tid and auth.uid() in (o.buyer_id, o.seller_id))
    else false end
$$;
alter table public.messages enable row level security;
create policy "thread members read" on public.messages for select using (public.in_thread(thread_kind, thread_id) or public.is_admin());
create policy "thread members post" on public.messages for insert with check (author_id = auth.uid() and public.in_thread(thread_kind, thread_id));

-- ---------- reputation ----------
create or replace view public.reputation with (security_invoker = false) as
  select p.id,
         p.legacy_hero_points + 3 * (select count(*) from public.orders o where o.seller_id = p.id and o.status = 'released') as hero_points,
         p.legacy_fan_points  + 2 * (select count(*) from public.orders o where o.buyer_id  = p.id and o.status = 'released') as fan_points
  from public.profiles p;
grant select on public.reputation to anon, authenticated;

-- ---------- atomic transitions ----------
create or replace function public.compute_fee(item integer) returns integer
language sql stable security definer set search_path = public as $$
  select greatest(public.setting('fee_cents'), (item::bigint * public.setting('fee_bps') / 10000)::integer)
$$;

-- Fan accepts a hero's offer on their want -> creates an order awaiting payment.
create or replace function public.accept_offer(p_offer uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare o offers; w wants; hero profiles; oid uuid;
begin
  select * into o from offers where id = p_offer;
  if not found then raise exception 'Offer not found' using errcode = 'P0002'; end if;
  select * into w from wants where id = o.want_id for update;   -- lock the want
  if w.owner_id is distinct from auth.uid() then raise exception 'Only the fan who posted this want can accept offers' using errcode = '42501'; end if;
  if w.status <> 'open' then raise exception 'This want is no longer open' using errcode = 'P0001'; end if;
  if o.status <> 'pending' then raise exception 'That offer was withdrawn' using errcode = 'P0001'; end if;
  select * into hero from profiles where id = o.hero_id;
  if not hero.payouts_ready then raise exception 'This hero has not finished setting up payouts yet' using errcode = 'P0001'; end if;

  update offers set status = 'accepted' where id = o.id;
  update wants set status = 'claimed' where id = w.id;
  insert into orders (kind, want_id, offer_id, buyer_id, seller_id, title, size, item_cents, shipping_cents, fee_cents, pay_by)
  values ('want', w.id, o.id, w.owner_id, o.hero_id, w.artist || ' — ' || w.item, w.size, o.price_cents,
          setting('shipping_cents'), compute_fee(o.price_cents), now() + make_interval(hours => setting('pay_window_hours')))
  returning id into oid;
  insert into order_events (order_id, actor_id, type) values (oid, auth.uid(), 'created');
  return oid;
end $$;

-- Hero accepts a fan's claim on their drop -> creates an order awaiting payment.
create or replace function public.accept_claim(p_claim uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c claims; d drops; hero profiles; used integer; oid uuid;
begin
  select * into c from claims where id = p_claim;
  if not found then raise exception 'Claim not found' using errcode = 'P0002'; end if;
  select * into d from drops where id = c.drop_id for update;   -- lock the drop so quantity can't oversell
  if d.hero_id is distinct from auth.uid() then raise exception 'Only the hero who posted this drop can accept claims' using errcode = '42501'; end if;
  if d.status <> 'available' then raise exception 'This drop is closed' using errcode = 'P0001'; end if;
  if c.status <> 'pending' then raise exception 'That claim was withdrawn' using errcode = 'P0001'; end if;
  select * into hero from profiles where id = d.hero_id;
  if not hero.payouts_ready then raise exception 'Set up payouts before accepting claims' using errcode = 'P0001'; end if;
  select count(*) into used from orders where drop_id = d.id and status not in ('cancelled','refunded');
  if used >= d.qty then raise exception 'None left. Every unit is already reserved' using errcode = 'P0001'; end if;

  update claims set status = 'accepted' where id = c.id;
  insert into orders (kind, drop_id, claim_id, buyer_id, seller_id, title, size, item_cents, shipping_cents, fee_cents, pay_by)
  values ('drop', d.id, c.id, c.fan_id, d.hero_id, d.artist || ' — ' || d.item, c.size, c.price_cents,
          setting('shipping_cents'), compute_fee(c.price_cents), now() + make_interval(hours => setting('pay_window_hours')))
  returning id into oid;
  insert into order_events (order_id, actor_id, type) values (oid, auth.uid(), 'created');
  return oid;
end $$;

-- Close an order without paying the hero (unpaid, refunded, cancelled) and put the listing back.
-- Service role only.
create or replace function public.close_order(p_order uuid, p_status text, p_detail jsonb default '{}') returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  if p_status not in ('cancelled','refunded') then raise exception 'bad status'; end if;
  select * into o from orders where id = p_order for update;
  if o.status = p_status then return; end if;   -- already done; safe to retry
  -- Only close from the state the caller claimed, so a payment that lands mid-cancel is never lost.
  if p_status = 'cancelled' and o.status <> 'awaiting_payment' then
    raise exception 'Order is no longer awaiting payment' using errcode = 'P0001'; end if;
  if p_status = 'refunded' and o.status <> 'refunding' then
    raise exception 'Order is not being refunded' using errcode = 'P0001'; end if;
  update orders set status = p_status, closed_at = now() where id = o.id;
  if o.kind = 'want' then
    update offers set status = 'declined' where id = o.offer_id;
    update wants set status = 'open' where id = o.want_id and status = 'claimed';
  else
    update claims set status = 'declined' where id = o.claim_id;
  end if;
  insert into order_events (order_id, type, detail) values (o.id, p_status, p_detail);
end $$;

-- Mark an order paid out. Service role only.
create or replace function public.mark_released(p_order uuid, p_transfer text, p_actor uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order for update;
  if o.status <> 'releasing' then raise exception 'Order is not releasing'; end if;
  update orders set status = 'released', transfer_id = p_transfer, released_at = now(), closed_at = now() where id = o.id;
  if o.kind = 'want' then update wants set status = 'fulfilled' where id = o.want_id; end if;
  insert into order_events (order_id, actor_id, type, detail) values (o.id, p_actor, 'released', jsonb_build_object('transfer', p_transfer));
end $$;

revoke execute on function public.close_order(uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.mark_released(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.close_order(uuid, text, jsonb) to service_role;
grant execute on function public.mark_released(uuid, text, uuid) to service_role;
revoke execute on function public.accept_offer(uuid) from public, anon;
revoke execute on function public.accept_claim(uuid) from public, anon;
grant execute on function public.accept_offer(uuid) to authenticated;
grant execute on function public.accept_claim(uuid) to authenticated;

-- Units still available on a drop. Public, because order rows themselves are private.
create or replace function public.drop_remaining(p_drop uuid) returns integer
language sql stable security definer set search_path = public as $$
  select greatest(0, d.qty - (select count(*) from orders o where o.drop_id = d.id and o.status not in ('cancelled','refunded'))::integer)
  from drops d where d.id = p_drop
$$;
grant execute on function public.drop_remaining(uuid) to anon, authenticated;

-- Lets the profile page say "finish setup" without exposing the account id.
create or replace function public.has_stripe_account() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select stripe_account_id is not null from profiles where id = auth.uid()), false)
$$;
revoke execute on function public.has_stripe_account() from public, anon;
grant execute on function public.has_stripe_account() to authenticated;
