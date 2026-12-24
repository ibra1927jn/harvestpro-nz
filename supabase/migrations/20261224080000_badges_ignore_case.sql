-- Dos personas no pueden tener el mismo ID cambiando solo mayúsculas o espacios
-- («a12» y «A12»): con la pegatina rota el código se escribe a mano, y la cubeta
-- acababa en la otra persona. La clave única ya para el ID exacto; esto, los gemelos.
-- Los que ya hubiera se quedan como están (se avisa al escanear) y se pueden editar.
CREATE INDEX IF NOT EXISTS idx_pickers_code_nocase ON public.pickers (lower(btrim(picker_id)));

-- SECURITY DEFINER: el ID es único en toda la empresa y cada uno solo ve su huerto.
-- Como la clave única, solo dice que está cogido, no de quién es.
CREATE OR REPLACE FUNCTION public.refuse_badge_twin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.picker_id IS NOT DISTINCT FROM OLD.picker_id THEN
        RETURN NEW;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.pickers p
        WHERE lower(btrim(p.picker_id)) = lower(btrim(NEW.picker_id))
          AND p.picker_id <> NEW.picker_id -- el mismo exacto: la clave única (y ON CONFLICT)
          AND p.id <> NEW.id
    ) THEN
        RAISE EXCEPTION 'duplicate ID: % differs from an existing one only in capitals or spaces', NEW.picker_id
            USING ERRCODE = '23505', CONSTRAINT = 'pickers_picker_id_key';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.refuse_badge_twin() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_refuse_badge_twin ON public.pickers;
CREATE TRIGGER trg_refuse_badge_twin
    BEFORE INSERT OR UPDATE OF picker_id ON public.pickers
    FOR EACH ROW EXECUTE FUNCTION public.refuse_badge_twin();
