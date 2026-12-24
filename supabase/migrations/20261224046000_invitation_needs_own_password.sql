-- =============================================================================
-- Terminar el alta con el enlace en una cuenta que ya existía
--
-- Sin confirmación de email cualquiera abre una cuenta con el email de otra
-- persona, y le pone su contraseña y su 2FA. No le da nada… hasta que la persona
-- invitada entra desde el correo de «olvidé mi contraseña» y abre su enlace: el
-- perfil se creaba en esa cuenta, a la que la otra persona seguía entrando.
--
-- complete_registration (misma que 20261224045000) añade:
--  * El enlace solo se gasta si la sesión se abrió con contraseña (amr del token).
--    Quien no la sabe la cambia antes, y el cambio cierra las demás sesiones.
--    Si no: 'password_needed', y el enlace sigue valiendo.
--  * Con un enlace bueno se quita el 2FA que tuviera: una cuenta sin perfil no tiene
--    uno legítimo, y con el ajeno la persona no podía ni cambiar la contraseña.
--  * Dos pestañas a la vez: la segunda responde 'ready', no 'used'.
-- Las altas nuevas (el enlace se gasta al crear la cuenta) siguen igual.
-- Responde: ready | no_invitation | used | expired | other_email |
--           email_not_verified | password_needed
-- =============================================================================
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
        -- Otra pestaña lo terminó mientras tanto (el FOR UPDATE la espera)
        IF EXISTS (SELECT 1 FROM public.users WHERE id = v_uid) THEN
            RETURN 'ready';
        ELSIF v_inv.id IS NULL THEN
            RETURN 'no_invitation';
        ELSIF v_inv.used_at IS NOT NULL OR v_inv.claimed_at IS NOT NULL THEN
            RETURN 'used';
        ELSIF v_inv.expires_at <= now() THEN
            RETURN 'expired';
        ELSIF lower(v_inv.email) IS DISTINCT FROM lower(v_email) THEN
            RETURN 'other_email';
        END IF;
        -- El enlace es bueno y es para este email: fuera el 2FA ajeno. Antes de pedir
        -- la contraseña: con 2FA, Auth no deja cambiarla sin su código
        DELETE FROM auth.mfa_factors WHERE user_id = v_uid;
        IF NOT COALESCE(auth.jwt() -> 'amr' @> '[{"method": "password"}]'::jsonb, false) THEN
            RETURN 'password_needed';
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
