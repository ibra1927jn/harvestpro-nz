-- =============================================================================
-- Se aprueba la hoja que se vio, no la que haya en ese momento
--
-- approve-timesheet comparaba la versión (updated_at) antes de llamar a
-- review_timesheet. En un lote la miraba una sola vez, al principio: si alguien
-- corregía una hoja mientras se aprobaban las demás, quedaban aprobadas unas
-- horas que nadie de nómina había visto. Ahora la versión la comprueba
-- review_timesheet con la fila bloqueada: o es la misma, o PT409 y no cambia nada.
--
-- Repetir la misma decisión (se perdió la respuesta y la app reintenta) contesta
-- que está hecha: antes decía que otra persona la había cambiado.
--
-- Es la definición de 20261014001000 + 20261023014000 (SHIFT_OPEN, motivo del
-- rechazo) con esas cosas más: FOR UPDATE y p_expected_updated_at. Sin versión
-- (NULL) se comporta como antes. Todas las reglas y permisos siguen.
-- =============================================================================

-- Un solo candidato: con dos firmas, PostgREST no sabría cuál llamar
DROP FUNCTION IF EXISTS public.review_timesheet(uuid, text, text);

CREATE OR REPLACE FUNCTION public.review_timesheet(
    p_attendance_id uuid,
    p_decision text,
    p_reason text DEFAULT NULL,
    p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS TABLE (id uuid, picker_id uuid, verified_by uuid, rejected_by uuid, rejection_reason text, updated_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_row public.daily_attendance%ROWTYPE;
    v_reason text := NULLIF(trim(p_reason), '');
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
    END IF;
    IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject') THEN
        RAISE EXCEPTION 'decision must be approve or reject' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_row FROM public.daily_attendance a
    WHERE a.id = p_attendance_id AND a.deleted_at IS NULL
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Timesheet not found' USING ERRCODE = 'P0002';
    END IF;

    -- COALESCE: con un manager sin huerto la comparación da NULL
    IF NOT (
        public.is_role(ARRAY['admin', 'payroll_admin'])
        OR (public.is_role(ARRAY['manager']) AND COALESCE(v_row.orchard_id = public.get_my_orchard_id(), false))
    ) THEN
        RAISE EXCEPTION 'Not allowed to review this timesheet' USING ERRCODE = '42501';
    END IF;
    IF v_row.picker_id = v_uid AND NOT public.is_role(ARRAY['admin']) THEN
        RAISE EXCEPTION 'Cannot review your own timesheet' USING ERRCODE = '42501';
    END IF;

    -- Al milisegundo: el móvil y el navegador no guardan los microsegundos
    IF p_expected_updated_at IS NOT NULL
       AND abs(extract(epoch FROM v_row.updated_at - p_expected_updated_at)) >= 0.001 THEN
        -- Reintento: esta misma decisión fue lo último que pasó con la hoja
        IF (p_decision = 'approve' AND v_row.verified_by = v_uid AND v_row.verified_at = v_row.updated_at)
           OR (p_decision = 'reject' AND v_row.rejected_by = v_uid AND v_row.rejected_at = v_row.updated_at
               AND v_row.rejection_reason = v_reason) THEN
            RETURN QUERY SELECT v_row.id, v_row.picker_id, v_row.verified_by, v_row.rejected_by, v_row.rejection_reason, v_row.updated_at;
            RETURN;
        END IF;
        RAISE EXCEPTION 'TIMESHEET_CHANGED: this timesheet has been modified since you loaded it. Refresh and try again.'
            USING ERRCODE = 'PT409';
    END IF;

    -- Un turno sin salida no tiene horas que aprobar (nómina pagaría 0 h o lo
    -- que se corrija después sin que nadie lo revise)
    IF p_decision = 'approve' AND v_row.check_out IS NULL THEN
        RAISE EXCEPTION 'SHIFT_OPEN: this shift has no check-out yet and cannot be approved'
            USING ERRCODE = '22023';
    END IF;
    -- El rechazo vuelve al team leader / manager: tiene que saber qué corregir
    IF p_decision = 'reject' AND (v_reason IS NULL OR char_length(v_reason) < 3 OR char_length(v_reason) > 200) THEN
        RAISE EXCEPTION 'REJECTION_REASON: a rejection needs a reason of 3 to 200 characters'
            USING ERRCODE = '22023';
    END IF;

    IF p_decision = 'approve' THEN
        UPDATE public.daily_attendance a
        SET verified_by = v_uid, verified_at = now(),
            rejected_by = NULL, rejected_at = NULL, rejection_reason = NULL
        WHERE a.id = p_attendance_id;
    ELSE
        UPDATE public.daily_attendance a
        SET verified_by = NULL, verified_at = NULL,
            rejected_by = v_uid, rejected_at = now(), rejection_reason = v_reason
        WHERE a.id = p_attendance_id;
    END IF;

    RETURN QUERY
    SELECT a.id, a.picker_id, a.verified_by, a.rejected_by, a.rejection_reason, a.updated_at
    FROM public.daily_attendance a WHERE a.id = p_attendance_id;
END;
$$;

REVOKE ALL ON FUNCTION public.review_timesheet(uuid, text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_timesheet(uuid, text, text, timestamptz) TO authenticated, service_role;

COMMENT ON FUNCTION public.review_timesheet(uuid, text, text, timestamptz) IS
    'Approve or reject a timesheet as the caller. With p_expected_updated_at only the version the reviewer saw can be reviewed (PT409 if it changed).';
