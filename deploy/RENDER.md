# Free TradeLens preview

[Create the Render preview](https://render.com/deploy?repo=https://github.com/tirth-bhimani/tradelens/tree/review/security-and-ui)

Use an empty staging Supabase project with the matching schema. Render exposes this preview to the internet. Keep client records and real trade data out of it. The Blueprint creates one free web service in Singapore. It creates no database, cron job or paid worker. Choose a workspace without a payment method and cancel if Render requests a paid plan.

1. Sign in to Render and review the Blueprint on `review/security-and-ui`. If the link opens the default branch, use New → Blueprint, select the repository, choose the review branch and specify `render.yaml`.
2. Enter the staging project URL and its public `sb_publishable_` key. Never put a secret key, database password or service role key in these fields. Changing either value requires rebuilding the image.
3. After deployment, set the staging Supabase Auth Site URL to the generated HTTPS origin. Allow the exact `/callback` URL on that origin. Test account confirmation and sign-in using test accounts.
4. Check the landing page, signup screen and signed-out redirect from `/dashboard`. Allow time for a cold start. FastAPI binds to loopback and the supervisor checks its health before starting Next.js.

## Scope

The preview does not migrate data. Keep imports and journal writes out of testing until the dedicated worker role and schema have been verified on staging. Those operations need a restricted `WORKER_DATABASE_URL` with verified TLS, supplied at runtime. Never use a database admin user. Email delivery, scheduled reports and external AI credentials are not configured by this Blueprint.

Manual deploys only. Review revisions before deploying. To stop access, suspend the service in Render. To revert a failing deploy, use the last verified deployment in Render's Events view. This does not roll back database changes.

[Render free service limits](https://render.com/docs/free) include idle spin-down after 15 minutes and a shared monthly allowance. Treat this as a demo environment.
