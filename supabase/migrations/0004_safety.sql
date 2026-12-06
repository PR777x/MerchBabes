-- MerchBabes · reports and account bans
-- A banned account can't post, offer, claim, message, report, or be part of a new order.
-- The flag is invisible to clients (profiles uses explicit column grants) and only the service role sets it.

alter table public.profiles add column banned boolean not null default false;

create or replace function public.is_banned(uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select banned from public.profiles where id = uid), false)
$$;

create or replace function public.block_banned() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_banned(auth.uid()) then
    raise exception 'Your account is suspended. Contact the board admin.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.block_banned_orders() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_banned(new.buyer_id) or public.is_banned(new.seller_id) then
    raise exception 'One of these accounts is suspended.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger wants_ban    before insert on public.wants    for each row execute function public.block_banned();
create trigger offers_ban   before insert on public.offers   for each row execute function public.block_banned();
create trigger drops_ban    before insert on public.drops    for each row execute function public.block_banned();
create trigger claims_ban   before insert on public.claims   for each row execute function public.block_banned();
create trigger messages_ban before insert on public.messages for each row execute function public.block_banned();
create trigger orders_ban   before insert on public.orders   for each row execute function public.block_banned_orders();

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  target_kind text not null check (target_kind in ('want','drop','user')),
  target_id   uuid not null,
  reason      text not null check (char_length(reason) between 10 and 600),
  status      text not null default 'open' check (status in ('open','actioned','dismissed')),
  resolved_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index one_open_report on public.reports (reporter_id, target_kind, target_id) where status = 'open';
alter table public.reports enable row level security;
create policy "file reports" on public.reports for insert with check (reporter_id = auth.uid() and status = 'open');
create policy "see own reports" on public.reports for select using (reporter_id = auth.uid() or public.is_admin());
revoke update, delete on public.reports from anon, authenticated;
create trigger reports_ban before insert on public.reports for each row execute function public.block_banned();

-- Admin action: suspend an account and take down everything it has live. Service role only.
create or replace function public.ban_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set banned = true where id = p_user;
  update wants  set status = 'removed'   where owner_id = p_user and status = 'open';
  update drops  set status = 'removed'   where hero_id  = p_user and status in ('available','closed');
  update offers set status = 'withdrawn' where hero_id  = p_user and status = 'pending';
  update claims set status = 'withdrawn' where fan_id   = p_user and status = 'pending';
end $$;
revoke execute on function public.ban_user(uuid) from public, anon, authenticated;
grant execute on function public.ban_user(uuid) to service_role;
