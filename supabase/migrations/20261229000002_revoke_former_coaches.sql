BEGIN;

-- Serialize new grants with profile changes, including a concurrently accepted invite.
CREATE FUNCTION public.require_coach_role() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.profiles
    WHERE id = NEW.coach_id AND role IN ('coach', 'client_admin', 'platform_admin')
    FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Coach role required'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.require_coach_role() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER check_access_coach BEFORE INSERT OR UPDATE OF coach_id, status ON public.coach_access
  FOR EACH ROW WHEN (NEW.status IN ('active', 'pending'))
  EXECUTE FUNCTION public.require_coach_role();
CREATE TRIGGER check_invitation_coach BEFORE INSERT OR UPDATE OF coach_id, status ON public.coach_invitations
  FOR EACH ROW WHEN (NEW.status = 'pending')
  EXECUTE FUNCTION public.require_coach_role();

CREATE FUNCTION public.revoke_former_coach() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.coach_access SET status = 'revoked', revoked_at = now()
    WHERE coach_id = NEW.id AND status IN ('active', 'pending');
  UPDATE public.coach_invitations SET status = 'revoked'
    WHERE coach_id = NEW.id AND status = 'pending';
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.revoke_former_coach() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER revoke_former_coach AFTER UPDATE OF role ON public.profiles
  FOR EACH ROW WHEN (OLD.role IS DISTINCT FROM NEW.role
    AND NEW.role NOT IN ('coach', 'client_admin', 'platform_admin'))
  EXECUTE FUNCTION public.revoke_former_coach();

-- Cover role changes made before this migration. Re-promotion requires fresh consent.
UPDATE public.coach_access a SET status = 'revoked', revoked_at = now()
  FROM public.profiles p WHERE p.id = a.coach_id AND a.status IN ('active', 'pending')
    AND p.role NOT IN ('coach', 'client_admin', 'platform_admin');
UPDATE public.coach_invitations i SET status = 'revoked'
  FROM public.profiles p WHERE p.id = i.coach_id AND i.status = 'pending'
    AND p.role NOT IN ('coach', 'client_admin', 'platform_admin');

COMMIT;
