-- =============================================================================
-- Quién firma una hoja de horas (daily_attendance)
--
-- review_timesheet comprueba quién puede aprobar o rechazar, pero la política
-- "Manage attendance" deja escribir la fila entera al team leader, al manager y
-- a RRHH. Con un PATCH directo, un team leader aprobaba las horas de su equipo
-- con la firma de nómina, borraba un rechazo o fichaba un turno ya aprobado, y
-- una hoja aprobada se podía mover a otra persona o a otro día sin perder la
-- aprobación.
--
-- 1) trg_attendance_review_guard (solo con sesión de usuario; el servidor, las
--    semillas y el SQL directo no tienen auth.uid() y siguen igual):
--    · fichaje nuevo: sin revisar y sin corregir; recorded_by = quien llama. Se
--      limpia sin error: una app antigua que mande verified_by sigue fichando.
--    · aprobar / rechazar / quitar la revisión: las mismas reglas que
--      review_timesheet, y firma siempre quien llama, con la hora del servidor.
--    · corregir: firma quien llama, ahora; la firma anterior no se borra.
-- 2) clear_timesheet_approval_on_correction: la aprobación también cae si
--    cambia la persona, el día, el huerto, el estado, si se borra o si el turno
--    pasa a necesitar revisión; y aunque se mande otra firma en el mismo UPDATE.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_attendance_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_approval_changed boolean;
    v_rejection_changed boolean;
BEGIN
    IF v_uid IS NULL THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.recorded_by := v_uid;
        NEW.verified_by := NULL;
        NEW.verified_at := NULL;
        NEW.rejected_by := NULL;
        NEW.rejected_at := NULL;
        NEW.rejection_reason := NULL;
        NEW.corrected_by := NULL;
        NEW.corrected_at := NULL;
        NEW.correction_reason := NULL;
        RETURN NEW;
    END IF;

    NEW.recorded_by := OLD.recorded_by;

    IF NEW.corrected_at IS DISTINCT FROM OLD.corrected_at OR NEW.corrected_by IS DISTINCT FROM OLD.corrected_by THEN
        IF NEW.corrected_at IS NULL OR NEW.corrected_by IS NULL THEN
            NEW.corrected_at := OLD.corrected_at;
            NEW.corrected_by := OLD.corrected_by;
        ELSE
            NEW.corrected_at := now();
            NEW.corrected_by := v_uid;
        END IF;
    END IF;

    v_approval_changed := NEW.verified_by IS DISTINCT FROM OLD.verified_by
                       OR NEW.verified_at IS DISTINCT FROM OLD.verified_at;
    v_rejection_changed := NEW.rejected_by IS DISTINCT FROM OLD.rejected_by
                        OR NEW.rejected_at IS DISTINCT FROM OLD.rejected_at
                        OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason;
    IF NOT v_approval_changed AND NOT v_rejection_changed THEN
        RETURN NEW;
    END IF;

    -- Mismas reglas que review_timesheet
    IF NOT (
        public.is_role(ARRAY['admin', 'payroll_admin'])
        OR (public.is_role(ARRAY['manager']) AND OLD.orchard_id = public.get_my_orchard_id())
    ) THEN
        RAISE EXCEPTION 'Not allowed to review this timesheet' USING ERRCODE = '42501';
    END IF;
    IF v_uid IN (OLD.picker_id, NEW.picker_id) AND NOT public.is_role(ARRAY['admin']) THEN
        RAISE EXCEPTION 'Cannot review your own timesheet' USING ERRCODE = '42501';
    END IF;

    IF v_rejection_changed AND (NEW.rejected_by IS NOT NULL OR NEW.rejected_at IS NOT NULL) THEN
        IF COALESCE(char_length(trim(NEW.rejection_reason)), 0) NOT BETWEEN 3 AND 200 THEN
            RAISE EXCEPTION 'REJECTION_REASON: a rejection needs a reason of 3 to 200 characters'
                USING ERRCODE = '22023';
        END IF;
        NEW.rejected_by := v_uid;
        NEW.rejected_at := now();
        NEW.verified_by := NULL;
        NEW.verified_at := NULL;
        RETURN NEW;
    END IF;

    IF v_rejection_changed THEN
        NEW.rejected_by := NULL;
        NEW.rejected_at := NULL;
        NEW.rejection_reason := NULL;
    END IF;
    IF v_approval_changed AND (NEW.verified_by IS NOT NULL OR NEW.verified_at IS NOT NULL) THEN
        IF NEW.check_out IS NULL THEN
            RAISE EXCEPTION 'SHIFT_OPEN: this shift has no check-out yet and cannot be approved'
                USING ERRCODE = '22023';
        END IF;
        NEW.verified_by := v_uid;
        NEW.verified_at := now();
        NEW.rejected_by := NULL;
        NEW.rejected_at := NULL;
        NEW.rejection_reason := NULL;
    ELSIF v_approval_changed THEN
        NEW.verified_by := NULL;
        NEW.verified_at := NULL;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.guard_attendance_review() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.guard_attendance_review() IS
    'With a user session: a new timesheet is born unreviewed and uncorrected; approving or rejecting follows review_timesheet rules and is always signed by the caller with server time.';

-- El nombre va antes de trg_clear_* y trg_require_* (los triggers van por orden
-- alfabético): estos ven ya la firma del servidor.
DROP TRIGGER IF EXISTS trg_attendance_review_guard ON public.daily_attendance;
CREATE TRIGGER trg_attendance_review_guard
    BEFORE INSERT OR UPDATE ON public.daily_attendance
    FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_review();

CREATE OR REPLACE FUNCTION public.clear_timesheet_approval_on_correction()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF (OLD.verified_by IS NOT NULL OR OLD.verified_at IS NOT NULL
        OR NEW.verified_by IS NOT NULL OR NEW.verified_at IS NOT NULL)
       -- Con sesión, corregir y aprobar son dos pasos. El servidor puede
       -- escribir a la vez horas y firma (carga de datos).
       AND (auth.uid() IS NOT NULL
            OR (NEW.verified_by IS NOT DISTINCT FROM OLD.verified_by
                AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at))
       AND (
              NEW.check_in IS DISTINCT FROM OLD.check_in
           OR NEW.check_out IS DISTINCT FROM OLD.check_out
           OR NEW.break_start IS DISTINCT FROM OLD.break_start
           OR NEW.break_minutes IS DISTINCT FROM OLD.break_minutes
           OR NEW.hours_worked IS DISTINCT FROM OLD.hours_worked
           OR NEW.picker_id IS DISTINCT FROM OLD.picker_id
           OR NEW.date IS DISTINCT FROM OLD.date
           OR NEW.orchard_id IS DISTINCT FROM OLD.orchard_id
           OR NEW.status IS DISTINCT FROM OLD.status
           OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
           OR (public.shift_needs_review(NEW.check_in, NEW.check_out, NEW.corrected_at)
               AND NOT public.shift_needs_review(OLD.check_in, OLD.check_out, OLD.corrected_at))
       ) THEN
        NEW.verified_by := NULL;
        NEW.verified_at := NULL;
    END IF;
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.clear_timesheet_approval_on_correction() IS
    'An approval only covers what was reviewed: changing the person, day, orchard, hours, status or deleting the shift sends it back to pending.';
