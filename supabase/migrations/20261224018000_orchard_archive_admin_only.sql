-- =============================================================================
-- Archivar o restaurar un huerto es solo de admin
--
-- La política de orchards deja al manager editar su huerto, también deleted_at.
-- El alta pública de una instalación nueva se abre cuando no queda ningún huerto
-- activo: un manager podía archivar el suyo y crearse una cuenta de admin.
-- El resto de columnas sigue igual. Sin auth.uid() (servidor, SQL) no hay regla.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_orchard_archive()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
       AND NOT public.is_role(ARRAY['admin']) THEN
        RAISE EXCEPTION 'Only an admin can archive or restore an orchard' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guard_orchard_archive() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_orchard_archive ON public.orchards;
CREATE TRIGGER trg_guard_orchard_archive
    BEFORE UPDATE ON public.orchards
    FOR EACH ROW EXECUTE FUNCTION public.guard_orchard_archive();
