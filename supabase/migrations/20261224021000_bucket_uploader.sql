-- =============================================================================
-- Cubetas: ni del futuro ni sin saber quién las subió
--
-- Por REST directo se podía guardar una cubeta con hora futura (record-bucket ya
-- lo rechaza) y poner a otra persona en scanned_by. Con sesión de usuario:
--   · scanned_at no puede ir más de 10 minutos por delante del servidor
--     (record-bucket corta en 5: ninguna de las suyas llega a este límite). Al
--     cambiar una fila solo se mira si cambia la hora: las viejas se corrigen.
--   · uploaded_by es quien llama, lo pone la BD y no se cambia después.
--     scanned_by se guarda tal como llega: un dispositivo compartido puede subir
--     escaneos hechos por otra cuenta. NULL = fila anterior o del servidor.
-- Escanearse a uno mismo sigue permitido (decisión pendiente del negocio).
-- =============================================================================

ALTER TABLE public.bucket_records
    ADD COLUMN IF NOT EXISTS uploaded_by uuid REFERENCES public.users(id);
COMMENT ON COLUMN public.bucket_records.uploaded_by IS
    'Session that sent the row, set by the database. scanned_by is what the device reported.';

CREATE OR REPLACE FUNCTION public.set_bucket_uploader()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT' THEN
        NEW.uploaded_by := auth.uid();
    ELSE
        NEW.uploaded_by := OLD.uploaded_by;
    END IF;
    IF NEW.scanned_at > now() + interval '10 minutes'
       AND (TG_OP = 'INSERT' OR NEW.scanned_at IS DISTINCT FROM OLD.scanned_at) THEN
        RAISE EXCEPTION 'SCAN_IN_FUTURE: the scan time is ahead of the server clock' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_bucket_uploader() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_set_bucket_uploader ON public.bucket_records;
CREATE TRIGGER trg_set_bucket_uploader
    BEFORE INSERT OR UPDATE ON public.bucket_records
    FOR EACH ROW EXECUTE FUNCTION public.set_bucket_uploader();
