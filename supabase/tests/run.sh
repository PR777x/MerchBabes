#!/usr/bin/env bash
# Runs the access-rule and order-flow checks against a THROWAWAY local Postgres 16+.
# Never point this at your Supabase project: it drops and recreates the database "t".
#   PGHOST=/tmp PGUSER=postgres bash supabase/tests/run.sh
cd "$(dirname "$0")"
S=..
P0="psql -X -q -v ON_ERROR_STOP=1"
$P0 -c "drop database if exists t" -c "create database t" 2>/dev/null && $P0 -d t -f supabase_stub.sql && $P0 -d t -f $S/migrations/0001_core.sql && $P0 -d t -f $S/migrations/0002_orders.sql && $P0 -d t -f $S/migrations/0004_safety.sql && $P0 -d t -f $S/migrations/0005_beta_and_notifications.sql && echo MIGRATIONS-OK || exit 1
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
