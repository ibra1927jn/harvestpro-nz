-- Cuándo se hizo una inspección de calidad, con la hora del móvil. Una hecha sin
-- cobertura a las 3 de la tarde y enviada a la mañana siguiente salía en las cifras
-- y en el historial del día siguiente. created_at sigue diciendo cuándo llegó.
ALTER TABLE public.qc_inspections ADD COLUMN IF NOT EXISTS inspected_at timestamptz;
UPDATE public.qc_inspections SET inspected_at = COALESCE(created_at, now()) WHERE inspected_at IS NULL;
ALTER TABLE public.qc_inspections
    ALTER COLUMN inspected_at SET DEFAULT now(),
    ALTER COLUMN inspected_at SET NOT NULL;
COMMENT ON COLUMN public.qc_inspections.inspected_at IS 'Cuándo se hizo (hora del móvil, nunca futura); created_at es cuándo llegó';

CREATE INDEX IF NOT EXISTS idx_qc_inspections_orchard_inspected ON public.qc_inspections (orchard_id, inspected_at DESC);
CREATE INDEX IF NOT EXISTS idx_qc_inspections_picker_inspected ON public.qc_inspections (picker_id, inspected_at DESC);

CREATE OR REPLACE FUNCTION public.qc_inspection_time()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
    NEW.inspected_at := LEAST(COALESCE(NEW.inspected_at, now()), now());
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_qc_inspection_time ON public.qc_inspections;
CREATE TRIGGER trg_qc_inspection_time
    BEFORE INSERT OR UPDATE OF inspected_at ON public.qc_inspections
    FOR EACH ROW EXECUTE FUNCTION public.qc_inspection_time();
