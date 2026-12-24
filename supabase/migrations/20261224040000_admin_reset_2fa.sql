-- =============================================================================
-- Quitar el 2FA a quien perdió el móvil del autenticador
--
-- La pantalla del código dice «contacta con tu administrador», pero nadie podía
-- hacer nada desde la app: dar de baja y de alta no borra el factor. Esta función
-- lo borra, cierra las sesiones de la persona y lo deja en la auditoría, todo o
-- nada. Al entrar con su contraseña la app le pide configurar el 2FA de nuevo.
--
-- Solo un admin activo con sesión 2FA (aal2), aunque enforce_mfa esté apagado, y
-- nunca sobre su propia cuenta: con la sesión de un admin robada no se puede
-- cambiar su autenticador. RRHH no puede: podría quedarse con una cuenta de admin.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.admin_reset_2fa(p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_factors integer;
    v_sessions integer;
BEGIN
    IF NOT public.is_role(ARRAY['admin']) OR NOT public.mfa_satisfied()
       OR COALESCE(auth.jwt() ->> 'aal', '') <> 'aal2' THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF p_user_id = auth.uid() THEN
        RAISE EXCEPTION 'You cannot reset your own two-factor authentication here' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
        RAISE EXCEPTION 'User not found' USING ERRCODE = 'P0002';
    END IF;

    DELETE FROM auth.mfa_factors WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_factors = ROW_COUNT;
    -- No tenía 2FA: no se le echa de sus dispositivos ni se anota nada
    IF v_factors = 0 THEN
        RETURN 0;
    END IF;

    -- Las sesiones abiertas entraron con el autenticador que ya no vale
    DELETE FROM auth.sessions WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_sessions = ROW_COUNT;

    INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_values)
    VALUES (auth.uid(), 'CUSTOM', 'users', p_user_id, jsonb_build_object(
        'event', 'user_2fa_reset', 'factors_removed', v_factors, 'sessions_closed', v_sessions));
    RETURN v_factors;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_2fa(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_2fa(uuid) TO authenticated;

COMMENT ON FUNCTION public.admin_reset_2fa(uuid) IS
    'Removes the 2FA factors of another person, closes their sessions and writes it to the audit log. Active admin with an aal2 session only. Returns the factors removed (0 = had none).';
