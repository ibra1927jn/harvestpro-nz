-- La variedad de una cubeta (y con ella su precio) sale de la temporada en que se
-- ESCANEÓ. Antes salía de la que estuviera activa al llegar: las cubetas que esperaban
-- señal cuando se cerraba la temporada quedaban sin variedad, o con la de la nueva.

-- Primera vez que se abrió la temporada. NULL = antes de esta migración, o sin abrir
ALTER TABLE public.harvest_seasons ADD COLUMN IF NOT EXISTS activated_at timestamptz;
COMMENT ON COLUMN public.harvest_seasons.activated_at IS 'Primera vez que se activó; NULL = ya lo estaba antes de guardar este dato, o nunca';

CREATE OR REPLACE FUNCTION public.harvest_seasons_activation_time()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
    IF NEW.status = 'active' AND OLD.status = 'planning' THEN
        NEW.activated_at := COALESCE(OLD.activated_at, now());
    ELSE
        NEW.activated_at := OLD.activated_at; -- no se edita a mano
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_harvest_seasons_activation_time ON public.harvest_seasons;
CREATE TRIGGER trg_harvest_seasons_activation_time
    BEFORE UPDATE OF status, activated_at ON public.harvest_seasons
    FOR EACH ROW EXECUTE FUNCTION public.harvest_seasons_activation_time();

-- Igual que en 20261024011000 (con la fila del bloque si viene; si no, por número),
-- salvo de qué temporada es esa fila.
CREATE OR REPLACE FUNCTION public.set_bucket_variety()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_at timestamptz := COALESCE(NEW.scanned_at, now());
    v_day date := (v_at AT TIME ZONE 'Pacific/Auckland')::date;
    v_season uuid;
BEGIN
    IF NEW.variety IS NULL THEN
        IF NEW.block_row_id IS NOT NULL THEN
            SELECT r.variety INTO NEW.variety FROM public.block_rows r WHERE r.id = NEW.block_row_id;
        ELSE
            -- 1º la activa, si ya estaba abierta al escanear; 2º la última que había empezado
            -- (el día del cambio, solo si ya estaba abierta a esa hora); si no, la activa.
            -- end_date no sirve: cerrar en diciembre deja la de enero.
            SELECT s.id INTO v_season
            FROM (
                SELECT h.*, h.status = 'active' AS is_active,
                       h.activated_at IS NULL OR h.activated_at <= v_at AS was_open
                FROM public.harvest_seasons h
                WHERE h.orchard_id = NEW.orchard_id AND h.deleted_at IS NULL AND h.status <> 'planning'
            ) s
            CROSS JOIN LATERAL (SELECT s.start_date < v_day OR (s.start_date = v_day AND s.was_open) AS started) d
            ORDER BY (s.is_active AND s.was_open) DESC, d.started DESC,
                     CASE WHEN d.started THEN s.start_date END DESC NULLS LAST,
                     s.is_active DESC, s.start_date DESC, s.created_at DESC
            LIMIT 1;
            SELECT r.variety INTO NEW.variety
            FROM public.block_rows r
            JOIN public.orchard_blocks b ON b.id = r.block_id AND b.deleted_at IS NULL
            WHERE b.season_id = v_season
              AND b.orchard_id = NEW.orchard_id
              AND r.row_number = NEW.row_number
              AND r.deleted_at IS NULL
            ORDER BY r.id
            LIMIT 1;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.set_bucket_variety() FROM PUBLIC, anon, authenticated;
