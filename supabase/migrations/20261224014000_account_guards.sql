-- =============================================================================
-- Cuentas de admin y email del perfil
--
-- 1) guard_user_changes (igual que en 20261023040000 salvo dos cosas):
--    · RRHH podía dar de baja a un admin (ban y sesiones cerradas) y reactivar a
--      uno despedido. Activar o desactivar a un admin es solo de otro admin.
--    · en el alta con invitación, el email del perfil es el de la cuenta: antes
--      se podía aparecer en las listas con el email de otra persona.
-- 2) trg_keep_an_active_admin: siempre queda al menos un admin activo, lo pida
--    quien lo pida (también la clave de servicio). Sin él nadie puede cambiar
--    roles ni crear huertos. Vaciar la tabla entera (reinicio de la demo) sí se
--    puede.
-- =============================================================================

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
        -- Alta propia: tiene que coincidir con una invitación sin usar
        IF NEW.id IS DISTINCT FROM v_uid THEN
            RAISE EXCEPTION 'Cannot create other users' USING ERRCODE = '42501';
        END IF;
        SELECT * INTO v_reg FROM public.allowed_registrations ar
        WHERE lower(ar.email) = lower((SELECT email FROM auth.users WHERE id = v_uid))
          AND ar.used_at IS NULL
          -- Invitación caducada: ya no vale (RRHH / admin la reenvía)
          AND (ar.expires_at IS NULL OR ar.expires_at > now())
        ORDER BY ar.created_at DESC
        LIMIT 1;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'No invitation for this email' USING ERRCODE = '42501';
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
                AND (NEW.orchard_id IS NULL OR NEW.orchard_id = v_my_orchard))
        ) THEN
            RAISE EXCEPTION 'Not allowed to change this user''s orchard' USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.keep_an_active_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.role = 'admin' AND NEW.is_active THEN
        RETURN NULL;
    END IF;
    -- Dos admins que se dan de baja el uno al otro a la vez: de uno en uno
    PERFORM pg_advisory_xact_lock(hashtext('public.users:active_admin'));
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE role = 'admin' AND is_active)
       AND EXISTS (SELECT 1 FROM public.users) THEN
        RAISE EXCEPTION 'LAST_ADMIN: there must always be at least one active admin. Make someone else an admin first.'
            USING ERRCODE = '42501';
    END IF;
    RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.keep_an_active_admin() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_keep_an_active_admin ON public.users;
CREATE TRIGGER trg_keep_an_active_admin
    AFTER UPDATE OF role, is_active OR DELETE ON public.users
    FOR EACH ROW WHEN (OLD.role = 'admin' AND OLD.is_active)
    EXECUTE FUNCTION public.keep_an_active_admin();
