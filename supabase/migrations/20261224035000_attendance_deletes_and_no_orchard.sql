-- =============================================================================
-- Borrar horas, cuentas sin huerto y suspendidos (repaso de la vuelta 1)
--
-- 1) Borrar un turno (DELETE o deleted_at) es solo de admin. La política «Manage
--    attendance» es FOR ALL: por REST, un team leader, manager o RRHH borraba un
--    turno ya aprobado y sus horas dejaban de pagarse. Ninguna pantalla borra
--    turnos; se corrigen o se rechazan.
-- 2) presence_today y guard_user_changes: sin huerto asignado, «x = NULL» da NULL
--    y NOT (NULL) no lanza la excepción. Iguales que antes salvo ese COALESCE.
-- 3) sync_account_from_person: pasar a alguien de baja a 'suspended' reabría su
--    cuenta. Solo la reabre volver a 'active'.
-- =============================================================================

-- 1) Borrar horas -------------------------------------------------------------
DROP POLICY IF EXISTS "Only admins delete timesheets" ON public.daily_attendance;
CREATE POLICY "Only admins delete timesheets" ON public.daily_attendance
    AS RESTRICTIVE FOR DELETE TO authenticated
    USING ((SELECT public.is_role(ARRAY['admin'])));

CREATE OR REPLACE FUNCTION public.guard_attendance_soft_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
       AND NOT public.is_role(ARRAY['admin']) THEN
        RAISE EXCEPTION 'Only an admin can delete or restore a timesheet' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guard_attendance_soft_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_attendance_soft_delete ON public.daily_attendance;
CREATE TRIGGER trg_guard_attendance_soft_delete
    BEFORE UPDATE OF deleted_at ON public.daily_attendance
    FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_soft_delete();

-- 2) Sin huerto asignado ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.presence_today(p_orchard_id uuid)
RETURNS TABLE (
    picker_id uuid,
    present boolean,
    since timestamptz,
    on_break boolean,
    on_leave boolean,
    checked_in_today boolean,
    left_at timestamptz,
    elsewhere_orchard_id uuid,
    elsewhere_orchard_name text
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_today date := (now() AT TIME ZONE 'Pacific/Auckland')::date;
BEGIN
    IF auth.uid() IS NULL OR NOT public.is_active_member() OR NOT public.mfa_satisfied() THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    -- COALESCE: sin huerto asignado la comparación da NULL, y NOT (NULL) no lanza la excepción
    IF NOT (COALESCE(p_orchard_id = public.get_my_orchard_id(), false)
            OR public.is_role(ARRAY['admin', 'payroll_admin', 'hr_admin'])) THEN
        RAISE EXCEPTION 'Not allowed to see presence of this orchard' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH shifts AS (
        -- Los de hoy y el turno de noche que empezó ayer y sigue abierto
        SELECT a.picker_id, a.orchard_id, a.check_in, a.check_out, a.break_start, a.break_end
        FROM public.daily_attendance a
        WHERE a.deleted_at IS NULL AND a.check_in IS NOT NULL
          AND (a.date = v_today OR (a.date = v_today - 1 AND a.check_out IS NULL))
    ),
    here AS (
        SELECT s.picker_id,
               bool_or(s.check_out IS NULL) AS is_open,
               max(s.check_in) FILTER (WHERE s.check_out IS NULL) AS open_since,
               bool_or(s.check_out IS NULL AND s.break_start IS NOT NULL AND s.break_start <= now()
                       AND (s.break_end IS NULL OR now() < s.break_end)) AS in_break,
               max(s.check_out) AS last_out
        FROM shifts s
        WHERE s.orchard_id = p_orchard_id
        GROUP BY s.picker_id
    ),
    -- Gente de este huerto: su plantilla o quien ha fichado aquí hoy
    crew AS (
        SELECT p.id FROM public.pickers p
        WHERE p.deleted_at IS NULL AND p.orchard_id = p_orchard_id
        UNION
        SELECT h.picker_id FROM here h
    ),
    away AS (
        SELECT DISTINCT ON (s.picker_id) s.picker_id, s.orchard_id, o.name
        FROM shifts s
        JOIN crew c ON c.id = s.picker_id
        JOIN public.orchards o ON o.id = s.orchard_id
        WHERE s.orchard_id <> p_orchard_id AND s.check_out IS NULL
        ORDER BY s.picker_id, s.check_in DESC
    ),
    leave AS (
        SELECT DISTINCT l.picker_id
        FROM public.leave_requests l
        JOIN crew c ON c.id = l.picker_id
        WHERE l.status = 'approved' AND l.deleted_at IS NULL
          AND v_today BETWEEN l.start_date AND l.end_date
    )
    SELECT p.id,
           COALESCE(h.is_open, false),
           h.open_since,
           COALESCE(h.in_break, false),
           lv.picker_id IS NOT NULL,
           h.picker_id IS NOT NULL,
           CASE WHEN COALESCE(h.is_open, false) THEN NULL ELSE h.last_out END,
           aw.orchard_id,
           aw.name
    FROM public.pickers p
    JOIN crew c ON c.id = p.id
    LEFT JOIN here h ON h.picker_id = p.id
    LEFT JOIN away aw ON aw.picker_id = p.id
    LEFT JOIN leave lv ON lv.picker_id = p.id
    WHERE p.deleted_at IS NULL
      AND (h.picker_id IS NOT NULL OR aw.picker_id IS NOT NULL OR lv.picker_id IS NOT NULL);
END;
$$;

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
                -- Manager sin huerto: NULL no es permiso
                AND (NEW.orchard_id IS NULL OR COALESCE(NEW.orchard_id = v_my_orchard, false)))
        ) THEN
            RAISE EXCEPTION 'Not allowed to change this user''s orchard' USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- 3) De baja a suspendido -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_account_from_person()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_active boolean := COALESCE(NEW.status, 'active') NOT IN ('inactive', 'archived') AND NEW.deleted_at IS NULL;
BEGIN
    IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN
        RETURN NULL;
    END IF;
    -- El cambio viene de la propia cuenta (sync_person_from_user)
    IF pg_trigger_depth() > 1 THEN
        RETURN NULL;
    END IF;

    -- De baja a otro estado que no es 'active' (p. ej. suspendido): sigue cerrada
    IF v_active AND COALESCE(NEW.status, 'active') <> 'active' AND OLD.status IN ('inactive', 'archived') THEN
        RETURN NULL;
    END IF;

    -- Sin fila en users es un recolector sin cuenta: nada que cerrar
    UPDATE public.users SET is_active = v_active
    WHERE id = NEW.id AND is_active IS DISTINCT FROM v_active;

    -- sync_person_from_user archiva a la persona al cerrar la cuenta, y también al
    -- reactivar una sin huerto (o de oficina): manda lo que acaba de poner RRHH
    IF FOUND AND (v_active OR NEW.status IN ('inactive', 'archived')) THEN
        UPDATE public.pickers SET status = NEW.status WHERE id = NEW.id AND status IS DISTINCT FROM NEW.status;
    END IF;
    RETURN NULL;
END;
$$;
