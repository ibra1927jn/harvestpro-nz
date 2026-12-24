-- Cuándo cambió un bin de estado, con la hora del móvil:
--   · status_at: un cambio hecho sin cobertura llega tarde y no debe pisar otro
--     posterior (la app solo escribe si el suyo es más nuevo);
--   · fill_started_at: cuándo empezó el llenado en curso. Un bin vaciado se
--     vuelve a usar el mismo día y sus cubetas de antes ya no cuentan.
ALTER TABLE public.bins
    ADD COLUMN IF NOT EXISTS status_at timestamptz,
    ADD COLUMN IF NOT EXISTS fill_started_at timestamptz;

COMMENT ON COLUMN public.bins.status_at IS 'Hora del último cambio de estado (la del móvil; nunca futura)';
COMMENT ON COLUMN public.bins.fill_started_at IS 'Inicio del llenado en curso; NULL = cuentan todas sus cubetas';

CREATE OR REPLACE FUNCTION public.bins_state_time()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- Un móvil con el reloj adelantado dejaría bloqueados los cambios siguientes
        NEW.status_at := LEAST(NEW.status_at, now());
        IF NEW.status = 'partial' THEN
            NEW.fill_started_at := COALESCE(NEW.fill_started_at, NEW.status_at);
        END IF;
        NEW.status_at := COALESCE(NEW.status_at, now());
        RETURN NEW;
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status_at IS NOT DISTINCT FROM OLD.status_at THEN
        NEW.status_at := now(); -- la oficina y las versiones que no mandan la hora
    END IF;
    NEW.status_at := LEAST(NEW.status_at, now());
    -- Empieza otro llenado: estaba vacío, o de baja y vuelve a usarse
    IF (OLD.status = 'empty' AND NEW.status IS DISTINCT FROM 'empty')
       OR (OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL) THEN
        NEW.fill_started_at := NEW.status_at;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bins_state_time() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_bins_state_time ON public.bins;
CREATE TRIGGER trg_bins_state_time
    BEFORE INSERT OR UPDATE ON public.bins
    FOR EACH ROW EXECUTE FUNCTION public.bins_state_time();
