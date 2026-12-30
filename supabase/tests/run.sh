#!/usr/bin/env bash
# Runs the access-rule and order-flow checks against a THROWAWAY local Postgres 16+.
# Never point this at your Supabase project: it drops and recreates the database "t".
#   PGHOST=/tmp PGUSER=postgres bash supabase/tests/run.sh
cd "$(dirname "$0")"
S=..
P0="psql -X -q -v ON_ERROR_STOP=1"
$P0 -c "drop database if exists t" -c "create database t" 2>/dev/null && $P0 -d t -f supabase_stub.sql && $P0 -d t -f $S/migrations/0001_core.sql && $P0 -d t -f $S/migrations/0002_orders.sql && $P0 -d t -f $S/migrations/0004_safety.sql && $P0 -d t -f $S/migrations/0005_beta_and_notifications.sql && $P0 -d t -f $S/migrations/0006_shows_profiles_follows.sql && $P0 -d t -f $S/migrations/0007_catalog_bands_reviews.sql && $P0 -d t -f $S/migrations/0008_fix_daily_jobs.sql && $P0 -d t -f $S/migrations/0009_faster_daily_jobs.sql && $P0 -d t -f $S/migrations/0010_pitlog_link.sql && $P0 -d t -f $S/migrations/0011_past_shows.sql && $P0 -d t -f $S/migrations/0012_showday_push_digest_traffic.sql && $P0 -d t -f $S/migrations/0013_trust_handoff_search.sql && $P0 -d t -f $S/migrations/0013_trust_handoff_search.sql && $P0 -d t -f $S/migrations/0014_follow_people.sql && $P0 -d t -f $S/migrations/0014_follow_people.sql && $P0 -d t -f $S/migrations/0015_admin_tools.sql && $P0 -d t -f $S/migrations/0015_admin_tools.sql && $P0 -d t -f $S/migrations/0016_notification_prefs.sql && $P0 -d t -f $S/migrations/0016_notification_prefs.sql && $P0 -d t -f $S/migrations/0017_migration_log.sql && $P0 -d t -f $S/migrations/0017_migration_log.sql && $P0 -d t -f $S/migrations/0018_launch_privacy.sql && $P0 -d t -f $S/migrations/0018_launch_privacy.sql && $P0 -d t -f $S/migrations/0019_suspended_read_only.sql && $P0 -d t -f $S/migrations/0019_suspended_read_only.sql && $P0 -d t -f $S/migrations/0021_merge_duplicate_shows.sql && $P0 -d t -f $S/migrations/0021_merge_duplicate_shows.sql && echo MIGRATIONS-OK || exit 1
P="psql -X -q -t -A -d t"
A=aaaaaaaa-0000-0000-0000-000000000001; H=aaaaaaaa-0000-0000-0000-000000000002; X=aaaaaaaa-0000-0000-0000-000000000003
pick(){ local o; o=$(cat); if echo "$o" | grep -q '^ERROR'; then echo "$o" | grep '^ERROR' | head -1; else echo "$o" | tail -1; fi; }
as(){ local who=$1; shift; $P -c "set role authenticated; set request.jwt.claim.sub='$who';" -c "$*" 2>&1 | pick; }
svc(){ $P -c "set role service_role;" -c "$*" 2>&1 | pick; }
t(){ if echo "$3" | grep -qE "$2"; then echo "PASS  $1"; else echo "FAIL  $1 -> $3"; fi; }
PAYDEFAULT=$($P -c "select value from app_settings where key='payments_enabled'" | pick); $P -c "update app_settings set value=1 where key='payments_enabled'" >/dev/null
$P -c "insert into auth.users(id,email,raw_user_meta_data) values ('$A','a@x','{\"full_name\":\"Fan A\"}'),('$H','h@x','{}'),('$X','x@x','{}')"
t "signup creates profile" '^3$' "$($P -c 'select count(*) from profiles')"
W=$(as $A "insert into wants(owner_id,artist,item) values ('$A','Ghost','Tour tee') returning id"); t "fan posts want" '^[0-9a-f-]{36}$' "$W"
t "can't post as someone else" 'row-level' "$(as $A "insert into wants(owner_id,artist,item) values ('$H','x','y')")"
t "fan can't offer on own want" 'row-level' "$(as $A "insert into offers(want_id,hero_id,price_cents) values ('$W','$A',5000)")"
O=$(as $H "insert into offers(want_id,hero_id,price_cents) values ('$W','$H',5000) returning id"); t "hero offers" '^[0-9a-f-]{36}$' "$O"
t "stranger can't see offer" '^$' "$(as $X "select id from offers")"
t "fan sees offer" "$O" "$(as $A "select id from offers")"
t "accept blocked until payouts ready" 'payouts' "$(as $A "select accept_offer('$O')")"
$P -c "update profiles set payouts_ready=true, stripe_account_id='acct_h' where id='$H'"
t "stranger can't accept" 'Only the fan' "$(as $X "select accept_offer('$O')")"
ORD=$(as $A "select accept_offer('$O')"); t "fan accepts -> order" '^[0-9a-f-]{36}$' "$ORD"
t "want now claimed" 'claimed' "$(svc "select status from wants where id='$W'")"
t "fees applied" '^5000\|850\|250\|6100$' "$(svc "select item_cents||'|'||shipping_cents||'|'||fee_cents||'|'||total_cents from orders where id='$ORD'")"
t "double accept refused" 'no longer open' "$(as $A "select accept_offer('$O')")"
t "fan can't mark claimed want fulfilled" '^$' "$(as $A "update wants set status='fulfilled' where id='$W' returning id")"
t "fan can't write orders" 'permission denied' "$(as $A "update orders set status='released' where id='$ORD'")"
t "fan can't read real addresses" 'permission denied' "$(as $A "select * from order_addresses")"
t "stranger can't see order" '^$' "$(as $X "select id from orders")"
t "hero sees order" "$ORD" "$(as $H "select id from orders")"
t "stripe id hidden" 'permission denied' "$(as $A "select stripe_account_id from profiles")"
t "can't self-promote to admin" 'permission denied' "$(as $A "update profiles set is_admin=true where id='$A'")"
t "can't set own payouts flag" 'permission denied' "$(as $H "update profiles set payouts_ready=true where id='$H'")"
t "client can't close orders" 'permission denied' "$(as $A "select close_order('$ORD','refunded')")"
t "stranger can't post in want thread" 'row-level' "$(as $X "insert into messages(thread_kind,thread_id,author_id,body) values ('want','$W','$X','hi')")"
t "hero posts in want thread" '^$' "$(as $H "insert into messages(thread_kind,thread_id,author_id,body) values ('want','$W','$H','grabbing it')")"
t "stranger can't read thread" '^0$' "$(as $X "select count(*) from messages")"
svc "update orders set status='paid' where id='$ORD'" >/dev/null
t "cancel refused once paid" 'no longer awaiting' "$(svc "select close_order('$ORD','cancelled')")"
t "refund close requires refunding state" 'not being refunded' "$(svc "select close_order('$ORD','refunded')")"
svc "update orders set status='awaiting_payment' where id='$ORD'" >/dev/null
svc "select close_order('$ORD','cancelled')" >/dev/null
t "close is idempotent" '^$' "$(svc "select close_order('$ORD','cancelled')")" 
t "cancel reopens want + declines offer" 'open\|declined\|cancelled' "$(svc "select w.status||'|'||o.status||'|'||r.status from wants w, offers o, orders r where w.id='$W' and o.id='$O' and r.id='$ORD'")"
D=$(as $H "insert into drops(hero_id,availability,artist,item,price_cents,qty,accept_offers,sizes) values ('$H','in_hand','Gojira','Tee',4000,1,false,'{M,L}') returning id"); t "hero posts drop" '^[0-9a-f-]{36}$' "$D"
t "claim below price refused (offers off)" 'row-level' "$(as $A "insert into claims(drop_id,fan_id,size,price_cents) values ('$D','$A','M',3000)")"
t "claim with unlisted size refused" 'row-level' "$(as $A "insert into claims(drop_id,fan_id,size,price_cents) values ('$D','$A','XL',4000)")"
C1=$(as $A "insert into claims(drop_id,fan_id,size,price_cents) values ('$D','$A','M',4000) returning id")
C2=$(as $X "insert into claims(drop_id,fan_id,size,price_cents) values ('$D','$X','L',4000) returning id")
t "fan can't accept claim" 'Only the hero' "$(as $A "select accept_claim('$C1')")"
O2=$(as $H "select accept_claim('$C1')"); t "hero accepts claim" '^[0-9a-f-]{36}$' "$O2"
t "oversell blocked" 'None left' "$(as $H "select accept_claim('$C2')")"
svc "update orders set status='releasing' where id='$O2'" >/dev/null; svc "select mark_released('$O2','tr_1')" >/dev/null
t "release records transfer" 'released\|tr_1' "$(svc "select status||'|'||transfer_id from orders where id='$O2'")"
t "reputation +3 hero / +2 fan" '^3\|2$' "$(as $X "select (select hero_points from reputation where id='$H')||'|'||(select fan_points from reputation where id='$A')")"
t "client can't mark released" 'permission denied' "$(as $H "select mark_released('$O2','x')")"
t "ship-from is own-only" 'row-level' "$(as $H "insert into ship_from(owner_id,name,street1,city,state,zip) values ('$A','x','1 St','Phila','PA','19103')")"
t "clients can't change fees" 'permission denied' "$(as $A "update app_settings set value=0 where key='fee_cents'")"
t "fees readable" '^250$' "$(as $A "select value from app_settings where key='fee_cents'")"
t "signed-out can't see orders" '^0$' "$($P -c "set role anon;" -c "select count(*) from orders" 2>&1 | tail -1)"
t "signed-out can't post" 'row-level|permission' "$($P -c "set role anon;" -c "insert into wants(owner_id,artist,item) values ('$A','x','y')" 2>&1 | grep ERROR | head -1)"
t "can't delete others' wants" '^$' "$(as $X "delete from wants where id='$W' returning id")"
t "remaining count visible to strangers" '^0$' "$(as $X "select drop_remaining('$D')")"
t "has_stripe_account true for hero" '^t$' "$(as $H "select has_stripe_account()")"
t "has_stripe_account false for fan" '^f$' "$(as $A "select has_stripe_account()")"
t "report a listing" '^$' "$(as $X "insert into reports(reporter_id,target_kind,target_id,reason) values ('$X','drop','$D','Looks like a bootleg shirt')")"
t "duplicate open report refused" 'duplicate key' "$(as $X "insert into reports(reporter_id,target_kind,target_id,reason) values ('$X','drop','$D','Again, bootleg shirt')")"
t "reports private to reporter" '^0$' "$(as $A "select count(*) from reports")"
t "can't read banned flag" 'permission denied' "$(as $A "select banned from profiles")"
t "can't self-unban" 'permission denied' "$(as $A "update profiles set banned=false where id='$A'")"
t "client can't ban" 'permission denied' "$(as $A "select ban_user('$H')")"
svc "select ban_user('$X')" >/dev/null
t "banned can't post" 'suspended' "$(as $X "insert into wants(owner_id,artist,item) values ('$X','a','b')")"
t "banned can't message" 'suspended' "$(as $X "insert into messages(thread_kind,thread_id,author_id,body) values ('drop','$D','$X','yo')")"
t "ban withdrew pending claim" 'withdrawn' "$(svc "select status from claims where id='$C2'")"
W3=$(as $A "insert into wants(owner_id,artist,item) values ('$A','Mastodon','Tee') returning id")
O3=$(as $H "insert into offers(want_id,hero_id,price_cents) values ('$W3','$H',3000) returning id")
$P -c "update profiles set banned=true where id='$H'"
t "can't start order with banned hero" 'suspended' "$(as $A "select accept_offer('$O3')")"

# ---- 0005: beta direct mode ----
$P -c "update profiles set banned=false, payouts_ready=false where id in ('$H','$X')"
t "payments off by default" '^0$' "$PAYDEFAULT"
svc "update app_settings set value=0 where key='payments_enabled'" >/dev/null
W5=$(as $A "insert into wants(owner_id,artist,item) values ('$A','Deftones','Hoodie') returning id")
O5=$(as $X "insert into offers(want_id,hero_id,price_cents) values ('$W5','$X',4500) returning id")
D5=$(as $A "select accept_offer('$O5')"); t "accept works without payouts in beta" '^[0-9a-f-]{36}$' "$D5"
t "beta order is direct, no fees" 'direct\|awaiting_handoff\|4500\|0\|0' "$(svc "select mode||'|'||status||'|'||item_cents||'|'||shipping_cents||'|'||fee_cents from orders where id='$D5'")"
t "fan can't mark handed off" 'Only the hero' "$(as $A "select direct_handed_off('$D5')")"
t "stranger can't confirm" 'Only the fan' "$(as $H "select direct_confirm('$D5')")"
t "hero marks handed off" '^$' "$(as $X "select direct_handed_off('$D5','9400 1234')")"
t "can't cancel after handoff" 'report a problem' "$(as $A "select direct_cancel('$D5')")"
t "hero can't confirm own deal" 'Only the fan' "$(as $X "select direct_confirm('$D5')")"
t "fan confirms -> complete" '^$' "$(as $A "select direct_confirm('$D5')")"
t "want fulfilled, order released" 'fulfilled\|released' "$(svc "select w.status||'|'||o.status from wants w, orders o where w.id='$W5' and o.id='$D5'")"
t "beta deal earns reputation" '^3$' "$(as $A "select hero_points from reputation where id='$X'")"
W6=$(as $A "insert into wants(owner_id,artist,item) values ('$A','Tool','Poster') returning id")
O6=$(as $X "insert into offers(want_id,hero_id,price_cents) values ('$W6','$X',3000) returning id")
D6=$(as $A "select accept_offer('$O6')")
t "stranger can't cancel" 'Only the people' "$(as $H "select direct_cancel('$D6')")"
t "hero cancels before handoff" '^$' "$(as $X "select direct_cancel('$D6')")"
t "cancel reopens the want" 'open\|cancelled' "$(svc "select w.status||'|'||o.status from wants w, orders o where w.id='$W6' and o.id='$D6'")"
t "client can't admin-resolve" 'permission denied' "$(as $A "select direct_resolve('$D6','complete')")"
svc "update app_settings set value=1 where key='payments_enabled'" >/dev/null
W7=$(as $A "insert into wants(owner_id,artist,item) values ('$A','Mastodon','Hat') returning id")
O7=$(as $X "insert into offers(want_id,hero_id,price_cents) values ('$W7','$X',2500) returning id")
t "payments on: payouts required again" 'payouts' "$(as $A "select accept_offer('$O7')")"
svc "update app_settings set value=0 where key='payments_enabled'" >/dev/null
# ---- 0005: notifications ----
svc "insert into notifications(user_id,title,link) values ('$A','Hi A','/x'),('$H','Hi H','/y')" >/dev/null
t "see only own notifications" '^1$' "$(as $A "select count(*) from notifications")"
t "clients can't create notifications" 'permission denied' "$(as $A "insert into notifications(user_id,title) values ('$H','spam')")"
t "can mark own read" '^1$' "$(as $A "with u as (update notifications set read_at=now() where user_id='$A' returning 1) select count(*) from u")"
t "can't edit notification text" 'permission denied' "$(as $A "update notifications set title='x' where user_id='$A'")"
t "can't mark others read" '^0$' "$(as $A "with u as (update notifications set read_at=now() where user_id='$H' returning 1) select count(*) from u")"
t "links must be on-site" 'check constraint' "$(svc "insert into notifications(user_id,title,link) values ('$A','x','https://evil.example')")"
# ---- 0006: shows, going, booth photos, follows, profile fields ----
anon(){ $P -c "set role anon;" -c "$*" 2>&1 | pick; }
U="https://x.supabase.co/storage/v1/object/public/photos"
S1=$(as $A "insert into shows(created_by,kind,name,lineup,starts_on,venue,city) values ('$A','concert','Deftones Tour','{Deftones,Mastodon}','2030-05-01','Wells Fargo Center','Philadelphia, PA') returning id")
t "member adds a show" '^[0-9a-f-]{36}$' "$S1"
t "can't add a show as someone else" 'row-level security' "$(as $H "insert into shows(created_by,name,starts_on,venue,city) values ('$A','Fake','2030-01-01','V','Philly')")"
t "can't set going count directly" 'permission denied' "$(as $A "update shows set going_count=999 where id='$S1'")"
t "creator can't remove (only cancel)" 'row-level security' "$(as $A "update shows set status='removed' where id='$S1'")"
t "others can't edit a show" '^0$' "$(as $H "with u as (update shows set name='Hacked' where id='$S1' returning 1) select count(*) from u")"
t "poster must be the creator's upload" 'check constraint' "$(as $A "update shows set poster_url='$U/$H/p.jpg' where id='$S1'")"
t "creator sets own poster" '^1$' "$(as $A "with u as (update shows set poster_url='$U/$A/p.jpg' where id='$S1' returning 1) select count(*) from u")"
as $H "insert into show_going(show_id,user_id,can_grab) values ('$S1','$H',true)" >/dev/null
as $X "insert into show_going(show_id,user_id) values ('$S1','$X')" >/dev/null
t "going count follows marks" '^2$' "$(anon "select going_count from shows where id='$S1'")"
t "signed-out can't see who's going" 'permission denied' "$(anon "select count(*) from show_going")"
t "others' going is private" '^0$' "$(as $A "select count(*) from show_going where show_id='$S1'")"
t "you see your own going" '^1$' "$(as $H "select count(*) from show_going where show_id='$S1'")"
t "the count stays public" '^2$' "$(anon "select going_count from shows where id='$S1'")"
t "heroes who can grab are listed per show" "$H" "$(as $A "select string_agg(user_id::text, ',') from show_heroes('$S1')")"
t "people only going aren't listed" '^1$' "$(as $A "select count(*) from show_heroes('$S1')")"
t "signed-out can't list heroes" 'permission denied' "$(anon "select * from show_heroes('$S1')")"
t "can't mark someone else going" 'row-level security' "$(as $A "insert into show_going(show_id,user_id) values ('$S1','$H')")"
as $X "delete from show_going where show_id='$S1' and user_id='$X'" >/dev/null
t "unmarking lowers the count" '^1$' "$(anon "select going_count from shows where id='$S1'")"
t "can't unmark others" '^1$' "$(as $A "delete from show_going where user_id='$H'"; anon "select going_count from shows where id='$S1'")"
t "booth photo must be own upload" 'check constraint' "$(as $X "insert into show_photos(show_id,user_id,url) values ('$S1','$X','https://evil.example/x.jpg')")"
t "member adds booth photo" '^1$' "$(as $X "with i as (insert into show_photos(show_id,user_id,url) values ('$S1','$X','$U/$X/b.jpg') returning 1) select count(*) from i")"
t "can't delete others' booth photos" '^1$' "$(as $H "delete from show_photos where show_id='$S1'"; anon "select count(*) from show_photos where show_id='$S1'")"
W8=$(as $A "insert into wants(owner_id,artist,item,show_id) values ('$A','Deftones','Poster','$S1') returning id")
t "want tied to a show" "$S1" "$(anon "select show_id from wants where id='$W8'")"
t "creator cancels a show" '^1$' "$(as $A "with u as (update shows set status='cancelled' where id='$S1' returning 1) select count(*) from u")"
t "can't mark going on a cancelled show" 'row-level security' "$(as $X "insert into show_going(show_id,user_id) values ('$S1','$X')")"
svc "update shows set status='removed' where id='$S1'" >/dev/null
t "removed shows are hidden" '^0$' "$(anon "select count(*) from shows where id='$S1'")"
t "follow an artist" '^1$' "$(as $A "with i as (insert into follows(user_id,artist) values ('$A','Deftones') returning 1) select count(*) from i")"
t "no duplicate follows (any case)" 'duplicate key' "$(as $A "insert into follows(user_id,artist) values ('$A','DEFTONES')")"
t "can't follow as someone else" 'row-level security' "$(as $A "insert into follows(user_id,artist) values ('$H','Tool')")"
t "follows are public" '^1$' "$(anon "select count(*) from follows where user_id='$A'")"
t "profile about + accent save" '^1$' "$(as $A "with u as (update profiles set about='Pit regular', accent='violet', banner_style='toxic', instagram='pit.fan' where id='$A' returning 1) select count(*) from u")"
t "bad accent rejected" 'check constraint' "$(as $A "update profiles set accent='neon' where id='$A'")"
t "banner must be own upload" 'check constraint' "$(as $A "update profiles set banner_url='$U/$H/x.jpg' where id='$A'")"
t "own banner accepted" '^1$' "$(as $A "with u as (update profiles set banner_url='$U/$A/x.jpg' where id='$A' returning 1) select count(*) from u")"
t "about is public" 'Pit regular' "$(anon "select about from profiles where id='$A'")"
t "show reports allowed" '^1$' "$(as $H "with i as (insert into reports(reporter_id,target_kind,target_id,reason) values ('$H','show','$S1','Fake event listing') returning 1) select count(*) from i")"
svc "update profiles set banned=true where id='$X'" >/dev/null
t "suspended can't add shows" 'suspended' "$(as $X "insert into shows(created_by,name,starts_on,venue,city) values ('$X','Nope','2030-01-01','V','Philly')")"
svc "update profiles set banned=false where id='$X'" >/dev/null
# ---- 0007: imported tour dates, band profiles, reviews, daily jobs ----
t "import rejects a wrong code" 'not accepted' "$(anon "select import_catalog('nope','[]'::jsonb)")"
TOK=$($P -c "select rotate_import_token()" | pick)
t "signed-in users can't make import codes" 'permission denied' "$(as $A "select rotate_import_token()")"
TMR=$($P -c "select ((now() at time zone 'America/New_York')::date + 1)::text" | pick)
EV="[{\"id\":\"tm1\",\"kind\":\"concert\",\"name\":\"Ghost: Skeletour\",\"lineup\":[\"Ghost\",\"Spiritbox\"],\"date\":\"$TMR\",\"time\":\"19:30\",\"venue\":\"Wells Fargo Center\",\"city\":\"Philadelphia, PA\",\"url\":\"https://www.ticketmaster.com/e/1\",\"image\":\"https://s1.ticketm.net/dam/a/1.jpg\"},
{\"id\":\"tm2\",\"name\":\"Bad Poster\",\"lineup\":[\"Tool\"],\"date\":\"2031-01-02\",\"venue\":\"Arena\",\"city\":\"Boston, MA\",\"url\":\"javascript:alert(1)\",\"image\":\"https://evil.example/x.jpg\"},
{\"id\":\"tm3\",\"name\":\"No venue\",\"date\":\"2031-01-02\",\"city\":\"Boston, MA\"}]"
AR='[{"name":"Ghost","tm_id":"K8","image":"https://s1.ticketm.net/g.jpg","genre":"Metal","links":{"homepage":"https://ghost-official.com","instagram":"javascript:x","bogus":"https://x.y"}}]'
t "import adds new shows, skips bad rows" '"new": 2.*"skipped": 1' "$(anon "select import_catalog('$TOK','$EV'::jsonb,'$AR'::jsonb)")"
t "imported show has no owner, lineup key" '^ticketmaster\|true\|\|ghost\|spiritbox\|$' "$(anon "select source||'|'||(created_by is null)::text||'|'||lineup_key from shows where external_id='tm1'")"
t "Ticketmaster poster kept, bad links dropped" '^true\|true\|true$' "$(anon "select (poster_url like 'https://s1.ticketm.net/%')::text||'|'||(select poster_url is null and ticket_url is null from shows where external_id='tm2')::text||'|'||(select (links ? 'homepage') and not (links ? 'instagram') and not (links ? 'bogus') from artists where key='ghost')::text from shows where external_id='tm1'")"
t "re-import updates instead of duplicating" '"updated": 3|"updated": 2' "$(anon "select import_catalog('$TOK','$EV'::jsonb)")"
t "still one copy of each" '^1$' "$(anon "select count(*) from shows where external_id='tm1'")"
TM1=$(anon "select id from shows where external_id='tm1'")
t "nobody can edit an imported show" '^0$' "$(as $A "with u as (update shows set name='x' where id='$TM1' returning 1) select count(*) from u")"
CAN="[{\"id\":\"tm1\",\"name\":\"Ghost: Skeletour\",\"lineup\":[\"Ghost\"],\"date\":\"$TMR\",\"venue\":\"Wells Fargo Center\",\"city\":\"Philadelphia, PA\",\"cancelled\":true,\"note\":\"Cancelled\"}]"
anon "select import_catalog('$TOK','$CAN'::jsonb)" >/dev/null
t "Ticketmaster cancellation carries over" '^cancelled$' "$(anon "select status from shows where id='$TM1'")"
anon "select import_catalog('$TOK','$EV'::jsonb)" >/dev/null
t "and un-cancels when it's back" '^listed$' "$(anon "select status from shows where id='$TM1'")"
US=$(as $H "insert into shows(created_by,name,lineup,starts_on,venue,city) values ('$H','Mastodon live','{Mastodon}','2031-03-03','The Fillmore','Philadelphia, PA') returning id")
LNK='[{"id":"tm9","name":"Mastodon","lineup":["Mastodon"],"date":"2031-03-03","venue":"The Fillmore","city":"Philadelphia, PA","url":"https://www.ticketmaster.com/e/9"}]'
t "fan-listed show gets linked, not duplicated" '"linked": 1' "$(anon "select import_catalog('$TOK','$LNK'::jsonb)")"
t "linked show keeps its owner, gains tickets" "^$H\|https://www.ticketmaster.com/e/9$" "$(anon "select created_by||'|'||ticket_url from shows where id='$US'")"
svc "update shows set status='removed' where external_id='tm2'" >/dev/null
anon "select import_catalog('$TOK','$EV'::jsonb)" >/dev/null
t "admin-removed imports stay removed" '^removed$' "$(svc "select status from shows where external_id='tm2'")"
t "band profiles are public, slugged" '^ghost$' "$(anon "select slug from artists where key='ghost'")"
t "clients can't write band profiles" 'permission denied' "$(as $A "update artists set bio='x' where key='ghost'")"
t "clients can't set band bios via function" 'permission denied' "$(as $A "select set_artist_profile('Ghost','x',null,null,1)")"
t "server sets band bio" '^Swedish band$' "$(svc "select set_artist_profile('Ghost','Swedish band','https://en.wikipedia.org/wiki/Ghost_(Swedish_band)',null,10); select bio from artists where key='ghost'")"
as $H "insert into show_going(show_id,user_id,can_grab) values ('$TM1','$H',true)" >/dev/null
as $X "insert into follows(user_id,artist) values ('$X','ghost')" >/dev/null
YST=$($P -c "select ((now() at time zone 'America/New_York')::date - 1)::text" | pick)
W9=$(as $A "insert into wants(owner_id,artist,item,show_date) values ('$A','Ghost','Tee','$YST') returning id")
t "daily job sends reminder + nudge" '"nudges": 1.*"reminders": 1|"reminders": 1.*"nudges": 1' "$(anon "select daily_jobs('$TOK')")"
t "daily job doesn't repeat itself" '"nudges": 0.*"reminders": 0|"reminders": 0.*"nudges": 0' "$(anon "select daily_jobs('$TOK')")"
t "goer got the reminder" '^1$' "$(as $H "select count(*) from notifications where title like 'Tomorrow:%'")"
t "band counts refreshed" '^1\|1$' "$(anon "select upcoming_count||'|'||followers from artists where key='ghost'")"
t "daily job needs the code" 'not accepted' "$(anon "select daily_jobs('x')")"
t "can't review a deal you weren't in" 'row-level security' "$(as $H "insert into reviews(order_id,reviewer_id,subject_id,rating) values ('$D5','$H','$X','up')")"
t "can't review an unfinished deal" 'row-level security' "$(as $A "insert into reviews(order_id,reviewer_id,subject_id,rating) values ('$D6','$A','$X','up')")"
t "can't review yourself" 'row-level security' "$(as $A "insert into reviews(order_id,reviewer_id,subject_id,rating) values ('$D5','$A','$A','up')")"
t "fan reviews the hero after a completed deal" '^1$' "$(as $A "with i as (insert into reviews(order_id,reviewer_id,subject_id,rating,body) values ('$D5','$A','$X','up','Fast and friendly') returning 1) select count(*) from i")"
t "one review per deal" 'duplicate key' "$(as $A "insert into reviews(order_id,reviewer_id,subject_id,rating) values ('$D5','$A','$X','down')")"
t "hero reviews the fan" '^1$' "$(as $X "with i as (insert into reviews(order_id,reviewer_id,subject_id,rating) values ('$D5','$X','$A','up') returning 1) select count(*) from i")"
t "reviews are public" '^2$' "$(anon "select count(*) from reviews where order_id='$D5'")"
# ---- 0010: Pit Log link ----
svc "insert into pitlog_links(user_id,pitlog_uid,pitlog_handle) values ('$A','pl-a','pat')" >/dev/null
t "see your own Pit Log link" '^1$' "$(as $A "select count(*) from pitlog_links")"
t "can't see others' links" '^0$' "$(as $H "select count(*) from pitlog_links")"
t "can't link yourself from the browser" 'permission denied' "$(as $H "insert into pitlog_links(user_id,pitlog_uid) values ('$H','fake')")"
t "show mappings are server-only" 'permission denied' "$(as $A "select count(*) from pitlog_shows")"
t "signed-out can't see links" 'permission denied' "$(anon "select count(*) from pitlog_links")"
# ---- 0011: past shows ----
svc "insert into attended(user_id,pitlog_show_id,date,lineup,venue,city) values ('$A','p1','2019-05-01','{Tool}','Arena','Philadelphia, PA')" >/dev/null
t "show history is private by default" '^0$' "$(as $H "select count(*) from attended where user_id='$A'")"
t "you see your own history" '^1$' "$(as $A "select count(*) from attended where user_id='$A'")"
as $A "update profiles set history_public=true where id='$A'" >/dev/null
t "shared history is visible" '^1$' "$(as $H "select count(*) from attended where user_id='$A'")"
as $A "update profiles set history_public=false where id='$A'" >/dev/null
t "signed-out can't see show history" 'permission denied' "$(anon "select count(*) from attended")"
t "can't write show history from the browser" 'permission denied' "$(as $A "insert into attended(user_id,pitlog_show_id,date) values ('$A','x','2020-01-01')")"
# ---- 0012: price board, ask a hero, push, digest, traffic ----
S2=$(as $A "insert into shows(created_by,name,lineup,starts_on,venue,city) values ('$A','Price Night','{Ghost}','2031-06-01','Arena','Philadelphia, PA') returning id")
t "anyone signed in logs a price" '^1$' "$(as $H "with i as (insert into merch_prices(show_id,user_id,item,price_cents) values ('$S2','$H','Tour tee',4500) returning 1) select count(*) from i")"
t "prices are public" '^1$' "$(anon "select count(*) from merch_prices where show_id='$S2'")"
t "can't log a price as someone else" 'row-level security' "$(as $A "insert into merch_prices(show_id,user_id,item,price_cents) values ('$S2','$H','Hoodie',8000)")"
t "silly prices rejected" 'check constraint' "$(as $A "insert into merch_prices(show_id,user_id,item,price_cents) values ('$S2','$A','Tee',5)")"
t "can't delete others' prices" '^1$' "$(as $A "delete from merch_prices where show_id='$S2'"; anon "select count(*) from merch_prices where show_id='$S2'")"
t "can only ask heroes who said they can grab" 'row-level security' "$(as $A "insert into hero_requests(show_id,fan_id,hero_id,item) values ('$S2','$A','$H','Tee')")"
as $H "insert into show_going(show_id,user_id,can_grab) values ('$S2','$H',true)" >/dev/null
R1=$(as $A "insert into hero_requests(show_id,fan_id,hero_id,item,max_cents) values ('$S2','$A','$H','Tour tee',5000) returning id")
t "fan asks a hero going to the show" '^[0-9a-f-]{36}$' "$R1"
t "hero sees the request" '^1$' "$(as $H "select count(*) from hero_requests where id='$R1'")"
t "others don't" '^0$' "$(as $X "select count(*) from hero_requests where id='$R1'")"
t "can't ask yourself" 'check constraint|row-level' "$(as $H "insert into hero_requests(show_id,fan_id,hero_id,item) values ('$S2','$H','$H','Tee')")"
t "browser can't change request status" 'permission denied' "$(as $H "update hero_requests set status='accepted' where id='$R1'")"
t "push devices are server-only" 'permission denied' "$(as $A "select count(*) from push_subs")"
t "digest switch is yours to change" '^1$' "$(as $A "with u as (update profiles set email_digest=false where id='$A' returning 1) select count(*) from u")"
t "can't mark notices emailed" 'permission denied' "$(as $A "update notifications set emailed=true where user_id='$A'")"
svc "select record_hit('/shows','$(printf 'a%.0s' {1..64})',false); select record_hit('/shows','$(printf 'a%.0s' {1..64})',true); select record_hit('/','$(printf 'b%.0s' {1..64})',false)" >/dev/null
t "traffic counts views and visitors" '^2\|2\|1$' "$(svc "select (select views from traffic where path='/shows')||'|'||(select count(*) from traffic_visitors)||'|'||(select count(*) from traffic_visitors where signed_in)")"
t "traffic is admin-only" 'permission denied' "$(as $A "select count(*) from traffic")"
t "browser can't record hits directly" 'permission denied' "$(anon "select record_hit('/x','$(printf 'c%.0s' {1..64})',false)")"
# ---- 0013: hand-off codes, photo checks, trust, blocks, sold-out, saved searches, calendar ----
svc "update app_settings set value=0 where key='payments_enabled'" >/dev/null
W7=$(as $A "insert into wants(owner_id,artist,item) values ('$A','Ghost','Tee') returning id")
O7=$(as $X "insert into offers(want_id,hero_id,price_cents) values ('$W7','$X',4000) returning id")
D7=$(as $A "select accept_offer('$O7')")
t "hero can't read the hand-off code" 'Order not found' "$(as $X "select my_handoff_code('$D7')")"
t "code table is closed to the browser" 'permission denied' "$(as $A "select count(*) from handoff_codes")"
t "no code until the fan opens the deal" '^no_code$' "$(as $X "select handoff_with_code('$D7','0000')")"
C7=$(as $A "select my_handoff_code('$D7')"); t "fan gets a 4-digit code" '^[0-9]{4}$' "$C7"
t "same code every time" "^$C7\$" "$(as $A "select my_handoff_code('$D7')")"
t "fan can't enter the code" 'Only the hero' "$(as $A "select handoff_with_code('$D7','$C7')")"
WRONG=$(printf '%04d' $(( (10#$C7 + 1) % 10000 )))
t "wrong code is refused" '^wrong$' "$(as $X "select handoff_with_code('$D7','$WRONG')")"
t "photo check by the hero" '^1$' "$(as $X "with i as (insert into photo_checks(order_id,author_id,photo_url,note) values ('$D7','$X','https://x.test/p.jpg','L tag') returning 1) select count(*) from i")"
t "fan can't post a photo check" 'row-level security' "$(as $A "insert into photo_checks(order_id,author_id,photo_url) values ('$D7','$A','https://x.test/p.jpg')")"
t "outsiders can't see photo checks" '^0$' "$(as $H "select count(*) from photo_checks where order_id='$D7'")"
PC=$(svc "select id from photo_checks where order_id='$D7'")
t "hero can't approve own photo" 'Only the fan' "$(as $X "select answer_photo_check('$PC',true)")"
t "fan approves the photo" '^[0-9a-f-]{36}$' "$(as $A "select answer_photo_check('$PC',true,'perfect')")"
t "can't answer twice" 'already answered' "$(as $A "select answer_photo_check('$PC',false)")"
t "right code completes the deal" '^ok$' "$(as $X "select handoff_with_code('$D7','$C7')")"
t "deal released, want fulfilled" 'released\|fulfilled' "$(svc "select o.status||'|'||w.status from orders o, wants w where o.id='$D7' and w.id='$W7'")"
t "no code once the deal is done" '^$' "$(as $A "select my_handoff_code('$D7')")"
W8=$(as $A "insert into wants(owner_id,artist,item) values ('$A','Ghost','Pin') returning id")
O8=$(as $X "insert into offers(want_id,hero_id,price_cents) values ('$W8','$X',1500) returning id")
D8=$(as $A "select accept_offer('$O8')"); as $A "select my_handoff_code('$D8')" >/dev/null
for i in 1 2 3 4; do as $X "select handoff_with_code('$D8','zzzz')" >/dev/null; done
t "fifth wrong try locks the code" '^locked$' "$(as $X "select handoff_with_code('$D8','zzzz')")"
t "locked even with the right code" '^locked$' "$(as $X "select handoff_with_code('$D8','$(svc "select code from handoff_codes where order_id='$D8'")')")"
t "trust line counts deals and hero misses" "^2\|2\|1\|" "$(anon "select deals||'|'||hero_deals||'|'||hero_misses||'|' from trust_stats(array['$X']::uuid[])")"
t "the fan isn't charged a hero miss" '^0$' "$(anon "select hero_misses from trust_stats(array['$A']::uuid[])")"
t "block someone" '^1$' "$(as $A "with i as (insert into blocks(blocker,blocked) values ('$A','$H') returning 1) select count(*) from i")"
t "can't block on someone's behalf" 'row-level security' "$(as $H "insert into blocks(blocker,blocked) values ('$X','$A')")"
t "blocks are private" '^0$' "$(as $H "select count(*) from blocks")"
W9=$(as $A "insert into wants(owner_id,artist,item) values ('$A','Ghost','Hat') returning id")
t "blocked person can't offer" 'can’t contact' "$(as $H "insert into offers(want_id,hero_id,price_cents) values ('$W9','$H',2000)")"
t "blocked person can't message your thread" 'row-level security' "$(as $H "insert into messages(thread_kind,thread_id,author_id,body) values ('want','$W9','$H','hi')")"
t "others still can" '^[0-9a-f-]{36}$' "$(as $X "insert into offers(want_id,hero_id,price_cents) values ('$W9','$X',2000) returning id")"
as $A "delete from blocks where blocked='$H'" >/dev/null
t "unblock lets them offer again" '^[0-9a-f-]{36}$' "$(as $H "insert into offers(want_id,hero_id,price_cents) values ('$W9','$H',2100) returning id")"
t "anyone signed in reports sold out" '^1$' "$(as $H "with i as (insert into stock_reports(show_id,user_id,item,size) values ('$S2','$H','Tour tee','XL') returning 1) select count(*) from i")"
t "sold-out reports are public" '^1$' "$(anon "select count(*) from stock_reports where show_id='$S2'")"
t "can't report as someone else" 'row-level security' "$(as $A "insert into stock_reports(show_id,user_id,item) values ('$S2','$H','Tee')")"
t "save a search" '^1$' "$(as $A "with i as (insert into saved_searches(user_id,artist,size,max_cents) values ('$A','Ghost','L',6000) returning 1) select count(*) from i")"
t "saved searches are private" '^0$' "$(as $H "select count(*) from saved_searches")"
t "empty search refused" 'check constraint' "$(as $A "insert into saved_searches(user_id) values ('$A')")"
svc "insert into saved_searches(user_id,words) select '$A','x'||g from generate_series(1,19) g" >/dev/null
t "20 saved searches max" 'row-level security' "$(as $A "insert into saved_searches(user_id,words) values ('$A','one more')")"
t "calendar tokens are server-only" 'permission denied' "$(as $A "select count(*) from cal_tokens")"
# ---- 0014: follow people ----
t "follow someone" '^1$' "$(as $A "with i as (insert into user_follows(follower,followee) values ('$A','$X') returning 1) select count(*) from i")"
t "can't follow for someone else" 'row-level security' "$(as $H "insert into user_follows(follower,followee) values ('$X','$A')")"
t "can't follow yourself" 'check constraint' "$(as $A "insert into user_follows(follower,followee) values ('$A','$A')")"
t "follow counts work signed out" '^1\|0$' "$(anon "select followers||'|'||following from follow_counts('$X')")"
t "signed-out visitors can't list follows" 'permission denied' "$(anon "select count(*) from user_follows")"
as $H "insert into blocks(blocker,blocked) values ('$H','$A')" >/dev/null
t "can't follow someone who blocked you" 'row-level security' "$(as $A "insert into user_follows(follower,followee) values ('$A','$H')")"
as $X "insert into blocks(blocker,blocked) values ('$X','$A')" >/dev/null
t "blocking ends the follow" '^0$' "$(svc "select count(*) from user_follows where follower='$A' and followee='$X'")"
svc "delete from blocks where blocked='$A'" >/dev/null
t "deal partners lists who you dealt with" "$X" "$(as $A "select string_agg(id::text, ',') from deal_partners(10)")"
t "deal partners needs sign-in" 'permission denied' "$(anon "select * from deal_partners(10)")"
as $A "delete from user_follows" >/dev/null
# ---- 0015: admin activity, errors, banner, broadcasts ----
t "browsers can't read activity" 'permission denied' "$(as $A "select count(*) from user_screens")"
t "browsers can't record activity" 'permission denied' "$(as $A "select record_user_hit('$A','/')")"
svc "select record_user_hit('$A','/shows'); select record_user_hit('$A','/shows')" >/dev/null
t "activity counts views per page per day" '^2$' "$(svc "select views from user_screens where user_id='$A' and path='/shows'")"
t "error log is server-only" 'permission denied' "$(as $A "select count(*) from app_errors")"
t "banner is readable by anyone" '^0$' "$(anon "select count(*) from site_banner")"
t "browsers can't set the banner" 'permission denied' "$(as $A "insert into site_banner(text) values ('hi')")"
t "broadcast log is server-only" 'permission denied' "$(as $A "select count(*) from broadcasts")"
t "handled marks are server-only" 'permission denied' "$(as $A "select count(*) from admin_handled")"
# ---- 0016: notification preferences ----
t "save your notification choices" '^1$' "$(as $A "with i as (insert into notify_prefs(user_id,prefs) values ('$A','{\"bands\":{\"off\":true},\"deals\":{\"off\":true}}') returning 1) select count(*) from i")"
t "can't save someone else's" 'row-level security' "$(as $H "insert into notify_prefs(user_id,prefs) values ('$X','{}')")"
t "choices are private" '^0$' "$(as $H "select count(*) from notify_prefs")"
svc "insert into notifications(user_id,title,category) values ('$A','band news','bands'),('$A','deal news','deals'),('$A','show news','shows')" >/dev/null
t "Off category skips the bell" '^0$' "$(svc "select count(*) from notifications where user_id='$A' and title='band news'")"
t "deal notices can't be switched off" '^1$' "$(svc "select count(*) from notifications where user_id='$A' and title='deal news'")"
t "other categories still arrive" '^1$' "$(svc "select count(*) from notifications where user_id='$A' and title='show news'")"
# ---- 0017: migration log ----
# (0003 makes the Supabase storage bucket, which this local Postgres doesn't have.)
t "every earlier migration is detected" '^16$' "$(svc "select count(*) from migration_log where name not in ('0003_storage','0018_launch_privacy','0019_suspended_read_only','0021_merge_duplicate_shows')")"
t "this one logs itself, not as detected" '^f$' "$(svc "select detected from migration_log where name='0017_migration_log'")"
t "migration log is server-only" 'permission denied' "$(as $A "select count(*) from migration_log")"
# ---- 0018: launch privacy ----
S9=$(as $A "insert into shows(created_by,name,lineup,starts_on,venue,city) values ('$A','Privacy Night','{Ghost}','2031-09-09','Arena','Philadelphia, PA') returning id")
as $H "insert into show_going(show_id,user_id,can_grab) values ('$S9','$H',true)" >/dev/null
t "no one can bulk-read who's going" '^0$' "$(as $X "select count(*) from show_going where user_id='$H'")"
t "future shows never show as history, even when shared" '^0$' "$(as $H "update profiles set history_public=true where id='$H'"; as $X "select count(*) from show_going where user_id='$H' and show_id='$S9'")"
as $H "update profiles set history_public=false where id='$H'" >/dev/null
as $H "insert into blocks(blocker,blocked) values ('$H','$X')" >/dev/null
t "a hero who blocked you isn't listed" '^0$' "$(as $X "select count(*) from show_heroes('$S9')")"
as $H "delete from blocks where blocked='$X'" >/dev/null
as $H "update profiles set hidden=true where id='$H'" >/dev/null
t "a hidden profile isn't listed as a hero" '^0$' "$(as $X "select count(*) from show_heroes('$S9')")"
as $H "update profiles set hidden=false where id='$H'" >/dev/null
t "fans can still ask a hero who can grab" '^[0-9a-f-]{36}$' "$(as $X "insert into hero_requests(show_id,fan_id,hero_id,item) values ('$S9','$X','$H','Tee') returning id")"
t "can't ask someone who's only going" 'row-level security' "$(as $H "insert into show_going(show_id,user_id) values ('$S9','$A')" >/dev/null; as $X "insert into hero_requests(show_id,fan_id,hero_id,item) values ('$S9','$X','$A','Tee')")"
t "can't set someone's hidden flag" '^$' "$(as $X "update profiles set hidden=true where id='$H' returning id")"
t "18+ starts unconfirmed" '^f$' "$(as $X "select adult_confirmed()")"
as $X "select confirm_adult()" >/dev/null
t "18+ confirmation is recorded" '^t$' "$(as $X "select adult_confirmed()")"
t "can't read others' 18+ timestamp" 'permission denied' "$(as $A "select adult_at from profiles where id='$X'")"
t "browsers can't scrub accounts" 'permission denied' "$(as $X "select scrub_account('$X')")"
OPEN=$(svc "select count(*) from orders where '$X' in (buyer_id, seller_id) and status not in ('released','refunded','cancelled')")
if [ "$OPEN" != "0" ]; then t "scrub refuses with open deals" 'open deals' "$(svc "select scrub_account('$X')")"; svc "update orders set status='cancelled' where '$X' in (buyer_id, seller_id) and status not in ('released','refunded','cancelled')" >/dev/null; fi
svc "select scrub_account('$X')" >/dev/null
t "scrubbed account is anonymous" '^deleted_[0-9a-f]+\|Deleted account\|true\|true$' "$(svc "select handle||'|'||display_name||'|'||hidden||'|'||banned from profiles where id='$X'")"
t "scrubbed account's going and follows are gone" '^0$' "$(svc "select (select count(*) from show_going where user_id='$X')+(select count(*) from follows where user_id='$X')+(select count(*) from user_follows where '$X' in (follower,followee))")"
t "scrubbed account's open listings come down" '^0$' "$(svc "select count(*) from wants where owner_id='$X' and status='open'")"
t "this migration logs itself" '^1$' "$(svc "select count(*) from migration_log where name='0018_launch_privacy'")"
# ---- 0019: suspended accounts are read-only, except finishing a deal ----
B=aaaaaaaa-0000-0000-0000-000000000009; C=aaaaaaaa-0000-0000-0000-000000000010
$P -c "insert into auth.users(id,email,raw_user_meta_data) values ('$B','b@x','{}'),('$C','c@x','{}')" >/dev/null
svc "update app_settings set value=0 where key='payments_enabled'" >/dev/null
WB1=$(as $B "insert into wants(owner_id,artist,item) values ('$B','Tool','Tee') returning id")
WB2=$(as $B "insert into wants(owner_id,artist,item) values ('$B','Tool','Pin') returning id")
as $B "update wants set status='cancelled' where id='$WB2'" >/dev/null
OB=$(as $C "insert into offers(want_id,hero_id,price_cents) values ('$WB1','$C',3000) returning id")
DB=$(as $B "select accept_offer('$OB')")
SB=$(as $B "insert into shows(created_by,name,lineup,starts_on,venue,city) values ('$B','Ban Night','{Tool}','2031-10-10','Arena','Philadelphia, PA') returning id")
DRB=$(as $B "insert into drops(hero_id,artist,item,price_cents,qty,availability) values ('$B','Tool','Poster',2000,1,'in_hand') returning id")
as $B "update drops set status='closed' where id='$DRB'" >/dev/null
t "setup: deal started before the suspension" '^[0-9a-f-]{36}$' "$DB"
WA=$(as $A "insert into wants(owner_id,artist,item) values ('$A','Tool','Hat') returning id")
OBH=$(as $B "insert into offers(want_id,hero_id,price_cents) values ('$WA','$B',2500) returning id")
DBH=$(as $A "select accept_offer('$OBH')")
svc "select ban_user('$B')" >/dev/null
t "suspended: can't reopen a cancelled want" 'suspended' "$(as $B "update wants set status='open' where id='$WB2'")"
as $B "update wants set item='Hoodie' where id='$WB1'" >/dev/null
t "suspended: can't edit a want" '^Tee$' "$(svc "select item from wants where id='$WB1'")"
t "suspended: can't edit their show" 'suspended' "$(as $B "update shows set name='Renamed' where id='$SB'")"
as $B "update drops set status='available' where id='$DRB'" >/dev/null
t "suspended: can't reopen a drop" '^removed$' "$(svc "select status from drops where id='$DRB'")"
t "suspended: can't edit their profile" 'suspended' "$(as $B "update profiles set bio='hi' where id='$B'")"
t "suspended: can't cancel the deal" 'suspended' "$(as $B "select direct_cancel('$DB')")"
t "suspended: can't post anything new" 'suspended' "$(as $B "insert into wants(owner_id,artist,item) values ('$B','x','y')")"
t "suspended: the other side can still mark it handed over" '^$|[0-9a-f-]{36}' "$(as $C "select direct_handed_off('$DB','at the table')")"
t "suspended: fan can still confirm they got it" '^$|[0-9a-f-]{36}' "$(as $B "select direct_confirm('$DB')")"
t "deal completes and want is fulfilled" '^released\|fulfilled$' "$(svc "select o.status||'|'||w.status from orders o, wants w where o.id='$DB' and w.id='$WB1'")"
t "suspended hero can still mark a deal handed over" '^$|[0-9a-f-]{36}' "$(as $B "select direct_handed_off('$DBH','at the table')")"
t "suspended hero can't send a photo check" 'suspended' "$(as $B "insert into photo_checks(order_id,author_id,photo_url) values ('$DBH','$B','https://x.test/p.jpg')")"
t "admin can still change their things" '^1$' "$(svc "with u as (update shows set status='removed' where id='$SB' returning 1) select count(*) from u")"
t "other people are unaffected" '^1$' "$(as $A "with u as (update shows set name='Price Night!' where id='$S2' returning 1) select count(*) from u")"
# ---- 0021: one page per show ----
t "the same-show rule agrees with the site's" '^0$' "$(node $S/../scripts/same-show.sql.mjs | $P 2>&1 | pick)"
t "resale copies and hotel packages aren't the box office" '^true true true false false$' "$($P -c "select concat_ws(' ', is_resale_listing('Z7r9x',null)::text, is_resale_listing('G5','https://www.ticketmaster.com/event/Z7r9x')::text, is_resale_listing('G5','https://travel.ticketmaster.com/en-US/event/1/pf?x')::text, is_resale_listing('G5','https://www.ticketmaster.com/a/event/0C')::text, is_resale_listing(null,null)::text)")"
F1=aaaaaaaa-0000-0000-0000-0000000021a1; F2=aaaaaaaa-0000-0000-0000-0000000021a2; F3=aaaaaaaa-0000-0000-0000-0000000021a3
$P -c "insert into auth.users(id,email) values ('$F1','m1@x'),('$F2','m2@x'),('$F3','m3@x')" -c "update profiles set adult_at=now() where id in ('$F1','$F2','$F3')" >/dev/null
mk(){ $P -c "insert into shows(source,external_id,name,lineup,starts_on,doors,venue,address,city,ticket_url,status) values ('ticketmaster','$1','Deftones - Tour','{Deftones}','$2','$3','Forest Hills Stadium','1 Tennis Pl','Forest Hills, NY','$4','${5:-listed}') returning id" | pick; }
BOX=$(mk G5mbox 2031-06-17 18:00 https://www.axs.com/e/1); RES=$(mk Z7r9mres 2031-06-17 18:00 https://www.ticketmaster.com/event/Z7r9mres)
N2=$(mk G5mn2 2031-06-18 18:00 https://www.axs.com/e/2); EARLY=$(mk G5mearly 2031-06-17 14:00 https://www.axs.com/e/3)
MW=$(as $F1 "insert into wants(owner_id,artist,item,show_id,show_date) values ('$F1','Deftones','Tee','$RES','2031-06-17') returning id")
MD=$(as $F2 "insert into drops(hero_id,artist,item,price_cents,qty,availability,show_id) values ('$F2','Deftones','Poster',2000,1,'planned','$RES') returning id")
as $F1 "insert into wants(owner_id,artist,item,show_id) values ('$F1','Deftones','Hat','$BOX'),('$F1','Deftones','Pin','$BOX'),('$F1','Deftones','Flag','$BOX'),('$F1','Deftones','Mug','$BOX')" >/dev/null
as $F2 "insert into show_going(show_id,user_id,can_grab) values ('$RES','$F2',true),('$BOX','$F2',false)" >/dev/null
as $F3 "insert into show_going(show_id,user_id) values ('$RES','$F3')" >/dev/null
as $F3 "insert into merch_prices(show_id,user_id,item,price_cents) values ('$RES','$F3','Tee',4500)" >/dev/null
as $F3 "insert into stock_reports(show_id,user_id,item,size,sold_out) values ('$RES','$F3','Tee','L',true)" >/dev/null
as $F1 "insert into hero_requests(show_id,fan_id,hero_id,item) values ('$RES','$F1','$F2','Longsleeve')" >/dev/null
svc "insert into pitlog_shows(user_id,pitlog_show_id,show_id) values ('$F3','plm','$RES')" >/dev/null
SNAP="select md5(string_agg(x, '|' order by x)) from (select 'w'||id||show_id as x from wants where show_id is not null union all select 'd'||id||show_id from drops where show_id is not null union all select 'g'||user_id||show_id||can_grab from show_going union all select 'p'||id||show_id from merch_prices union all select 'k'||id||show_id from stock_reports union all select 'h'||id||show_id from hero_requests union all select 'l'||pitlog_show_id||show_id from pitlog_shows union all select 's'||id||status||going_count||coalesce(external_id,'')||coalesce(ticket_url,'')||coalesce(merged_into::text,'') from shows) z"
ROWS="select (select count(*) from wants)||'|'||(select count(*) from drops)||'|'||(select count(*) from show_going)||'|'||(select count(*) from merch_prices)||'|'||(select count(*) from stock_reports)||'|'||(select count(*) from hero_requests)||'|'||(select count(*) from pitlog_shows)||'|'||(select count(*) from shows)"
B4=$($P -c "$SNAP" | pick); R4=$($P -c "$ROWS" | pick)
t "the list finds the copy, keeps the box office page, leaves the early set and second night" "^1\|$BOX\|$RES$" "$($P -c "select count(*)||'|'||min(kept_id::text)||'|'||min(copy_id::text) from duplicate_shows()")"
t "listing changes nothing" "^$B4$" "$($P -c "$SNAP" | pick)"
t "members can't list, merge or undo" 'permission denied' "$(as $F1 "select merge_duplicate_shows()")$(as $F1 "select * from duplicate_shows()" | grep -v 'permission denied')$(as $F1 "select undo_show_merge(gen_random_uuid())" | grep -v 'permission denied')"
MSG=$($P -c "select merge_duplicate_shows()" | pick); BATCH=$(echo "$MSG" | grep -oE '[0-9a-f-]{36}')
t "merge joins one page and says how to undo" '^1 extra pages joined.*undo_show_merge' "$MSG"
t "wants, drops, prices, stock, asks and Pit Log links moved" "^5\|1\|1\|1\|1\|1$" "$($P -c "select (select count(*) from wants where show_id='$BOX')||'|'||(select count(*) from drops where show_id='$BOX')||'|'||(select count(*) from merch_prices where show_id='$BOX')||'|'||(select count(*) from stock_reports where show_id='$BOX')||'|'||(select count(*) from hero_requests where show_id='$BOX')||'|'||(select count(*) from pitlog_shows where show_id='$BOX')")"
t "someone going on both pages counts once, and still offers to grab" '^2\|true$' "$($P -c "select going_count||'|'||(select can_grab from show_going where show_id='$BOX' and user_id='$F2') from shows where id='$BOX'")"
t "not one row was deleted" "^${R4//|/\\|}$" "$($P -c "$ROWS" | pick)"
t "the copy is hidden and its old link leads to the kept page" "^0\|$BOX$" "$(anon "select (select count(*) from shows where id='$RES')||'|'||merged_show('$RES')")"
t "other shows have no forwarding" '^t$' "$(anon "select merged_show('$BOX') is null and merged_show('$N2') is null and merged_show(gen_random_uuid()) is null")"
t "a second merge finds nothing" 'Nothing to join' "$($P -c "select merge_duplicate_shows()")"
t "the daily import doesn't bring the copy back" '"skipped": 1' "$(anon "select import_catalog('$TOK','[{\"id\":\"Z7r9mres\",\"name\":\"Deftones - Tour\",\"lineup\":[\"Deftones\"],\"date\":\"2031-06-17\",\"time\":\"18:00\",\"venue\":\"Forest Hills Stadium\",\"city\":\"Forest Hills, NY\"}]'::jsonb)")"
t "undo reports one page" '^1 pages put back' "$($P -c "select undo_show_merge('$BATCH')")"
t "undo puts back exactly what was there" "^$B4$" "$($P -c "$SNAP" | pick)"
t "undoing twice does nothing" '^0 pages' "$($P -c "select undo_show_merge('$BATCH')")"
FAN=$(as $F3 "insert into shows(created_by,name,lineup,starts_on,doors,venue,address,city) values ('$F3','Deftones with friends','{Deftones}','2031-06-18','18:00','Forest Hills Stadium','1 Tennis Pl','Forest Hills, NY') returning id")
t "a page a fan made is never joined to anything, or anything to it" "^0$" "$($P -c "select count(*) from duplicate_shows() where '$FAN' in (kept_id::text, copy_id::text)")"
RES2=$(mk Z7r9mres2 2031-06-17 18:00 https://www.ticketmaster.com/event/Z7r9mres2 cancelled); $P -c "update shows set status='cancelled' where id='$BOX'" >/dev/null
MSG=$($P -c "select merge_duplicate_shows()" | pick)
t "three pages become one, and the box office's cancellation wins" '^2 extra pages.*' "$MSG"
t "the kept page still says cancelled" '^cancelled$' "$(anon "select status from shows where id='$BOX'")"
$P -c "delete from auth.users where id='$F2'" >/dev/null 2>&1
t "someone deleting their account doesn't take the joined show with them" "^1\|$BOX$" "$($P -c "select (select count(*) from shows where id='$BOX')||'|'||merged_show('$RES2')")"
