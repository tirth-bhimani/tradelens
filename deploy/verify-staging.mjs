import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

// Explicit staging configuration only. Never load .env or print provider errors.
class CheckFailure extends Error {}
async function verify() {
  const { STAGING_PROJECT_REF: ref, STAGING_PUBLISHABLE_KEY: key,
    STAGING_TEST_EMAIL: email, STAGING_TEST_PASSWORD: password } = process.env;
  if (!/^[a-z0-9]{20}$/.test(ref || "") || process.argv[2] !== ref ||
      !key?.startsWith("sb_publishable_") || !email || !password) {
    throw new CheckFailure("Missing dedicated staging settings or project confirmation");
  }
  const client = createClient("https://" + ref + ".supabase.co", key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(20000) }) }
  });
  const result = await client.auth.signInWithPassword({ email, password });
  if (result.error || !result.data.session) throw new CheckFailure("Staging sign-in failed");
  let path;
  const bucket = client.storage.from("trade-imports");
  try {
    const refreshed = await client.auth.refreshSession();
    const { data: { user }, error } = await client.auth.getUser();
    if (refreshed.error || error || !user?.email_confirmed_at || user.id !== result.data.user.id) {
      throw new CheckFailure("Session or verified identity check failed");
    }
    const name = user.id + "/" + randomUUID() + ".csv";
    const csv = "symbol,quantity\nSYNTHETIC,1\n";
    const upload = await bucket.upload(name, Buffer.from(csv), { contentType: "text/csv", upsert: false });
    if (upload.error) throw new CheckFailure("Upload failed");
    path = name;
    const file = await bucket.download(path);
    if (file.error || await file.data.text() !== csv) throw new CheckFailure("Download mismatch");
  } finally {
    try {
      if (path) {
        const removed = await bucket.remove([path]);
        if (removed.error || removed.data?.length !== 1) throw new CheckFailure("File cleanup unconfirmed");
      }
    } finally {
      const logout = await client.auth.signOut({ scope: "local" });
      if (logout.error) throw new CheckFailure("Sign-out failed");
    }
  }
  console.log("Staging sign-in, refresh, confirmed identity, file round trip, cleanup and sign-out passed");
}
verify().catch(error => {
  console.error(error instanceof CheckFailure ? error.message : "Staging request failed. Check synthetic account and file cleanup.");
  process.exitCode = 1;
});
