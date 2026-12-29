# Free TradeLens preview

[Create the Render preview](https://render.com/deploy?repo=https://github.com/tirth-bhimani/tradelens)

Use an empty staging Supabase project with the matching schema. Render exposes this preview to the internet. Keep client records and real trade data out of it. The Blueprint creates one free web service in Singapore. It creates no database, cron job or paid worker. Choose a workspace without a payment method and cancel if Render requests a paid plan.

1. Sign in to Render and review the Blueprint on `main`. If the link opens the repository, use New → Blueprint, select the repository and specify `render.yaml`.
2. Enter the staging project URL and its public `sb_publishable_` key. Never put a secret key, database password or service role key in these fields. Changing either value requires rebuilding the image. Set the separate `WORKER_DATABASE_URL` using the instructions below.
3. After deployment, set the staging Supabase Auth Site URL to the generated HTTPS origin. Allow the exact `/callback` URL on that origin. Test account confirmation and sign-in using test accounts.
4. Check the landing page, signup screen and signed-out redirect from `/dashboard`. Allow time for a cold start. FastAPI binds to loopback and the supervisor checks its health before starting Next.js.

## Enable CSV import and deletion

**Existing Render service** — add `WORKER_DATABASE_URL` manually in **Environment**. [Render skips new secrets marked `sync: false` when updating an existing Blueprint](https://render.com/docs/blueprint-spec#setting-environment-variables). The landing page and sign-in can work even if the journal is offline.

1. Check the migration history of the **same Supabase project** used by the web app. Follow the [rollout and backup instructions](../SECURITY.md) before applying any missing numbered migrations through [the journal worker migration](../supabase/migrations/20261229000001_journal_worker.sql). The previous tenant migration supplies `consume_request`. Skip the consolidated SQL files. The Blueprint does not migrate your database.
2. If the login does not exist, run `\i deploy/provision-worker.sql` once from an interactive administrator `psql` session opened at the repo root. It prompts for the new `tradelens_runtime` password. Keep it in a secret manager. The runtime login must be able to assume `tradelens_worker`.
3. In [Supabase Database settings](https://supabase.com/docs/guides/database/connecting-to-postgres#ssl), download the server root certificate. In [Render Environment → Secret Files](https://render.com/docs/configure-environment-variables#secret-files), add it as `supabase-ca.crt`. Use the certificate for the chosen database endpoint.
4. In Supabase **Connect → Session pooler**, copy the host and project reference. Use the following format for the Render environment variable, replacing the placeholders and URL-encoding the runtime password.

   ```text
   postgresql://tradelens_runtime.PROJECT_REF:ENCODED_PASSWORD@POOLER_HOST:5432/postgres?sslmode=verify-full&sslrootcert=/etc/secrets/supabase-ca.crt
   ```

   Never use the `postgres` administrator login or a service role key. Keep this value out of source control, Dockerfile arguments and `NEXT_PUBLIC_*` variables. The supervisor passes it to FastAPI and unsets it before Next.js starts.
5. Save and deploy the matching web and analytics image. On an existing project, check legacy trades as described in the rollout instructions. Use a synthetic account on staging and upload this UTF-8 file as `check.csv`.

   ```csv
   Date,Time,Symbol,Buy/Sell,Qty,Price
   2026-10-14,09:30,TCS,BUY,1,100
   2026-10-14,10:30,TCS,SELL,1,105
   ```

   Confirm two fills and one closed trade. Delete this test import and check that its trade and private file disappear. If a previous upload is still marked **Uploaded**, use **Retry import** in Upload History to process the stored CSV. Check the service logs for journal configuration or database errors if the journal remains unavailable.

## Scope

Email delivery, scheduled reports and external AI credentials are not configured by this Blueprint.

Manual deploys only. Review revisions before deploying. To stop access, suspend the service in Render. To revert a failing deploy, use the last verified deployment in Render's Events view. This does not roll back database changes.

[Render free service limits](https://render.com/docs/free) include idle spin-down after 15 minutes and a shared monthly allowance. Treat this as a demo environment.
