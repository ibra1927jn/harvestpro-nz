-- =============================================================================
-- Dar de baja a una persona de campo cierra también su cuenta
--
-- RRHH marca la baja en la lista de personal, que escribe pickers.status. El
-- bloqueo de la cuenta (ban y sesiones cerradas) cuelga de users.is_active, así
-- que un runner o team leader despedido seguía entrando, escaneando y cambiando
-- horas. Faltaba el sentido pickers → users (users → pickers ya lo hace
-- sync_person_from_user).
--
-- Sin bucles: lo que cambia sync_person_from_user en pickers llega con
-- pg_trigger_depth() > 1 y no vuelve a tocar la cuenta. Por eso desvincular a
-- alguien de un huerto o pasarlo a oficina no cierra su cuenta.
--
-- Quién puede lo siguen decidiendo las reglas de users (guard_user_changes):
-- cerrar cuentas es de RRHH y admin; un manager solo reactiva personal de campo.
-- =============================================================================

-- 1) Fichar no cambia la situación laboral ------------------------------------
-- Estas dos funciones antiguas (solo servidor, sin uso en la app) ponían a la
-- persona 'active' al entrar y 'inactive' al salir. Con el trigger de abajo una
-- salida cerraría la cuenta. Igual que antes salvo eso.
CREATE OR REPLACE FUNCTION public.check_in_picker(p_picker_id uuid, p_orchard_id uuid, p_verified_by uuid DEFAULT NULL::uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_today DATE := (NOW() AT TIME ZONE 'Pacific/Auckland')::DATE;
    v_now   TIMESTAMPTZ := NOW();
    v_existing RECORD;
    v_new RECORD;
BEGIN
    -- Buscar si ya existe registro de asistencia hoy
    SELECT id INTO v_existing
    FROM daily_attendance
    WHERE picker_id  = p_picker_id
      AND orchard_id = p_orchard_id
      AND date       = v_today
    LIMIT 1;

    IF v_existing.id IS NOT NULL THEN
        RETURN json_build_object(
            'picker_id', p_picker_id,
            'status',    'present',
            'id',        v_existing.id
        );
    END IF;

    -- Insertar nuevo registro de asistencia
    INSERT INTO daily_attendance (picker_id, orchard_id, date, check_in, status, recorded_by)
    VALUES (p_picker_id, p_orchard_id, v_today, v_now, 'present', p_verified_by)
    RETURNING * INTO v_new;

    RETURN json_build_object(
        'picker_id', p_picker_id,
        'status',    'present',
        'id',        v_new.id
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.check_out_picker(p_attendance_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_now    TIMESTAMPTZ := NOW();
    v_record RECORD;
    v_hours  NUMERIC;
BEGIN
    SELECT * INTO v_record
    FROM daily_attendance
    WHERE id = p_attendance_id;

    IF v_record IS NULL THEN
        RAISE EXCEPTION 'Attendance record not found: %', p_attendance_id;
    END IF;

    -- Calcular horas solo si existe check_in
    IF v_record.check_in IS NOT NULL THEN
        v_hours := ROUND(EXTRACT(EPOCH FROM (v_now - v_record.check_in)) / 3600.0, 2);
        v_hours := GREATEST(v_hours, 0);
    END IF;

    UPDATE daily_attendance
    SET check_out    = v_now,
        status       = 'present',
        hours_worked = v_hours
    WHERE id = p_attendance_id;

    RETURN json_build_object(
        'id',          p_attendance_id,
        'picker_id',   v_record.picker_id,
        'check_out',   v_now,
        'hours_worked', v_hours
    );
END;
$$;

-- 2) Fecha de la baja siempre puesta ------------------------------------------
-- La pantalla solo escribe el estado. La fecha hace falta para saber qué
-- fichajes son anteriores a la baja.
CREATE OR REPLACE FUNCTION public.set_picker_archived_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.status IS NULL OR NEW.status NOT IN ('inactive', 'archived') THEN
        NEW.archived_at := NULL;
    ELSIF TG_OP = 'UPDATE' AND COALESCE(OLD.status, 'active') NOT IN ('inactive', 'archived')
          AND NEW.archived_at IS NOT DISTINCT FROM OLD.archived_at THEN
        NEW.archived_at := now();
    ELSE
        NEW.archived_at := COALESCE(NEW.archived_at, now());
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_picker_archived_at() FROM PUBLIC, anon, authenticated;

-- Bajas antiguas sin fecha: la del último cambio de la ficha
UPDATE public.pickers SET archived_at = COALESCE(updated_at, created_at, now())
WHERE status IN ('inactive', 'archived') AND archived_at IS NULL;

DROP TRIGGER IF EXISTS trg_pickers_archived_at ON public.pickers;
CREATE TRIGGER trg_pickers_archived_at
    BEFORE INSERT OR UPDATE OF status, archived_at ON public.pickers
    FOR EACH ROW EXECUTE FUNCTION public.set_picker_archived_at();

-- 3) Baja / alta de la persona → cuenta ---------------------------------------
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

    -- Sin fila en users es un recolector sin cuenta: nada que cerrar
    UPDATE public.users SET is_active = v_active
    WHERE id = NEW.id AND is_active IS DISTINCT FROM v_active;

    -- Al reactivar una cuenta sin huerto (o de oficina), sync_person_from_user
    -- archiva a la persona: se respeta lo que acaba de poner RRHH
    IF FOUND AND v_active THEN
        UPDATE public.pickers SET status = NEW.status WHERE id = NEW.id AND status IS DISTINCT FROM NEW.status;
    END IF;
    RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.sync_account_from_person() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.sync_account_from_person() IS
    'Terminating (inactive/archived/deleted) or bringing back a person in pickers does the same to their login account, whatever the route.';

DROP TRIGGER IF EXISTS trg_sync_account_from_person ON public.pickers;
CREATE TRIGGER trg_sync_account_from_person
    AFTER UPDATE OF status, deleted_at ON public.pickers
    FOR EACH ROW EXECUTE FUNCTION public.sync_account_from_person();

-- 4) Quien ya estaba de baja con la cuenta abierta -----------------------------
-- 'inactive' solo lo escribe la baja de RRHH ('archived' puede ser alguien
-- desvinculado de un huerto: no se toca). Un admin se revisa a mano.
UPDATE public.users u SET is_active = false
FROM public.pickers p
WHERE p.id = u.id AND p.status = 'inactive' AND u.is_active AND u.role <> 'admin';
