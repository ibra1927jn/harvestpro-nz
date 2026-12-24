-- Al abrir una temporada, las filas asignadas antes de que empiece dejan de valer: la
-- primera mañana las cubetas se apuntaban en la última fila del año pasado.
-- Solo esas: activar por error otra temporada a media jornada y volver atrás no puede
-- borrar las filas de hoy. Y current_row se vacía junto con la asignación: el móvil
-- rehace las asignaciones con current_row cuando el servidor no tiene ninguna.
CREATE OR REPLACE FUNCTION public.harvest_seasons_after_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_from date := LEAST(NEW.start_date, (now() AT TIME ZONE 'Pacific/Auckland')::date);
BEGIN
    IF NEW.status = 'active' AND OLD.status IS DISTINCT FROM 'active' THEN
        PERFORM public.refresh_orchard_row_total(NEW.orchard_id);

        WITH retired AS (
            UPDATE public.row_assignments ra
            SET status = 'moved', ended_at = now()
            WHERE ra.orchard_id = NEW.orchard_id AND ra.status = 'active' AND ra.deleted_at IS NULL
              AND (ra.assigned_at AT TIME ZONE 'Pacific/Auckland')::date < v_from
            RETURNING ra.row_number, ra.team_leader_id, ra.assigned_pickers
        )
        UPDATE public.pickers p
        SET current_row = 0
        FROM retired r
        WHERE p.orchard_id = NEW.orchard_id
          AND p.current_row = r.row_number
          AND (p.team_leader_id = r.team_leader_id OR p.id = ANY (r.assigned_pickers))
          -- La misma fila, vuelta a asignar ya en la temporada nueva
          AND NOT EXISTS (
              SELECT 1 FROM public.row_assignments ok
              WHERE ok.orchard_id = NEW.orchard_id AND ok.status = 'active' AND ok.deleted_at IS NULL
                AND (ok.assigned_at AT TIME ZONE 'Pacific/Auckland')::date >= v_from
                AND ok.row_number = p.current_row
                AND (ok.team_leader_id = p.team_leader_id OR p.id = ANY (ok.assigned_pickers))
          );
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.harvest_seasons_after_status() FROM PUBLIC, anon, authenticated;
