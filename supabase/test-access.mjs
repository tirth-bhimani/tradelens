import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { rehearseRecovery } from "./test-recovery.mjs";
import assert from "node:assert/strict";

// Disposable PostgreSQL with the Supabase roles and JWT context. No network or credentials.
const db = new PGlite();
const dir = new URL("./migrations/", import.meta.url);
const scalar = async (sql, params) => Object.values((await db.query(sql, params)).rows[0])[0];
const trader = crypto.randomUUID(), coach = crypto.randomUUID(), other = crypto.randomUUID();
async function login(id) {
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
}
try {
  await db.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
    create function auth.role() returns text language sql stable as $$ select current_user::text $$;
    create schema storage;
    create table storage.objects(bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant select,insert,delete on storage.objects to authenticated;
    create table storage.buckets(id text primary key,name text, public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
    grant usage on schema auth,storage to authenticated, anon;
    alter default privileges in schema public grant all on tables to authenticated, anon;
  `);
  for (const file of readdirSync(dir).filter(f => /^\d+.*\.sql$/.test(f)).sort()) {
    const sql = readFileSync(new URL(file, dir), "utf8").replace(/^CREATE EXTENSION .*;$/gm, "");
    if (file === "20261228000001_secure_tenant_access.sql") {
      await rehearseRecovery(db, sql);
    }
    if (file === "20261229000002_revoke_former_coaches.sql") {
      // Rehearse the upgrade with an existing grant and an unused invitation.
      for (const id of [trader,coach]) {
        await db.query("insert into auth.users values ($1,$2,'{}')", [id,id+"@example.org"]);
      }
      await db.query("update profiles set role='coach' where id=$1",[coach]);
      await login(coach);
      const previous = await scalar("select create_coach_invite(7)");
      await scalar("select create_coach_invite(7)");
      await login(trader);
      await scalar("select accept_coach_invite($1)",[previous.invite_token]);
      await db.exec("reset role");
      await db.query("update profiles set role='trader' where id=$1",[coach]);
      await db.exec(sql);
      assert.equal(await scalar("select count(*)::int from coach_access where status='revoked' and revoked_at is not null"),1);
      assert.equal(await scalar("select count(*)::int from coach_invitations where status='revoked'"),1);
      await db.query("delete from auth.users where id in ($1,$2)",[trader,coach]);
      continue;
    }
    await db.exec(sql);
  }
  for (const id of [trader,coach,other]) {
    await db.query("insert into auth.users values ($1,$2,'{}')", [id,id+"@example.org"]);
  }
  await db.query("update profiles set role='coach' where id=$1",[coach]);
  await db.query("insert into imports(user_id,broker,file_name) values ($1,'test','test.csv')",[trader]);
  const path = trader + "/" + crypto.randomUUID() + ".csv";
  await login(trader);
  await db.query("insert into storage.objects values ('trade-imports',$1)", [path]);
  await login(other);
  assert.equal(await scalar("select count(*)::int from storage.objects"), 0);
  await assert.rejects(db.query("insert into storage.objects values ('trade-imports',$1)", [path]), /row-level security/);
  await db.exec("delete from storage.objects");
  await login(trader);
  assert.equal(await scalar("delete from storage.objects returning name"), path);
  await assert.rejects(db.exec("delete from imports"), /permission denied/);
  await assert.rejects(db.exec("delete from raw_fills"), /permission denied/);
  await assert.rejects(db.exec("select * from weekly_dispatch"), /permission denied/);
  await assert.rejects(db.exec("update weekly_reports set email_delivery_status='sent'"), /permission denied/);
  assert.equal(await scalar("select consume_request('export')"),true);
  assert.equal(await scalar("select consume_request('export')"),true);
  assert.equal(await scalar("select consume_request('export')"),false);
  await assert.rejects(db.exec("delete from request_limits"), /permission denied/);
  await assert.rejects(db.exec("update profiles set email_notifications_email='other@example.org'"), /verified_report_destination/);
  await db.exec("update profiles set display_name='Trader' where id=auth.uid()");
  await assert.rejects(db.exec("update profiles set role='platform_admin' where id=auth.uid()"), /permission denied/);
  await assert.rejects(db.exec("select create_coach_invite(7)"), /no rows/);
  await login(coach);
  await assert.rejects(db.query("insert into coach_access(trader_id,coach_id,status) values ($1,auth.uid(),'active')",[trader]), /permission denied/);
  assert.equal(await scalar("select consume_request('export')"),true);
  const invite = await scalar("select create_coach_invite(7)");
  assert.equal(await scalar("select coach_trade_history($1)",[trader]),null);
  await assert.rejects(db.query("select accept_coach_invite($1)",[invite.invite_token]), /no rows/);
  await login(trader);
  await assert.rejects(db.exec("select * from coach_invitations"), /permission denied/);
  assert.equal((await scalar("select preview_coach_invite($1)",[invite.invite_code])).coach_id,coach);
  await scalar("select accept_coach_invite($1)",[invite.invite_token]);
  await login(other);
  await assert.rejects(db.query("select accept_coach_invite($1)",[invite.invite_token]), /no rows/);
  assert.equal(await scalar("select coach_trade_history($1)",[trader]),null);
  await login(coach);
  assert.equal(await scalar("select count(*)::int from imports"),0);
  assert.equal(await scalar("select count(*)::int from profiles"),1);
  assert.equal((await scalar("select coach_connections(true)"))[0].trader_id,trader);
  assert.equal((await scalar("select coach_trade_history($1)",[trader])).name,"Trader");
  await scalar("select suggest_coach_rule($1,'DAILY_LOSS_LIMIT','{}','Daily limit')",[trader]);
  await db.query("insert into coach_notes(coach_id,trader_id,note) values(auth.uid(),$1,'private')",[trader]);
  await login(trader);
  assert.equal(await scalar("select count(*)::int from coach_notes"),0);
  assert.equal(await scalar("select is_active from rules"),false);
  assert.equal(await scalar("select revoke_coach_access($1,false)",[coach]),true);
  await login(coach);
  assert.equal(await scalar("select coach_trade_history($1)",[trader]),null);
  assert.equal(await scalar("select count(*)::int from coach_notes"),0);
  await assert.rejects(db.exec("update coach_access set status='active'"),/permission denied/);
  const fresh = await scalar("select create_coach_invite(7)");
  const unused = await scalar("select create_coach_invite(7)");
  await login(trader);
  await scalar("select accept_coach_invite($1)",[fresh.invite_token]);
  await db.exec("reset role");
  const setCoachRole = role => db.query("update profiles set role=$1 where id=$2",[role,coach]);
  await setCoachRole("client_admin");
  assert.equal(await scalar("select status from coach_access where coach_id=$1",[coach]),"active");
  await setCoachRole("trader");
  assert.equal(await scalar("select status from coach_access where coach_id=$1",[coach]),"revoked");
  assert.equal(await scalar("select status from coach_invitations where invite_token=$1",[unused.invite_token]),"revoked");
  await assert.rejects(db.query("update coach_access set status='active' where coach_id=$1",[coach]),/Coach role required/);
  await setCoachRole("coach");
  await login(coach);
  assert.equal(await scalar("select coach_trade_history($1)",[trader]),null);
  assert.equal(await scalar("select count(*)::int from coach_notes"),0);
  await login(trader);
  await assert.rejects(db.query("select accept_coach_invite($1)",[unused.invite_token]),/no rows/);
  await db.exec("select delete_user_account(); reset role;");
  assert.equal(await scalar("select count(*)::int from auth.users"),2);
  const provisioning = readFileSync(new URL("../deploy/provision-worker.sql", import.meta.url), "utf8");
  await db.exec(provisioning.replace(/^\\.*$/gm, ""));
  await db.exec("set session authorization tradelens_runtime");
  await assert.rejects(db.exec("select email from auth.users"), /permission denied/);
  await db.exec("set role tradelens_worker");
  assert.equal(await scalar("select count(email)::int from auth.users"), 2);
  await assert.rejects(db.exec("select raw_user_meta_data from auth.users"), /permission denied/);
  await assert.rejects(db.exec("delete from weekly_dispatch"), /permission denied/);
  console.log("PostgreSQL access checks passed");
} catch (e) {
  console.error(e.message, e.where || "", e.position || "");
  process.exitCode = 1;
} finally {
  await db.close();
}
