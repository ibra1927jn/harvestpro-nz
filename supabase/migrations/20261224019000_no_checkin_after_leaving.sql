-- =============================================================================
-- No se ficha a quien ya está de baja
--
-- Las cubetas de una persona archivada se rechazan («Restrict scans of archived
-- pickers»), pero su fichaje entraba, se aprobaba y se pagaba. Política
-- RESTRICTIVE (se suma a las que ya hay) para las altas en daily_attendance:
-- si la persona está de baja (inactive / archived) o borrada, el turno tiene que
-- haber empezado antes de la baja. Así la cola sin conexión de un team leader
-- sigue subiendo lo trabajado antes. archived_at lo pone siempre la BD
-- (20261224011000). La función del servidor lo comprueba por su cuenta: la clave
-- de servicio no pasa por el RLS.
-- =============================================================================

DROP POLICY IF EXISTS "No check-in after the person left" ON public.daily_attendance;
CREATE POLICY "No check-in after the person left" ON public.daily_attendance
    AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK (NOT EXISTS (
        SELECT 1 FROM public.pickers p
        WHERE p.id = daily_attendance.picker_id
          AND (p.deleted_at IS NOT NULL OR p.status IN ('inactive', 'archived'))
          AND (
              -- LEAST ignora los NULL; sin ninguna fecha, no entra nada
              COALESCE(daily_attendance.check_in, now()) >= COALESCE(LEAST(p.archived_at, p.deleted_at), '-infinity'::timestamptz)
              OR daily_attendance.date > (COALESCE(LEAST(p.archived_at, p.deleted_at), '-infinity'::timestamptz)
                                          AT TIME ZONE 'Pacific/Auckland')::date
          )
    ));
