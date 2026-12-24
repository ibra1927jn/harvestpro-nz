-- =============================================================================
-- Un día cerrado solo lo reabre un admin
--
-- Cerrar el día bloquea sus cubetas y fichajes («Only an admin can change its
-- timesheets»), pero la política «Managers close days» deja al manager escribir
-- la fila entera: con una llamada REST lo ponía 'open' (o lo borraba), cambiaba
-- horas y cubetas y lo volvía a cerrar, sin dejar rastro.
--
--   · Fila cerrada: solo un admin la reabre, la borra (también deleted_at) o le
--     cambia huerto o día.
--   · El manager sigue cerrando y volviendo a cerrar (la app hace un upsert).
--     Repetir el cierre actualiza los totales pero no la firma ni la hora: de
--     closed_at depende qué cubetas atrasadas entran.
--   · Al cerrar firma quien llama, con la hora del servidor.
--   · Todo queda en audit_logs (log_audit_trail). Lleva el coste del día: el
--     manager lee solo lo de su huerto, como fichajes, cubetas y precios.
-- Sin auth.uid() (servidor, semillas, SQL directo) no hay regla.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_day_closure()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
    END IF;

    IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.status = 'closed' AND NOT public.is_role(ARRAY['admin']) THEN
        IF TG_OP = 'DELETE'
           OR NEW.status IS DISTINCT FROM 'closed'
           OR NEW.id IS DISTINCT FROM OLD.id
           OR NEW.orchard_id IS DISTINCT FROM OLD.orchard_id
           OR NEW.date IS DISTINCT FROM OLD.date
           OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
            RAISE EXCEPTION 'DAY_CLOSED: day % is closed for this orchard. Only an admin can reopen it.', OLD.date
                USING ERRCODE = '42501';
        END IF;
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    IF NEW.status = 'closed' THEN
        IF TG_OP = 'UPDATE' AND OLD.status = 'closed' THEN
            NEW.closed_by := OLD.closed_by;
            NEW.closed_at := OLD.closed_at;
        ELSE
            NEW.closed_by := v_uid;
            NEW.closed_at := now();
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guard_day_closure() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.guard_day_closure() IS
    'Only an admin can reopen, move or delete a closed day; closing is signed by the caller with server time.';

DROP TRIGGER IF EXISTS trg_guard_day_closure ON public.day_closures;
CREATE TRIGGER trg_guard_day_closure
    BEFORE INSERT OR UPDATE OR DELETE ON public.day_closures
    FOR EACH ROW EXECUTE FUNCTION public.guard_day_closure();

DROP TRIGGER IF EXISTS audit_day_closures ON public.day_closures;
CREATE TRIGGER audit_day_closures
    AFTER INSERT OR UPDATE OR DELETE ON public.day_closures
    FOR EACH ROW EXECUTE FUNCTION public.log_audit_trail();

-- Igual que en 20261027070000 más day_closures en la lista por huerto
DROP POLICY IF EXISTS "Managers and admins read audit logs" ON public.audit_logs;
CREATE POLICY "Managers and admins read audit logs" ON public.audit_logs
    FOR SELECT TO authenticated
    USING (
        (SELECT public.is_role(ARRAY['admin']))
        OR (
            (SELECT public.is_role(ARRAY['manager']))
            AND (
                table_name NOT IN ('daily_attendance', 'bucket_records', 'piece_rates', 'day_closures')
                OR (
                    (new_values IS NOT NULL OR old_values IS NOT NULL)
                    AND (new_values IS NULL OR new_values->>'orchard_id' = (SELECT public.get_my_orchard_id())::text)
                    AND (old_values IS NULL OR old_values->>'orchard_id' = (SELECT public.get_my_orchard_id())::text)
                )
            )
        )
    );
