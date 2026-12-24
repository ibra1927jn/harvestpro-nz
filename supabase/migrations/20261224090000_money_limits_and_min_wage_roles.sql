-- =============================================================================
-- Importes imposibles y quién cambia el salario mínimo de la empresa
--
-- 1) Un precio o una tarifa escritos sin el punto decimal (650 por 6.50, 2550 por
--    25.50) se guardaban y se pagaban. La pantalla ya los rechaza; aquí el mismo
--    tope para cualquier otro camino. NOT VALID: si ya hay una fila así no falla la
--    migración, y se corrige escribiendo un valor posible.
-- 2) La pantalla de ajustes dice que el mínimo por hora solo lo cambian RRHH, nómina
--    o admin, pero cualquier guardado de un manager lo escribía (la app mandaba el
--    valor que tenía abierto). Quien no puede cambiarlo conserva el que había: el
--    resto de lo que guarda entra igual, también desde versiones antiguas de la app.
-- =============================================================================

ALTER TABLE public.piece_rates DROP CONSTRAINT IF EXISTS piece_rates_piece_rate_max;
ALTER TABLE public.piece_rates
    ADD CONSTRAINT piece_rates_piece_rate_max CHECK (piece_rate <= 100) NOT VALID;

ALTER TABLE public.harvest_settings DROP CONSTRAINT IF EXISTS harvest_settings_piece_rate_range;
ALTER TABLE public.harvest_settings
    ADD CONSTRAINT harvest_settings_piece_rate_range CHECK (piece_rate BETWEEN 0 AND 100) NOT VALID;

ALTER TABLE public.harvest_settings DROP CONSTRAINT IF EXISTS harvest_settings_min_wage_max;
ALTER TABLE public.harvest_settings
    ADD CONSTRAINT harvest_settings_min_wage_max CHECK (min_wage_rate <= 200) NOT VALID;

ALTER TABLE public.contracts DROP CONSTRAINT IF EXISTS contracts_hourly_rate_range;
ALTER TABLE public.contracts
    ADD CONSTRAINT contracts_hourly_rate_range CHECK (hourly_rate BETWEEN 0 AND 200) NOT VALID;

CREATE OR REPLACE FUNCTION public.keep_min_wage_for_other_roles()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Sin sesión: Edge Functions (service_role) y migraciones
    IF auth.uid() IS NULL OR public.is_role(ARRAY['admin', 'hr_admin', 'payroll_admin']) THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.min_wage_rate := OLD.min_wage_rate;
    ELSE
        -- Fila nueva: la nómina ya paga a toda la empresa el más alto que haya
        NEW.min_wage_rate := COALESCE((SELECT max(hs.min_wage_rate) FROM public.harvest_settings hs), NEW.min_wage_rate);
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_min_wage_for_other_roles() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_keep_min_wage_for_other_roles ON public.harvest_settings;
CREATE TRIGGER trg_keep_min_wage_for_other_roles
    BEFORE INSERT OR UPDATE ON public.harvest_settings
    FOR EACH ROW EXECUTE FUNCTION public.keep_min_wage_for_other_roles();
