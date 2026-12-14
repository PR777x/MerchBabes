-- MerchBabes · suspended accounts are read-only
-- A suspended person can't edit, reopen, delete or create anything. The one thing they can still do is finish a deal
-- already under way: a hero marks it handed over (or enters the fan's code), a fan confirms they got it.
-- Admin tools and server jobs (service role, no signed-in user) are never blocked.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.

-- True when the signed-in person making this change is suspended. Service-role calls have no auth.uid() → false.
create or replace function public.acting_banned() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and coalesce((select banned from profiles where id = auth.uid()), false)
$$;

-- Generic guard: no edits or deletes while suspended.
create or replace function public.block_banned_changes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.acting_banned() then
    raise exception 'Your account is suspended, so you can’t make changes. You can still finish a deal that’s under way.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

do $$
declare t text;
begin
  foreach t in array array['drops','shows','offers','claims','show_going','show_photos','merch_prices','stock_reports',
                           'follows','user_follows','saved_searches','hero_requests','reviews','ship_from','photo_checks'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists %I on public.%I', t || '_ban_changes', t);
      execute format('create trigger %I before update or delete on public.%I for each row execute function public.block_banned_changes()', t || '_ban_changes', t);
    end if;
  end loop;
end $$;

-- Photo checks: a suspended hero can't send new ones either.
drop trigger if exists photo_checks_ban on public.photo_checks;
create trigger photo_checks_ban before insert on public.photo_checks for each row execute function public.block_banned();

-- Wants: the only change allowed is the deal completing (open/claimed → fulfilled, nothing else touched).
create or replace function public.block_banned_wants() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.acting_banned() then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'UPDATE' and new.status = 'fulfilled' and old.status in ('open','claimed')
     and (to_jsonb(new) - 'status' - 'updated_at') = (to_jsonb(old) - 'status' - 'updated_at') then
    return new;
  end if;
  raise exception 'Your account is suspended, so you can’t change or reopen wants. You can still finish a deal that’s under way.' using errcode = '42501';
end $$;
drop trigger if exists wants_ban_changes on public.wants;
create trigger wants_ban_changes before update or delete on public.wants for each row execute function public.block_banned_wants();

-- Deals: a suspended person can only move a deal toward done (handed over, received, released). No cancelling,
-- disputing or other edits; the other person or the admin handles those.
create or replace function public.block_banned_orders_changes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.acting_banned() then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'UPDATE' and new.status in ('handed_off','released','releasing','delivered') and new.status is distinct from old.status then
    return new;
  end if;
  raise exception 'Your account is suspended. You can only finish this deal: mark it handed over, enter the code, or confirm you got it.' using errcode = '42501';
end $$;
drop trigger if exists orders_ban_changes on public.orders;
create trigger orders_ban_changes before update or delete on public.orders for each row execute function public.block_banned_orders_changes();

-- Profiles: a suspended person can't change their handle, name, photos, bio or switches.
-- (Columns the server keeps in step, like the morning-email flag, still update; so does an admin.)
create or replace function public.block_banned_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.acting_banned() then return new; end if;
  if (to_jsonb(new) - 'email_digest' - 'updated_at') = (to_jsonb(old) - 'email_digest' - 'updated_at') then return new; end if;
  raise exception 'Your account is suspended, so you can’t edit your profile.' using errcode = '42501';
end $$;
drop trigger if exists profiles_ban_changes on public.profiles;
create trigger profiles_ban_changes before update on public.profiles for each row execute function public.block_banned_profile();

-- Photo uploads (avatars, banners, listing and booth photos) are off while suspended.
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "suspended accounts cannot upload" on storage.objects';
    execute 'create policy "suspended accounts cannot upload" on storage.objects as restrictive for insert to authenticated with check (not public.acting_banned())';
  end if;
end $$;

insert into public.migration_log (name) values ('0019_suspended_read_only') on conflict (name) do nothing;
