-- MerchBabes · migration log: which SQL files have been run in this database (Admin → Changes)
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run more than once.
-- From now on, every migration file ends with a line that adds itself here (see ONBOARDING.md).

create table if not exists public.migration_log (
  name       text primary key check (name ~ '^[0-9]{4}_[a-z0-9_]+$'),
  applied_at timestamptz not null default now(),
  detected   boolean not null default false   -- true: found already in place when this log started, not logged at run time
);
alter table public.migration_log enable row level security;
revoke all on public.migration_log from anon, authenticated;

-- Back-fill 0001–0016 by looking for something each one created.
do $$
declare
  fn text := coalesce((select prosrc from pg_proc where proname = 'daily_jobs' and pronamespace = 'public'::regnamespace limit 1), '');
  has_col boolean;
  has_bucket boolean := false;
  checks jsonb := '{}'::jsonb;
begin
  checks := checks || jsonb_build_object('0001_core', to_regclass('public.profiles') is not null);
  checks := checks || jsonb_build_object('0002_orders', to_regclass('public.orders') is not null);
  if to_regclass('storage.buckets') is not null then
    execute 'select exists (select 1 from storage.buckets where id = ''photos'')' into has_bucket;
  end if;
  checks := checks || jsonb_build_object('0003_storage', has_bucket);
  select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'banned') into has_col;
  checks := checks || jsonb_build_object('0004_safety', has_col);
  checks := checks || jsonb_build_object('0005_beta_and_notifications', to_regclass('public.notifications') is not null);
  checks := checks || jsonb_build_object('0006_shows_profiles_follows', to_regclass('public.shows') is not null);
  checks := checks || jsonb_build_object('0007_catalog_bands_reviews', to_regclass('public.artists') is not null);
  checks := checks || jsonb_build_object('0008_fix_daily_jobs', fn like '%a.key is not null%' or fn like '%one pass%');
  checks := checks || jsonb_build_object('0009_faster_daily_jobs', fn like '%one pass%');
  checks := checks || jsonb_build_object('0010_pitlog_link', to_regclass('public.pitlog_links') is not null);
  checks := checks || jsonb_build_object('0011_past_shows', to_regclass('public.attended') is not null);
  checks := checks || jsonb_build_object('0012_showday_push_digest_traffic', to_regclass('public.merch_prices') is not null);
  checks := checks || jsonb_build_object('0013_trust_handoff_search', to_regclass('public.handoff_codes') is not null);
  checks := checks || jsonb_build_object('0014_follow_people', to_regclass('public.user_follows') is not null);
  checks := checks || jsonb_build_object('0015_admin_tools', to_regclass('public.user_screens') is not null);
  checks := checks || jsonb_build_object('0016_notification_prefs', to_regclass('public.notify_prefs') is not null);
  insert into public.migration_log (name, applied_at, detected)
  select key, now(), true from jsonb_each_text(checks) where value = 'true'
  on conflict (name) do nothing;
end $$;

insert into public.migration_log (name) values ('0017_migration_log') on conflict (name) do nothing;
