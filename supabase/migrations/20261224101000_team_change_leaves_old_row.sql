-- =============================================================================
-- Quien cambia de equipo sale de la fila activa del equipo anterior
--
-- RRHH mueve a la gente cambiando pickers.team_leader_id, pero la persona seguía
-- dentro de row_assignments.assigned_pickers del equipo anterior: sus cubetas
-- nuevas se apuntaban a esa fila. Se la quita de las filas activas de otros
-- equipos y su fila actual queda sin poner hasta que el equipo nuevo le dé una.
-- Las cubetas, los turnos y las filas terminadas se quedan como están.
-- (Entrar en un equipo sin venir de otro no toca ninguna fila.)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.leave_old_team_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE public.row_assignments
    SET assigned_pickers = array_remove(assigned_pickers, NEW.id)
    WHERE status = 'active' AND deleted_at IS NULL
      AND NEW.id = ANY (assigned_pickers)
      AND team_leader_id IS DISTINCT FROM NEW.team_leader_id;

    IF NEW.current_row IS NOT DISTINCT FROM OLD.current_row THEN
        NEW.current_row := 0;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.leave_old_team_row() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_leave_old_team_row ON public.pickers;
CREATE TRIGGER trg_leave_old_team_row
    BEFORE UPDATE OF team_leader_id ON public.pickers
    FOR EACH ROW
    WHEN (OLD.team_leader_id IS NOT NULL AND NEW.team_leader_id IS DISTINCT FROM OLD.team_leader_id)
    EXECUTE FUNCTION public.leave_old_team_row();
