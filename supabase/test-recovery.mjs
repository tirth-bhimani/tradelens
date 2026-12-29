import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";

// Use separate in-memory clusters so recovery never replaces the access-test database.
export async function rehearseRecovery(base, migration) {
  const source = new PGlite({ loadDataDir: await base.dumpDataDir() });
  let snapshot;
  const trader = crypto.randomUUID(), coach = crypto.randomUUID();
  async function verify(db, access, invitation) {
    const result = await db.query(
      "select a.status, i.status as invitation, p.email from coach_access a " +
      "join coach_invitations i using (coach_id) join profiles p on p.id=a.trader_id where a.trader_id=$1",
      [trader]
    );
    assert.deepEqual(result.rows, [{ status: access, invitation, email: trader + "@example.invalid" }]);
  }
  try {
    for (const id of [trader, coach]) {
      await source.query("insert into auth.users(id,email) values ($1,$2)", [id,id+"@example.invalid"]);
      await source.query("insert into profiles(id,email) values ($1,$2)", [id,id+"@example.invalid"]);
    }
    await source.query("insert into coach_access(trader_id,coach_id,status) values ($1,$2,'active')", [trader,coach]);
    await source.query("insert into coach_invitations(coach_id,invite_token,invite_code) values ($1,'test','ABC123')", [coach]);
    snapshot = await source.dumpDataDir();
    const interrupted = migration.replace(/COMMIT;\s*$/, "SELECT 1/0; COMMIT;");
    await assert.rejects(source.exec(interrupted), /division by zero/);
    await source.exec("rollback");
    await verify(source, "active", "pending");
    await source.exec(migration);
    await verify(source, "revoked", "revoked");
  } finally {
    await source.close();
  }
  const restored = new PGlite({ loadDataDir: snapshot });
  try {
    await verify(restored, "active", "pending");
    await restored.exec(migration);
    await verify(restored, "revoked", "revoked");
    console.log("Local rollback, restore and tenant migration replay passed");
  } finally {
    await restored.close();
  }
}
