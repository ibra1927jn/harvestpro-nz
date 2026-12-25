-- Dos personas dadas de alta a la vez con el mismo ID en mayúsculas y minúsculas
-- («a12» y «A12») entraban las dos: ninguna veía a la otra, aún sin guardar. Ahora la
-- segunda espera a que se guarde la primera, y la ve. Una sola llave para todos los ID:
-- son pocas altas al día, y una importación de cientos gasta una, no cientos.
-- Lo demás, igual que en 20261224080000.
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
    PERFORM pg_advisory_xact_lock(hashtextextended('pickers.picker_id', 0));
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
