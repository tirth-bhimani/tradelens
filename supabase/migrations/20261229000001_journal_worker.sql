BEGIN;

-- Grant this group only to the dedicated server-side database login.
CREATE ROLE tradelens_worker NOLOGIN NOINHERIT;
GRANT USAGE ON SCHEMA public, auth TO tradelens_worker;
GRANT SELECT (id,email,email_confirmed_at) ON auth.users TO tradelens_worker;
GRANT SELECT ON public.profiles,public.rules TO tradelens_worker;
GRANT SELECT,UPDATE,DELETE ON public.imports TO tradelens_worker;
GRANT SELECT,INSERT,DELETE ON public.trades,public.raw_fills TO tradelens_worker;
GRANT SELECT,DELETE ON public.stats_snapshots TO tradelens_worker;
GRANT SELECT,INSERT,UPDATE ON public.weekly_reports TO tradelens_worker;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','rules','imports','trades','raw_fills','stats_snapshots','weekly_reports'] LOOP
    EXECUTE format('CREATE POLICY journal_worker ON public.%I TO tradelens_worker USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;

-- Detect legacy imported rows without lineage instead of silently replacing them.
ALTER TABLE public.trades ADD COLUMN entry_execution text, ADD COLUMN exit_execution text;
CREATE UNIQUE INDEX paired_executions ON public.trades(user_id,entry_execution,exit_execution);
CREATE INDEX journal_exits ON public.trades(user_id,exit_time);
-- Old profiles defaulted to true without explicit consent.
UPDATE public.profiles SET weekly_email_enabled=false WHERE weekly_email_enabled;
CREATE TABLE public.weekly_dispatch (
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,week_start)
);
ALTER TABLE public.weekly_dispatch ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.weekly_dispatch FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT ON public.weekly_dispatch TO tradelens_worker;
CREATE POLICY worker_dispatch ON public.weekly_dispatch TO tradelens_worker USING (true) WITH CHECK (true);
ALTER TABLE public.weekly_reports ALTER COLUMN email_delivery_status SET DEFAULT 'skipped';
REVOKE INSERT, UPDATE, DELETE ON public.raw_fills FROM authenticated, anon, PUBLIC;
REVOKE UPDATE, DELETE ON public.imports FROM authenticated, anon, PUBLIC;
CREATE POLICY manual_trade_insert ON public.trades AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (import_id IS NULL AND entry_execution IS NULL AND exit_execution IS NULL);
CREATE POLICY manual_trade_update ON public.trades AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (import_id IS NULL) WITH CHECK (import_id IS NULL AND entry_execution IS NULL AND exit_execution IS NULL);
CREATE POLICY manual_trade_delete ON public.trades AS RESTRICTIVE FOR DELETE TO authenticated
  USING (import_id IS NULL);
REVOKE INSERT, UPDATE ON public.weekly_reports FROM authenticated, anon, PUBLIC;
DO $$
DECLARE fields text := 'user_id,week_start_date,week_end_date,total_trades,winning_trades,losing_trades,
  win_rate,gross_pnl,total_charges,net_pnl,best_day_date,best_day_pnl,worst_day_date,worst_day_pnl,
  adherence_score,rule_violations_count,top_behavioral_leak,top_leak_loss,focus_item,metrics_payload,updated_at';
BEGIN
  EXECUTE format('GRANT INSERT (%s), UPDATE (%s) ON public.weekly_reports TO authenticated', fields, fields);
END $$;
COMMIT;
