-- =============================================================================
-- Invitaciones con enlace de un solo uso
--
-- Antes bastaba con saber el email de una invitación: check_registration
-- respondía rol y huerto a cualquiera sin sesión, y el alta aceptaba a quien
-- creara la cuenta con ese email. Y como la app hacía el alta en varias
-- peticiones, perder una dejaba la cuenta creada y el perfil no: esa persona ya
-- no podía entrar nunca.
--
-- 1) Cada invitación lleva un token aleatorio de 32 bytes. La base guarda solo
--    su SHA-256; el token sale una vez, al crear o reenviar (create_invitation,
--    resend_invitation, con los permisos de quien llama: RLS y triggers como
--    siempre). Reenviar cambia el token: el enlace viejo deja de valer.
-- 2) check_invitation(token) sustituye a check_registration(email), y se quita
--    la política que dejaba leer la invitación a cualquier cuenta con ese email.
-- 3) El token viaja en el alta (auth.signUp → metadatos). Un trigger de
--    auth.users lo gasta y crea el perfil en la misma transacción; el token no
--    se queda en los metadatos ni en la identidad.
-- 4) Si el perfil faltó, complete_registration() lo crea al entrar: con la
--    invitación que ya gastó esa cuenta o, si la cuenta es de antes, con el
--    token de un enlace nuevo. Llamarla dos veces da lo mismo.
-- 5) Las invitaciones de antes no tienen token: has_link = false y hay que
--    enviar un enlace nuevo.
-- El primer administrador (provision-orchard, clave de servicio) no usa
-- invitación y sigue igual. No hay ayuda de límite de intentos en la base (se
-- quitó en 20261024030000): con 256 bits al azar no se puede probar a ciegas.
-- =============================================================================

-- 1) Columnas --------------------------------------------------------------------
ALTER TABLE public.allowed_registrations
    ADD COLUMN IF NOT EXISTS token_hash text,
    ADD COLUMN IF NOT EXISTS claimed_by uuid,
    ADD COLUMN IF NOT EXISTS claimed_at timestamptz;
ALTER TABLE public.allowed_registrations
    ADD COLUMN IF NOT EXISTS has_link boolean GENERATED ALWAYS AS (token_hash IS NOT NULL AND claimed_at IS NULL) STORED;
ALTER TABLE public.allowed_registrations
    DROP CONSTRAINT IF EXISTS allowed_registrations_token_hash_key,
    DROP CONSTRAINT IF EXISTS allowed_registrations_token_hash_check,
    DROP CONSTRAINT IF EXISTS allowed_registrations_claimed_by_fkey;
ALTER TABLE public.allowed_registrations
    ADD CONSTRAINT allowed_registrations_token_hash_key UNIQUE (token_hash),
    ADD CONSTRAINT allowed_registrations_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    -- Diferida: el trigger gasta el token justo antes de que exista la cuenta
    ADD CONSTRAINT allowed_registrations_claimed_by_fkey FOREIGN KEY (claimed_by)
        REFERENCES auth.users(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS idx_allowed_registrations_claimed_by
    ON public.allowed_registrations (claimed_by) WHERE claimed_by IS NOT NULL;

COMMENT ON COLUMN public.allowed_registrations.token_hash IS 'SHA-256 (hex) del token del enlace. El token en claro no se guarda.';
COMMENT ON COLUMN public.allowed_registrations.claimed_by IS 'Cuenta que gastó el token. used_at se pone cuando además existe su perfil.';
COMMENT ON COLUMN public.allowed_registrations.has_link IS 'Hay un enlace enviado que aún sirve (salvo caducidad). false = enviar un enlace nuevo.';

-- El hash no se lee y claimed_by no se escribe desde la app (el RLS no cambia)
REVOKE ALL ON public.allowed_registrations FROM anon, authenticated;
GRANT DELETE ON public.allowed_registrations TO authenticated;
GRANT SELECT (id, email, assigned_role, role, orchard_id, used_at, created_by, created_at, full_name, expires_at, resent_at, claimed_at, has_link)
    ON public.allowed_registrations TO authenticated;
GRANT INSERT (id, email, assigned_role, orchard_id, used_at, created_by, created_at, full_name, expires_at, resent_at, token_hash)
    ON public.allowed_registrations TO authenticated;
GRANT UPDATE (id, email, assigned_role, orchard_id, used_at, created_by, created_at, full_name, expires_at, resent_at, token_hash)
    ON public.allowed_registrations TO authenticated;

CREATE OR REPLACE FUNCTION public.invite_token_hash(p_token text)
RETURNS text
LANGUAGE sql
STABLE STRICT
SET search_path = public
AS $$ SELECT encode(sha256(convert_to(p_token, 'UTF8')), 'hex'); $$;
REVOKE ALL ON FUNCTION public.invite_token_hash(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_token_hash(text) TO authenticated;

-- Token nuevo = invitación sin gastar
CREATE OR REPLACE FUNCTION public.reset_invitation_claim()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.claimed_by := NULL;
    NEW.claimed_at := NULL;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.reset_invitation_claim() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER trg_reset_invitation_claim
    BEFORE UPDATE OF token_hash ON public.allowed_registrations
    FOR EACH ROW WHEN (NEW.token_hash IS DISTINCT FROM OLD.token_hash)
    EXECUTE FUNCTION public.reset_invitation_claim();

-- 2) Crear y reenviar: SECURITY INVOKER, deciden el RLS, el 2FA y guard_invitation_role
CREATE OR REPLACE FUNCTION public.create_invitation(
    p_email text, p_role text, p_orchard_id uuid DEFAULT NULL, p_full_name text DEFAULT NULL
)
RETURNS TABLE(id uuid, email text, assigned_role text, orchard_id uuid, full_name text, used_at timestamptz,
              expires_at timestamptz, resent_at timestamptz, created_by uuid, created_at timestamptz, has_link boolean, token text)
LANGUAGE sql
VOLATILE SECURITY INVOKER
SET search_path = public
AS $$
    WITH new_token AS MATERIALIZED (
        SELECT encode(extensions.gen_random_bytes(32), 'hex') AS token
    ), ins AS (
        INSERT INTO public.allowed_registrations AS ar (email, assigned_role, orchard_id, full_name, expires_at, token_hash)
        SELECT lower(btrim(p_email)), p_role, p_orchard_id, NULLIF(btrim(p_full_name), ''),
               now() + interval '14 days', public.invite_token_hash(t.token)
        FROM new_token t
        RETURNING ar.id, ar.email, ar.assigned_role, ar.orchard_id, ar.full_name, ar.used_at,
                  ar.expires_at, ar.resent_at, ar.created_by, ar.created_at, ar.has_link
    )
    SELECT ins.*, t.token FROM ins, new_token t;
$$;

CREATE OR REPLACE FUNCTION public.resend_invitation(p_id uuid)
RETURNS TABLE(id uuid, email text, assigned_role text, orchard_id uuid, full_name text, used_at timestamptz,
              expires_at timestamptz, resent_at timestamptz, created_by uuid, created_at timestamptz, has_link boolean, token text)
LANGUAGE sql
VOLATILE SECURITY INVOKER
SET search_path = public
AS $$
    WITH new_token AS MATERIALIZED (
        SELECT encode(extensions.gen_random_bytes(32), 'hex') AS token
    ), upd AS (
        UPDATE public.allowed_registrations ar
        SET token_hash = public.invite_token_hash(t.token), expires_at = now() + interval '14 days', resent_at = now()
        FROM new_token t
        WHERE ar.id = p_id AND ar.used_at IS NULL
        RETURNING ar.id, ar.email, ar.assigned_role, ar.orchard_id, ar.full_name, ar.used_at,
                  ar.expires_at, ar.resent_at, ar.created_by, ar.created_at, ar.has_link
    )
    SELECT upd.*, t.token FROM upd, new_token t;
$$;
REVOKE ALL ON FUNCTION public.create_invitation(text, text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resend_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invitation(text, text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resend_invitation(uuid) TO authenticated;

-- 3) Sin sesión se pregunta por el token, no por el email -------------------------
DROP FUNCTION IF EXISTS public.check_registration(text);
DROP POLICY IF EXISTS "Public check registration" ON public.allowed_registrations;

CREATE OR REPLACE FUNCTION public.check_invitation(p_token text)
RETURNS TABLE(status text, email text, full_name text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
    -- El email solo sale si el enlace aún sirve
    SELECT s.status,
           CASE WHEN s.status = 'valid' THEN ar.email END,
           CASE WHEN s.status = 'valid' THEN ar.full_name END
    FROM public.allowed_registrations ar
    CROSS JOIN LATERAL (SELECT CASE
        WHEN ar.used_at IS NOT NULL OR ar.claimed_at IS NOT NULL THEN 'used'
        WHEN ar.expires_at <= now() THEN 'expired'
        ELSE 'valid' END AS status) s
    WHERE ar.token_hash = public.invite_token_hash(p_token);
$$;
REVOKE ALL ON FUNCTION public.check_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_invitation(text) TO anon, authenticated;

-- 4) Perfil de una cuenta que ya gastó su invitación (interna) ---------------------
CREATE OR REPLACE FUNCTION public.create_invited_profile(p_user uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inv RECORD;
BEGIN
    -- FOR UPDATE: dos entradas a la vez crean un solo perfil
    SELECT ar.id, ar.assigned_role, ar.orchard_id, u.email,
           left(COALESCE(NULLIF(btrim(u.raw_user_meta_data ->> 'full_name'), ''), ar.full_name, u.email), 120) AS full_name
    INTO v_inv
    FROM public.allowed_registrations ar
    JOIN auth.users u ON u.id = ar.claimed_by AND lower(u.email) = lower(ar.email)
    WHERE ar.claimed_by = p_user AND ar.used_at IS NULL
    ORDER BY ar.claimed_at DESC
    LIMIT 1
    FOR UPDATE OF ar;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    INSERT INTO public.users (id, email, full_name, role, orchard_id, is_active)
    VALUES (p_user, v_inv.email, v_inv.full_name, v_inv.assigned_role, v_inv.orchard_id, true);
    UPDATE public.allowed_registrations SET used_at = now() WHERE id = v_inv.id AND used_at IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.create_invited_profile(uuid) FROM PUBLIC, anon, authenticated;

-- 5) Alta con enlace: la cuenta gasta el token y nace con su perfil ----------------
CREATE OR REPLACE FUNCTION public.claim_invitation_on_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE public.allowed_registrations ar
    SET claimed_by = NEW.id, claimed_at = now()
    WHERE ar.token_hash = public.invite_token_hash(NEW.raw_user_meta_data ->> 'invite_token')
      AND ar.claimed_at IS NULL AND ar.used_at IS NULL
      AND (ar.expires_at IS NULL OR ar.expires_at > now())
      AND lower(ar.email) = lower(NEW.email);
    IF NOT FOUND THEN
        RAISE EXCEPTION 'This invitation link is not valid for this account' USING ERRCODE = '42501';
    END IF;
    NEW.raw_user_meta_data := NEW.raw_user_meta_data - 'invite_token';
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_profile_on_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Si el perfil falla la cuenta se queda con la invitación gastada, y
    -- complete_registration() lo vuelve a intentar al entrar
    BEGIN
        PERFORM public.create_invited_profile(NEW.id);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'Profile not created at sign-up (%), it will be retried at sign-in: %', SQLSTATE, SQLERRM;
    END;
    RETURN NULL;
END;
$$;

-- GoTrue copia los metadatos del alta en la identidad y de ahí otra vez a la cuenta
CREATE OR REPLACE FUNCTION public.strip_invite_token()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_TABLE_NAME = 'identities' THEN
        NEW.identity_data := NEW.identity_data - 'invite_token';
    ELSE
        NEW.raw_user_meta_data := NEW.raw_user_meta_data - 'invite_token';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_invitation_on_signup() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_profile_on_signup() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.strip_invite_token() FROM PUBLIC, anon, authenticated;

-- CREATE OR REPLACE: postgres no es dueño de estas tablas y no podría hacer DROP
CREATE OR REPLACE TRIGGER trg_claim_invitation_on_signup
    BEFORE INSERT ON auth.users
    FOR EACH ROW WHEN (NEW.raw_user_meta_data ? 'invite_token')
    EXECUTE FUNCTION public.claim_invitation_on_signup();
CREATE OR REPLACE TRIGGER trg_create_profile_on_signup
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.create_profile_on_signup();
CREATE OR REPLACE TRIGGER trg_strip_invite_token
    BEFORE UPDATE OF raw_user_meta_data ON auth.users
    FOR EACH ROW WHEN (NEW.raw_user_meta_data ? 'invite_token')
    EXECUTE FUNCTION public.strip_invite_token();
CREATE OR REPLACE TRIGGER trg_strip_invite_token
    BEFORE INSERT OR UPDATE OF identity_data ON auth.identities
    FOR EACH ROW WHEN (NEW.identity_data ? 'invite_token')
    EXECUTE FUNCTION public.strip_invite_token();

-- 6) Terminar un alta a medias, al entrar -----------------------------------------
-- Responde: ready | no_invitation | used | expired | other_email | email_not_verified
CREATE OR REPLACE FUNCTION public.complete_registration(p_token text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_email text;
    v_confirmed boolean;
    v_inv RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM public.users WHERE id = v_uid) THEN
        RETURN 'ready';
    END IF;
    SELECT email, email_confirmed_at IS NOT NULL INTO v_email, v_confirmed FROM auth.users WHERE id = v_uid;
    IF v_email IS NULL THEN
        RETURN 'no_invitation';
    END IF;
    IF NOT v_confirmed THEN
        RETURN 'email_not_verified';
    END IF;

    -- Esta cuenta aún no gastó ninguna invitación: hace falta el enlace
    IF NOT EXISTS (SELECT 1 FROM public.allowed_registrations WHERE claimed_by = v_uid AND used_at IS NULL) THEN
        SELECT ar.id, ar.email, ar.used_at, ar.claimed_at, ar.expires_at INTO v_inv
        FROM public.allowed_registrations ar
        WHERE ar.token_hash = public.invite_token_hash(p_token)
        FOR UPDATE;
        IF NOT FOUND THEN
            RETURN 'no_invitation';
        ELSIF v_inv.used_at IS NOT NULL OR v_inv.claimed_at IS NOT NULL THEN
            RETURN 'used';
        ELSIF v_inv.expires_at <= now() THEN
            RETURN 'expired';
        ELSIF lower(v_inv.email) IS DISTINCT FROM lower(v_email) THEN
            RETURN 'other_email';
        END IF;
        UPDATE public.allowed_registrations SET claimed_by = v_uid, claimed_at = now() WHERE id = v_inv.id;
    END IF;

    PERFORM public.create_invited_profile(v_uid);
    IF EXISTS (SELECT 1 FROM public.users WHERE id = v_uid) THEN
        RETURN 'ready';
    END IF;
    RETURN 'no_invitation';
END;
$$;
REVOKE ALL ON FUNCTION public.complete_registration(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_registration(text) TO authenticated;

-- 7) Escribir el perfil propio: igual que 20261224035000 salvo que la invitación
--    tiene que haberla gastado ESTA cuenta (antes bastaba con que el email fuera el mismo)
CREATE OR REPLACE FUNCTION public.guard_user_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_my_role text;
    v_my_orchard uuid;
    v_reg RECORD;
    v_basic text[] := ARRAY['team_leader', 'runner', 'qc_inspector', 'logistics'];
    -- Roles que trabajan para la empresa entera y cambian de huerto en la app
    v_switchers text[] := ARRAY['manager', 'hr_admin', 'payroll_admin'];
BEGIN
    -- Funciones del servidor (clave de servicio) y SQL directo: sin límites
    IF v_uid IS NULL THEN
        RETURN NEW;
    END IF;

    -- Solo cuentas activas (y con 2FA si su rol lo exige) tienen rol aquí
    SELECT role, orchard_id INTO v_my_role, v_my_orchard FROM public.users
    WHERE id = v_uid AND is_active AND public.mfa_satisfied();
    -- Sin fila activa: rol vacío, nunca NULL (NOT (NULL) no lanzaría la excepción)
    v_my_role := COALESCE(v_my_role, '');

    IF v_my_role = 'admin' THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        -- Alta propia: la invitación que gastó esta cuenta con su enlace, sin usar aún
        IF NEW.id IS DISTINCT FROM v_uid THEN
            RAISE EXCEPTION 'Cannot create other users' USING ERRCODE = '42501';
        END IF;
        SELECT * INTO v_reg FROM public.allowed_registrations ar
        WHERE lower(ar.email) = lower((SELECT email FROM auth.users WHERE id = v_uid))
          AND ar.claimed_by = v_uid
          AND ar.used_at IS NULL
          -- Caducada al gastarla: ya no vale (RRHH / admin la reenvía)
          AND (ar.expires_at IS NULL OR ar.expires_at > ar.claimed_at)
        ORDER BY ar.claimed_at DESC
        LIMIT 1;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'No invitation for this account' USING ERRCODE = '42501';
        END IF;
        IF NEW.role IS DISTINCT FROM COALESCE(v_reg.role, v_reg.assigned_role) THEN
            RAISE EXCEPTION 'Role does not match the invitation' USING ERRCODE = '42501';
        END IF;
        IF v_reg.orchard_id IS NOT NULL AND NEW.orchard_id IS DISTINCT FROM v_reg.orchard_id THEN
            RAISE EXCEPTION 'Orchard does not match the invitation' USING ERRCODE = '42501';
        END IF;
        UPDATE public.allowed_registrations SET used_at = now() WHERE id = v_reg.id;
        -- El email del perfil es el de la cuenta, no el que mande el cliente
        NEW.email := (SELECT email FROM auth.users WHERE id = v_uid);
        RETURN NEW;
    END IF;

    -- UPDATE
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.email IS DISTINCT FROM OLD.email THEN
        RAISE EXCEPTION 'Cannot change user id or email' USING ERRCODE = '42501';
    END IF;

    IF NEW.role IS DISTINCT FROM OLD.role THEN
        RAISE EXCEPTION 'Only an admin can change roles' USING ERRCODE = '42501';
    END IF;

    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
        -- Como manage-admin: la cuenta de un admin solo la toca otro admin
        IF OLD.role = 'admin' THEN
            RAISE EXCEPTION 'Only an admin can activate or deactivate an admin' USING ERRCODE = '42501';
        END IF;
        -- RRHH; o un manager reactivando a personal de campo al vincularlo
        IF NOT (
            v_my_role = 'hr_admin'
            OR (v_my_role = 'manager' AND OLD.role = ANY (v_basic) AND NEW.is_active)
        ) THEN
            RAISE EXCEPTION 'Not allowed to change active status' USING ERRCODE = '42501';
        END IF;
    END IF;

    IF NEW.orchard_id IS DISTINCT FROM OLD.orchard_id THEN
        -- Uno mismo si es rol de empresa/oficina; RRHH; o un manager vinculando
        -- personal de campo a su huerto o desvinculándolo
        IF NOT (
            (OLD.id = v_uid AND v_my_role = ANY (v_switchers))
            OR v_my_role = 'hr_admin'
            OR (v_my_role = 'manager' AND OLD.role = ANY (v_basic)
                -- Manager sin huerto: NULL no es permiso
                AND (NEW.orchard_id IS NULL OR COALESCE(NEW.orchard_id = v_my_orchard, false)))
        ) THEN
            RAISE EXCEPTION 'Not allowed to change this user''s orchard' USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;
