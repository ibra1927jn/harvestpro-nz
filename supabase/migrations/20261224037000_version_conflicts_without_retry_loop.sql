-- =============================================================================
-- "Otra persona lo cambió antes" ya no sale como 40001
--
-- Mismo motivo que 20261224036000: PostgREST anterior a la 16 repite sin parar
-- lo que falla con 40001. Aquí la versión enviada sigue siendo vieja en cada
-- intento, así que una sola petición con la versión atrasada no respondía nunca
-- y dejaba una conexión ocupada. PT409 responde un 409 a la primera.
-- Solo cambia el código de error; el resto es igual.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.bump_version()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF OLD.version IS NOT NULL AND NEW.version IS NOT NULL AND OLD.version <> NEW.version THEN
        RAISE EXCEPTION 'CONFLICT: record modified by another user (expected v%, got v%)', OLD.version, NEW.version
            USING ERRCODE = 'PT409';
    END IF;
    NEW.version = COALESCE(OLD.version, 0) + 1;
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_optimistic_lock()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    -- Solo si el cliente envía updated_at (los cambios internos no lo tocan)
    IF NEW.updated_at IS NOT NULL AND OLD.updated_at IS NOT NULL AND NEW.updated_at <> OLD.updated_at THEN
        RAISE EXCEPTION 'Optimistic lock conflict: record was modified by another user (expected %, got %)', OLD.updated_at, NEW.updated_at
            USING ERRCODE = 'PT409';
    END IF;
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;
