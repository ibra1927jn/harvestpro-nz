-- =============================================================================
-- Quien ya estaba de baja al actualizar se queda como lo dejó RRHH
--
-- 20261224011000 cierra la cuenta de quien ya constaba como 'inactive', pero la
-- regla que respeta esa baja llega después (20261224034000): por el camino,
-- sync_person_from_user pasaba a esas personas a 'archived', que rechaza las
-- cubetas que recogieron antes de irse y se suben tarde.
--
-- Solo vuelve a 'inactive' quien pasó de ahí a 'archived' sin que lo hiciera
-- nadie (auditoría sin usuario) y sigue con la cuenta cerrada. Quien fue
-- archivado por una persona, o quitado de la lista, no cambia.
-- =============================================================================

UPDATE public.pickers p SET status = 'inactive'
FROM public.users u
WHERE u.id = p.id
  AND u.is_active IS NOT TRUE
  AND p.status = 'archived'
  AND p.deleted_at IS NULL
  AND EXISTS (
      SELECT 1
      FROM (
          -- El último cambio de estado de esa persona
          SELECT a.user_id, a.old_values->>'status' AS old_status, a.new_values->>'status' AS new_status
          FROM public.audit_logs a
          WHERE a.table_name = 'pickers' AND a.record_id = p.id AND a.action = 'UPDATE'
            AND a.old_values->>'status' IS DISTINCT FROM a.new_values->>'status'
          ORDER BY a.created_at DESC
          LIMIT 1
      ) last
      WHERE last.user_id IS NULL AND last.old_status = 'inactive' AND last.new_status = 'archived'
  );
