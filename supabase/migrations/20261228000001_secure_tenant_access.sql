-- Apply after all earlier numbered migrations, with traffic paused.
-- Old grants were writable by either party. Require a fresh invitation and trader consent.
BEGIN;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.profiles, public.imports, public.trades,
  public.raw_fills, public.coach_notes, public.charge_rates, public.organizations,
  public.organization_memberships, public.rules, public.rule_runs, public.weekly_reports,
  public.reports, public.stats_snapshots, public.insights, public.audit_log, public.ai_usage
  FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE ON public.rules FROM PUBLIC, anon, authenticated;
GRANT INSERT(user_id,rule_type,rule_payload,natural_language_text,is_active),
  UPDATE(is_active,updated_at,coach_recommendation_status) ON public.rules TO authenticated;
ALTER TABLE public.profiles ALTER COLUMN weekly_email_enabled SET DEFAULT false;
-- Previously entered addresses are unverified. Only the account address can receive digests.
UPDATE public.profiles SET email_notifications_email=NULL WHERE email_notifications_email <> email;
ALTER TABLE public.profiles ADD CONSTRAINT verified_report_destination
  CHECK (email_notifications_email IS NULL OR email_notifications_email=email);
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT UPDATE (display_name, timezone, starting_capital, trading_segments, updated_at,
              weekly_email_enabled, email_notifications_email) ON public.profiles TO authenticated;

-- Keep identity and role out of the client-writable profile fields.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (NEW.id, NEW.email, left(coalesce(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)), 100))
  ON CONFLICT (id) DO UPDATE SET email = excluded.email, email_notifications_email=NULL, updated_at = now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT OR UPDATE OF email ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
INSERT INTO public.profiles(id,email)
SELECT id,email FROM auth.users WHERE email IS NOT NULL
ON CONFLICT (id) DO UPDATE SET email = excluded.email, email_notifications_email=NULL WHERE profiles.email IS DISTINCT FROM excluded.email;

-- Previously self-assigned profile roles cannot be trusted for administrative privileges.
DROP POLICY IF EXISTS admin_manage_charge_rates ON public.charge_rates;
DROP POLICY IF EXISTS tenant_select_audit_log ON public.audit_log;
CREATE POLICY tenant_select_audit_log ON public.audit_log FOR SELECT USING (user_id = auth.uid());
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.audit_log, public.ai_usage FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.delete_user_account() SET search_path = '';
REVOKE ALL ON FUNCTION public.delete_user_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_user_account() TO authenticated;

-- Prevent a child row from referencing another account's import or rule.
ALTER TABLE public.imports ADD UNIQUE (id,user_id);
ALTER TABLE public.rules ADD UNIQUE (id,user_id);
ALTER TABLE public.raw_fills ADD FOREIGN KEY (import_id,user_id) REFERENCES public.imports(id,user_id) ON DELETE CASCADE;
ALTER TABLE public.trades ADD FOREIGN KEY (import_id,user_id) REFERENCES public.imports(id,user_id) ON DELETE SET NULL (import_id);
ALTER TABLE public.rule_runs ADD FOREIGN KEY (rule_id,user_id) REFERENCES public.rules(id,user_id) ON DELETE CASCADE;

-- Coach reads go through narrowly projected functions. Never share whole profile,
-- raw CSV, journal notes, broker identifiers, or notification settings.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','imports','raw_fills','trades','stats_snapshots','insights'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'tenant_select_' || t, t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (%I = auth.uid())',
      'tenant_select_' || t, t, CASE WHEN t='profiles' THEN 'id' ELSE 'user_id' END);
  END LOOP;
END $$;

REVOKE ALL ON public.coach_access, public.coach_invitations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.coach_access TO authenticated;
DROP POLICY IF EXISTS tenant_select_coach_access ON public.coach_access;
CREATE POLICY tenant_select_coach_access ON public.coach_access FOR SELECT
  USING (auth.uid() IN (trader_id,coach_id));
DROP POLICY IF EXISTS tenant_insert_coach_access ON public.coach_access;
DROP POLICY IF EXISTS tenant_update_coach_access ON public.coach_access;
DROP POLICY IF EXISTS trader_revoke_coach_access ON public.coach_access;
DROP POLICY IF EXISTS tenant_delete_coach_access ON public.coach_access;
DROP POLICY IF EXISTS traders_read_valid_invitations ON public.coach_invitations;
DROP POLICY IF EXISTS coach_manage_own_invitations ON public.coach_invitations;
UPDATE public.coach_access SET status='revoked', revoked_at=now() WHERE status <> 'revoked';
UPDATE public.coach_invitations SET status='revoked' WHERE status='pending';
ALTER TABLE public.coach_invitations ALTER COLUMN invite_code TYPE text;

CREATE FUNCTION public.create_coach_invite(days integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.profiles; i public.coach_invitations;
BEGIN
  SELECT * INTO STRICT p FROM public.profiles WHERE id=auth.uid() AND role IN ('coach','client_admin','platform_admin');
  IF days IS NULL OR days NOT IN (1,7,30) THEN RAISE EXCEPTION 'Invalid expiration'; END IF;
  INSERT INTO public.coach_invitations(coach_id,invite_token,invite_code,expires_at)
  VALUES (p.id, gen_random_uuid()::text, upper(replace(gen_random_uuid()::text,'-','')), now()+make_interval(days=>days))
  RETURNING * INTO i;
  RETURN to_jsonb(i) || jsonb_build_object('coach_name',p.display_name,'coach_email',p.email);
END $$;

CREATE FUNCTION public.preview_coach_invite(token text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT to_jsonb(i) || jsonb_build_object('coach_name',p.display_name,'coach_email',p.email)
  FROM public.coach_invitations i JOIN public.profiles p ON p.id=i.coach_id
  WHERE auth.uid() <> i.coach_id AND i.status='pending' AND i.expires_at>now()
    AND (i.invite_token=token OR i.invite_code=token)
    AND p.role IN ('coach','client_admin','platform_admin')
$$;

CREATE FUNCTION public.accept_coach_invite(token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE coach uuid;
BEGIN
  -- A single conditional update consumes the invitation exactly once.
  UPDATE public.coach_invitations i SET status='accepted'
  WHERE i.invite_token=token AND i.status='pending' AND i.expires_at>now()
    AND i.coach_id <> auth.uid()
    AND EXISTS (SELECT FROM public.profiles p WHERE p.id=i.coach_id AND p.role IN ('coach','client_admin','platform_admin'))
  RETURNING coach_id INTO STRICT coach;
  INSERT INTO public.coach_access(trader_id,coach_id,status) VALUES (auth.uid(),coach,'active')
  ON CONFLICT(trader_id,coach_id) DO UPDATE SET status='active', granted_at=now(), revoked_at=NULL;
  RETURN (SELECT jsonb_build_object('coachName',display_name) FROM public.profiles WHERE id=coach);
END $$;

CREATE FUNCTION public.revoke_coach_access(other_party uuid, as_coach boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.coach_access SET status='revoked', revoked_at=now()
  WHERE status='active' AND (
    (NOT as_coach AND trader_id=auth.uid() AND coach_id=other_party)
    OR (as_coach AND coach_id=auth.uid() AND trader_id=other_party)
  );
  RETURN FOUND;
END $$;

CREATE FUNCTION public.coach_connections(as_coach boolean) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object(
    'name',p.display_name,'email',p.email,'total_trades',s.total,'win_rate',s.win_rate,'net_pnl',s.pnl)
    ORDER BY c.granted_at DESC),'[]'::jsonb)
  FROM public.coach_access c
  LEFT JOIN public.profiles p ON p.id=CASE WHEN as_coach THEN c.trader_id ELSE c.coach_id END
    AND (NOT as_coach OR c.status='active')
  LEFT JOIN LATERAL (
    SELECT count(*) AS total, round(100*avg((t.net_pnl>0)::int),1) AS win_rate, sum(t.net_pnl) AS pnl
    FROM public.trades t WHERE as_coach AND c.status='active' AND t.user_id=c.trader_id
  ) s ON true
  WHERE CASE WHEN as_coach THEN c.coach_id ELSE c.trader_id END = auth.uid()
$$;

CREATE FUNCTION public.coach_trade_history(trader uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('name',p.display_name,'email',p.email,'granted_at',c.granted_at,
    'capital',p.starting_capital,'trades',(
      SELECT coalesce(jsonb_agg(t ORDER BY t.exit_time),'[]'::jsonb)
      FROM (SELECT id,symbol,is_short,quantity,entry_price,exit_price,net_pnl,trade_duration_seconds,exit_time
            FROM public.trades WHERE user_id=trader ORDER BY exit_time DESC LIMIT 1000) t
    ))
  FROM public.coach_access c JOIN public.profiles p ON p.id=c.trader_id
  WHERE c.trader_id=trader AND c.coach_id=auth.uid() AND c.status='active'
$$;

-- A suggestion must stay inactive until the trader explicitly activates it.
CREATE FUNCTION public.suggest_coach_rule(trader uuid, kind text, payload jsonb, description text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE suggestion uuid;
BEGIN
  IF length(kind) NOT BETWEEN 1 AND 80 OR length(description)>2000 OR jsonb_typeof(payload)<>'object'
     OR length(payload::text)>8192 THEN RAISE EXCEPTION 'Invalid suggestion'; END IF;
  PERFORM FROM public.coach_access WHERE trader_id=trader AND coach_id=auth.uid() AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active consent'; END IF;
  INSERT INTO public.rules(user_id,rule_type,rule_payload,natural_language_text,is_active,suggested_by_coach_id,coach_recommendation_status)
  VALUES (trader,kind,payload,description,false,auth.uid(),'pending_trader_review') RETURNING id INTO suggestion;
  RETURN suggestion;
END $$;
REVOKE ALL ON FUNCTION public.create_coach_invite(integer), public.preview_coach_invite(text),
 public.accept_coach_invite(text), public.revoke_coach_access(uuid,boolean), public.coach_connections(boolean),
 public.coach_trade_history(uuid), public.suggest_coach_rule(uuid,text,jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_coach_invite(integer), public.preview_coach_invite(text),
 public.accept_coach_invite(text), public.revoke_coach_access(uuid,boolean), public.coach_connections(boolean),
 public.coach_trade_history(uuid), public.suggest_coach_rule(uuid,text,jsonb,text) TO authenticated;
-- Restrict new objects to a single user-owned file, including after account deletion.
DROP POLICY IF EXISTS tenant_insert_trade_imports ON storage.objects;
CREATE POLICY tenant_insert_trade_imports ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='trade-imports'
  AND name ~ ('^' || auth.uid()::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.csv$')
  AND EXISTS (SELECT FROM public.profiles WHERE id=auth.uid())
);

-- Atomic per-user windows shared by all web workers. No client-writable counters.
CREATE TABLE public.request_limits (
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  operation text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL,
  PRIMARY KEY (user_id,operation)
);
ALTER TABLE public.request_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.request_limits FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.consume_request(operation_name text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  cap integer := CASE operation_name WHEN 'upload' THEN 5 WHEN 'ai' THEN 10
    WHEN 'replay' THEN 20 WHEN 'export' THEN 2 WHEN 'parse' THEN 5 ELSE NULL END;
  stamp timestamptz := date_trunc('minute',now());
BEGIN
  IF cap IS NULL OR auth.uid() IS NULL THEN RETURN false; END IF;
  INSERT INTO public.request_limits AS r (user_id,operation,window_start,hits)
    VALUES (auth.uid(),operation_name,stamp,1)
  ON CONFLICT (user_id,operation) DO UPDATE SET
    hits=CASE WHEN r.window_start < stamp THEN 1 ELSE r.hits+1 END,
    window_start=stamp
  WHERE r.window_start < stamp OR r.hits < cap;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.consume_request(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_request(text) TO authenticated;
COMMIT;
