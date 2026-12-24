-- =============================================================================
-- check_in_from_other_orchard: "el turno ha cambiado" ya no sale como 40001
--
-- PostgREST anterior a la 16 repite sin parar toda transacción que falla con
-- 40001 (la toma por un choque que se arregla solo). Aquí el turno sigue cambiado
-- en cada intento: la petición no respondía nunca y la conexión seguía dando
-- vueltas aunque el móvil ya se hubiera ido. PT409 responde un 409 a la primera
-- y manage-attendance vuelve a mirar los turnos (isRace, attendance-shifts.ts).
-- El resto de la función es igual que en 20261224031000; los permisos se conservan.
-- =============================================================================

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
        RAISE EXCEPTION 'SHIFT_CHANGED: the open shift changed meanwhile. Try again.' USING ERRCODE = 'PT409';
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
