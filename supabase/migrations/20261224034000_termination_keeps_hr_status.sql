-- =============================================================================
-- La baja de RRHH se queda como 'inactive' también para quien tiene cuenta
--
-- Al cerrar la cuenta (20261224011000), sync_person_from_user pasaba a la persona
-- de 'inactive' a 'archived'. Y 'archived' rechaza cubetas ("Restrict scans of
-- archived pickers"): las que recogió antes de irse y subían tarde desde el móvil
-- de otro se perdían. A un recolector sin cuenta no le pasaba.
--
-- sync_account_from_person, igual que en 20261224011000, pero respeta lo que puso
-- RRHH en los dos sentidos. Quitar de la lista (deleted_at) a alguien que seguía
-- en activo lo deja archivado, como hasta ahora.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.sync_account_from_person()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_active boolean := COALESCE(NEW.status, 'active') NOT IN ('inactive', 'archived') AND NEW.deleted_at IS NULL;
BEGIN
    IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN
        RETURN NULL;
    END IF;
    -- El cambio viene de la propia cuenta (sync_person_from_user)
    IF pg_trigger_depth() > 1 THEN
        RETURN NULL;
    END IF;

    -- Sin fila en users es un recolector sin cuenta: nada que cerrar
    UPDATE public.users SET is_active = v_active
    WHERE id = NEW.id AND is_active IS DISTINCT FROM v_active;

    -- sync_person_from_user archiva a la persona al cerrar la cuenta, y también al
    -- reactivar una sin huerto (o de oficina): manda lo que acaba de poner RRHH
    IF FOUND AND (v_active OR NEW.status IN ('inactive', 'archived')) THEN
        UPDATE public.pickers SET status = NEW.status WHERE id = NEW.id AND status IS DISTINCT FROM NEW.status;
    END IF;
    RETURN NULL;
END;
$$;
