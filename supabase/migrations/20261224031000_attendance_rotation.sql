-- =============================================================================
-- Fichajes de quien pasa de un huerto a otro (manage-attendance)
--
-- 1) check_out_provisional: la salida la puso el servidor porque la persona
--    entró en otro sitio, no la fichó nadie. La salida real que llega después
--    (cola de un móvil sin red) la sustituye si es anterior.
-- 2) check_in_from_other_orchard: cierra el turno de A y abre el de B en una
--    transacción. Antes eran dos escrituras: si la entrada en B se rechazaba
--    (día cerrado) el turno de A se quedaba cerrado y nadie estaba fichado.
-- 3) corrected_at: solo lo mueve una corrección de las HORAS. Ver
--    reviewsHours (_shared/attendance-shifts.ts).
-- =============================================================================

ALTER TABLE public.daily_attendance ADD COLUMN IF NOT EXISTS check_out_provisional boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.daily_attendance.check_out_provisional IS
    'The server set this check-out (the person checked in somewhere else); nobody recorded it. A real check-out that arrives later replaces it.';

COMMENT ON COLUMN public.daily_attendance.corrected_at IS
    'Last time somebody corrected or confirmed the hours of this shift. A shift over 14 h is only paid in full when this is not before check_out (shift_needs_review), so noting just the meal break does not move it on a long or open shift.';

-- Solo service_role: el alcance de quien ficha ya lo comprobó manage-attendance
-- (assertCanTouchPicker). Sin sesión (auth.uid() NULL) el trigger de día cerrado
-- no actúa, así que se mira aquí el del huerto de destino.
CREATE OR REPLACE FUNCTION public.check_in_from_other_orchard(
    p_actor uuid,
    p_open_shift_id uuid,
    p_shift_id uuid,
    p_picker_id uuid,
    p_orchard_id uuid,
    p_at timestamptz,
    p_clock_skew_ms bigint DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_day date := (p_at AT TIME ZONE 'Pacific/Auckland')::date;
    v_id uuid;
BEGIN
    IF public.is_attendance_day_closed(p_orchard_id, v_day)
       AND NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_actor AND role = 'admin') THEN
        RAISE EXCEPTION 'DAY_CLOSED: day % is closed for this orchard. Only an admin can change its timesheets.', v_day
            USING ERRCODE = 'P0001';
    END IF;

    -- El tiempo de viaje entre huertos no se paga
    UPDATE public.daily_attendance
    SET check_out = p_at,
        check_out_provisional = true,
        notes = 'Auto-closed: checked in at another orchard. Review check-out time.'
    WHERE id = p_open_shift_id AND picker_id = p_picker_id
      AND check_out IS NULL AND deleted_at IS NULL AND (check_in IS NULL OR check_in < p_at);
    IF NOT FOUND THEN
        RAISE EXCEPTION 'SHIFT_CHANGED: the open shift changed meanwhile. Try again.' USING ERRCODE = '40001';
    END IF;

    INSERT INTO public.daily_attendance (id, picker_id, orchard_id, date, check_in, check_in_clock_skew_ms, status, recorded_by)
    VALUES (COALESCE(p_shift_id, gen_random_uuid()), p_picker_id, p_orchard_id, v_day, p_at, p_clock_skew_ms, 'present', p_actor)
    RETURNING id INTO v_id;

    INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_values)
    VALUES (p_actor, 'CUSTOM', 'daily_attendance', p_open_shift_id, jsonb_build_object(
        'event', 'shift_auto_closed', 'check_out', p_at, 'moved_to_orchard', p_orchard_id, 'next_shift', v_id));
    RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.check_in_from_other_orchard(uuid, uuid, uuid, uuid, uuid, timestamptz, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_in_from_other_orchard(uuid, uuid, uuid, uuid, uuid, timestamptz, bigint) TO service_role;
