-- =============================================================================
-- Revisión de hojas de horas: manager sin huerto y motivo de la corrección
--
-- guard_attendance_review, igual que en 20261224010000 salvo dos cosas:
--   · Un manager sin huerto asignado (o que se lo quita: cambiar el suyo está
--     permitido) aprobaba la hoja de cualquier huerto con review_timesheet:
--     «orchard_id = NULL» no es falso sino NULL y la comprobación no saltaba. El
--     guard corre también dentro de esa función: queda cubierto por las dos vías.
--   · El motivo de una corrección se podía reescribir dejando la firma de otro.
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

    -- Firma y motivo van juntos: sin una firma nueva, los dos se quedan como estaban
    IF NEW.corrected_at IS NOT NULL AND NEW.corrected_by IS NOT NULL
       AND (NEW.corrected_at IS DISTINCT FROM OLD.corrected_at OR NEW.corrected_by IS DISTINCT FROM OLD.corrected_by) THEN
        NEW.corrected_at := now();
        NEW.corrected_by := v_uid;
    ELSE
        NEW.corrected_at := OLD.corrected_at;
        NEW.corrected_by := OLD.corrected_by;
        NEW.correction_reason := OLD.correction_reason;
    END IF;

    v_approval_changed := NEW.verified_by IS DISTINCT FROM OLD.verified_by
                       OR NEW.verified_at IS DISTINCT FROM OLD.verified_at;
    v_rejection_changed := NEW.rejected_by IS DISTINCT FROM OLD.rejected_by
                        OR NEW.rejected_at IS DISTINCT FROM OLD.rejected_at
                        OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason;
    IF NOT v_approval_changed AND NOT v_rejection_changed THEN
        RETURN NEW;
    END IF;

    -- Mismas reglas que review_timesheet. COALESCE: con un manager sin huerto la
    -- comparación da NULL, y NOT (NULL) no lanza la excepción
    IF NOT (
        public.is_role(ARRAY['admin', 'payroll_admin'])
        OR (public.is_role(ARRAY['manager']) AND COALESCE(OLD.orchard_id = public.get_my_orchard_id(), false))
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
