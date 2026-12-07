-- MerchBabes · "arrange directly" beta mode + in-app notifications
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run once.

-- ===== Beta mode switch =====
-- 0 = arrange directly (no Stripe): offers and claims work without payouts; fans pay heroes outside the app.
-- 1 = held payments through Stripe (needs the Stripe keys). Flip later with:
--     update app_settings set value = 1 where key = 'payments_enabled';
insert into public.app_settings (key, value) values ('payments_enabled', 0) on conflict (key) do nothing;

-- ===== Orders can be "direct" (beta) or "escrow" (Stripe) =====
alter table public.orders add column if not exists mode text not null default 'escrow' check (mode in ('escrow','direct'));
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in (
  'awaiting_payment','paid','label_created','shipped','delivered','releasing','released',
  'disputed','refunding','refunded','cancelled','awaiting_handoff','handed_off'));

-- Accepting an offer or claim: payouts are only required when payments are on.
create or replace function public.accept_offer(p_offer uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare o offers; w wants; hero profiles; oid uuid; pay boolean := coalesce(setting('payments_enabled'), 1) = 1;
begin
  select * into o from offers where id = p_offer;
  if not found then raise exception 'Offer not found' using errcode = 'P0002'; end if;
  select * into w from wants where id = o.want_id for update;
  if w.owner_id is distinct from auth.uid() then raise exception 'Only the fan who posted this want can accept offers' using errcode = '42501'; end if;
  if w.status <> 'open' then raise exception 'This want is no longer open' using errcode = 'P0001'; end if;
  if o.status <> 'pending' then raise exception 'That offer was withdrawn' using errcode = 'P0001'; end if;
  select * into hero from profiles where id = o.hero_id;
  if pay and not hero.payouts_ready then raise exception 'This hero has not finished setting up payouts yet' using errcode = 'P0001'; end if;

  update offers set status = 'accepted' where id = o.id;
  update wants set status = 'claimed' where id = w.id;
  insert into orders (kind, mode, status, want_id, offer_id, buyer_id, seller_id, title, size, item_cents, shipping_cents, fee_cents, pay_by)
  values ('want', case when pay then 'escrow' else 'direct' end, case when pay then 'awaiting_payment' else 'awaiting_handoff' end,
          w.id, o.id, w.owner_id, o.hero_id, w.artist || ' — ' || w.item, w.size, o.price_cents,
          case when pay then setting('shipping_cents') else 0 end, case when pay then compute_fee(o.price_cents) else 0 end,
          now() + make_interval(hours => setting('pay_window_hours')))
  returning id into oid;
  insert into order_events (order_id, actor_id, type) values (oid, auth.uid(), 'created');
  return oid;
end $$;

create or replace function public.accept_claim(p_claim uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c claims; d drops; hero profiles; used integer; oid uuid; pay boolean := coalesce(setting('payments_enabled'), 1) = 1;
begin
  select * into c from claims where id = p_claim;
  if not found then raise exception 'Claim not found' using errcode = 'P0002'; end if;
  select * into d from drops where id = c.drop_id for update;
  if d.hero_id is distinct from auth.uid() then raise exception 'Only the hero who posted this drop can accept claims' using errcode = '42501'; end if;
  if d.status <> 'available' then raise exception 'This drop is closed' using errcode = 'P0001'; end if;
  if c.status <> 'pending' then raise exception 'That claim was withdrawn' using errcode = 'P0001'; end if;
  select * into hero from profiles where id = d.hero_id;
  if pay and not hero.payouts_ready then raise exception 'Set up payouts before accepting claims' using errcode = 'P0001'; end if;
  select count(*) into used from orders where drop_id = d.id and status not in ('cancelled','refunded');
  if used >= d.qty then raise exception 'None left. Every unit is already reserved' using errcode = 'P0001'; end if;

  update claims set status = 'accepted' where id = c.id;
  insert into orders (kind, mode, status, drop_id, claim_id, buyer_id, seller_id, title, size, item_cents, shipping_cents, fee_cents, pay_by)
  values ('drop', case when pay then 'escrow' else 'direct' end, case when pay then 'awaiting_payment' else 'awaiting_handoff' end,
          d.id, c.id, c.fan_id, d.hero_id, d.artist || ' — ' || d.item, c.size, c.price_cents,
          case when pay then setting('shipping_cents') else 0 end, case when pay then compute_fee(c.price_cents) else 0 end,
          now() + make_interval(hours => setting('pay_window_hours')))
  returning id into oid;
  insert into order_events (order_id, actor_id, type) values (oid, auth.uid(), 'created');
  return oid;
end $$;

-- Closing: direct deals can also be cancelled before they complete.
create or replace function public.close_order(p_order uuid, p_status text, p_detail jsonb default '{}') returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  if p_status not in ('cancelled','refunded') then raise exception 'bad status'; end if;
  select * into o from orders where id = p_order for update;
  if o.status = p_status then return; end if;
  if p_status = 'cancelled' and not (o.status = 'awaiting_payment' or (o.mode = 'direct' and o.status in ('awaiting_handoff','handed_off','disputed'))) then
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
revoke execute on function public.close_order(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.close_order(uuid, text, jsonb) to service_role;

-- Hero: "I handed it over / shipped it" (optional tracking text).
create or replace function public.direct_handed_off(p_order uuid, p_tracking text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order for update;
  if not found or o.mode <> 'direct' then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.seller_id is distinct from auth.uid() then raise exception 'Only the hero can mark this handed off' using errcode = '42501'; end if;
  if o.status <> 'awaiting_handoff' then raise exception 'This deal already moved on' using errcode = 'P0001'; end if;
  update orders set status = 'handed_off', shipped_at = now(), tracking_number = nullif(left(trim(coalesce(p_tracking, '')), 60), '') where id = o.id;
  insert into order_events (order_id, actor_id, type) values (o.id, auth.uid(), 'handed_off');
end $$;

-- Fan: "It's in my hands." Completes the deal; reputation counts it.
create or replace function public.direct_confirm(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order for update;
  if not found or o.mode <> 'direct' then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.buyer_id is distinct from auth.uid() then raise exception 'Only the fan can confirm they received it' using errcode = '42501'; end if;
  if o.status not in ('awaiting_handoff','handed_off') then raise exception 'This deal can’t be confirmed from its current state' using errcode = 'P0001'; end if;
  update orders set status = 'released', delivered_at = coalesce(delivered_at, now()), released_at = now(), closed_at = now() where id = o.id;
  if o.kind = 'want' then update wants set status = 'fulfilled' where id = o.want_id; end if;
  insert into order_events (order_id, actor_id, type) values (o.id, auth.uid(), 'released');
end $$;

-- Either side can call it off before the handoff.
create or replace function public.direct_cancel(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order;
  if not found or o.mode <> 'direct' then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if auth.uid() is distinct from o.buyer_id and auth.uid() is distinct from o.seller_id then raise exception 'Only the people on this deal can cancel it' using errcode = '42501'; end if;
  if o.status <> 'awaiting_handoff' then raise exception 'Once it’s handed off, report a problem instead of cancelling' using errcode = 'P0001'; end if;
  perform public.close_order(o.id, 'cancelled', jsonb_build_object('by', auth.uid()));
end $$;

-- Admin decision on a disputed direct deal. Service role only.
create or replace function public.direct_resolve(p_order uuid, p_outcome text) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order for update;
  if not found or o.mode <> 'direct' then raise exception 'Order not found'; end if;
  if p_outcome = 'complete' then
    update orders set status = 'released', released_at = now(), closed_at = now() where id = o.id;
    if o.kind = 'want' then update wants set status = 'fulfilled' where id = o.want_id; end if;
    insert into order_events (order_id, type, detail) values (o.id, 'released', '{"by":"admin"}');
  elsif p_outcome = 'cancel' then
    perform public.close_order(o.id, 'cancelled', '{"by":"admin"}');
  else raise exception 'bad outcome'; end if;
end $$;

revoke execute on function public.direct_handed_off(uuid, text) from public, anon;
revoke execute on function public.direct_confirm(uuid) from public, anon;
revoke execute on function public.direct_cancel(uuid) from public, anon;
grant execute on function public.direct_handed_off(uuid, text) to authenticated;
grant execute on function public.direct_confirm(uuid) to authenticated;
grant execute on function public.direct_cancel(uuid) to authenticated;
revoke execute on function public.direct_resolve(uuid, text) from public, anon, authenticated;
grant execute on function public.direct_resolve(uuid, text) to service_role;

-- ===== In-app notifications =====
create table if not exists public.notifications (
  id         bigserial primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  title      text not null check (char_length(title) <= 160),
  body       text not null default '' check (char_length(body) <= 400),
  link       text not null default '/' check (link ~ '^/'),
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_recent on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "own notifications" on public.notifications;
drop policy if exists "mark own read" on public.notifications;
create policy "own notifications" on public.notifications for select using (user_id = auth.uid());
create policy "mark own read" on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Only the server creates notifications; people can only mark theirs read.
revoke insert, update, delete on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;
