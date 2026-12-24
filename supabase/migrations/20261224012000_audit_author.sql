-- =============================================================================
-- Autor de las entradas de auditoría
--
-- El visor y su CSV muestran al autor por audit_logs.user_email, que escribía el
-- cliente: un runner podía dejar un «manager@… UPDATE daily_attendance» con
-- valores inventados, igual que una entrada de verdad. Y las aprobaciones de
-- horas (_shared/audit.ts) van sin email: salían como «System».
--
-- Entrada escrita directamente con la sesión de un usuario (lo que viene de
-- log_audit_trail llega con pg_trigger_depth() > 1 y ya trae su autor):
--   · created_at = hora del servidor (como hasta ahora);
--   · user_email = el de la cuenta que llama;
--   · action = CUSTOM: INSERT/UPDATE/DELETE quedan para los triggers.
-- user_id no se corrige: lo rechaza la política «Users write own audit entries».
-- Con la clave de servicio, si trae user_id sin email, se completa.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.audit_logs_server_time()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL THEN
        NEW.created_at := now();
        IF pg_trigger_depth() = 1 THEN
            NEW.action := 'CUSTOM';
            NEW.user_email := (SELECT email FROM auth.users WHERE id = auth.uid());
        END IF;
    ELSIF NEW.user_id IS NOT NULL AND NEW.user_email IS NULL THEN
        NEW.user_email := (SELECT email FROM auth.users WHERE id = NEW.user_id);
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.audit_logs_server_time() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.audit_logs_server_time() IS
    'Entries written with a user session get server time, the caller''s own email and action CUSTOM; INSERT/UPDATE/DELETE are reserved for log_audit_trail.';
