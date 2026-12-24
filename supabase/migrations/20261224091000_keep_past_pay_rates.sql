-- =============================================================================
-- Las tarifas por hora recuerdan hasta cuándo valió cada una
--
-- El mínimo por hora de la empresa (harvest_settings.min_wage_rate) y la tarifa de
-- cada contrato (contracts.hourly_rate) no tenían fecha: el pago aplicaba la de HOY
-- a toda la semana sin cerrar. Subir el mínimo el 1 de abril subía los días de marzo,
-- y bajar la tarifa de un contrato un jueves bajaba el lunes ya trabajado.
--
-- Aquí solo se guarda la historia: al cambiar una tarifa, la que había se añade con
-- `until` = el día NZ del cambio (incluido):
--   [{"rate": 28.00, "until": "2027-03-04"}, ...]   (NULL = no ha cambiado nunca)
-- Lo que se paga cada día lo decide el cálculo único (companyMinWageOn y
-- contractRateOn, src/services/harvestMetrics/pay.ts). En la misma fila, para que la
-- lea exactamente quien lee la tarifa (mismo RLS). La escribe solo este trigger: lo
-- que mande el cliente en esa columna se ignora.
--
-- Una tarifa cambiada el mismo día en que se puso (una errata) no deja rastro: no
-- llegó a valer un día entero.
-- =============================================================================

ALTER TABLE public.harvest_settings ADD COLUMN IF NOT EXISTS min_wage_history jsonb;
ALTER TABLE public.contracts ADD COLUMN IF NOT EXISTS hourly_rate_history jsonb;

COMMENT ON COLUMN public.harvest_settings.min_wage_history IS
  'Mínimos por hora anteriores: [{rate, until}], until = día NZ del cambio (incluido). Lo escribe trg_min_wage_history.';
COMMENT ON COLUMN public.contracts.hourly_rate_history IS
  'Tarifas anteriores de este contrato: [{rate, until}], until = día NZ del cambio (incluido). Lo escribe trg_contract_rate_history.';

-- La historia con la tarifa que se acaba de sustituir. p_set_today: la tarifa se puso hoy mismo
CREATE OR REPLACE FUNCTION public.with_past_rate(p_history jsonb, p_old numeric, p_new numeric, p_set_today boolean)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    SELECT CASE
        WHEN p_old IS NULL OR p_new IS NOT DISTINCT FROM p_old OR p_set_today
             OR p_history -> -1 ->> 'until' = t.today THEN p_history
        ELSE COALESCE(p_history, '[]'::jsonb) || jsonb_build_object('rate', p_old, 'until', t.today)
    END
    FROM (SELECT ((now() AT TIME ZONE 'Pacific/Auckland')::date)::text AS today) t;
$$;
REVOKE ALL ON FUNCTION public.with_past_rate(jsonb, numeric, numeric, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.keep_past_min_wage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    NEW.min_wage_history := CASE WHEN TG_OP = 'UPDATE'
        THEN public.with_past_rate(OLD.min_wage_history, OLD.min_wage_rate, NEW.min_wage_rate, false) END;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_past_min_wage() FROM PUBLIC, anon, authenticated;

-- Por orden alfabético va después de trg_keep_min_wage_for_other_roles: ve el valor que se guarda
DROP TRIGGER IF EXISTS trg_min_wage_history ON public.harvest_settings;
CREATE TRIGGER trg_min_wage_history
    BEFORE INSERT OR UPDATE ON public.harvest_settings
    FOR EACH ROW EXECUTE FUNCTION public.keep_past_min_wage();

CREATE OR REPLACE FUNCTION public.keep_past_contract_rate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Un borrador no cuenta para el pago; un contrato dado de alta hoy se corrige sin más
    NEW.hourly_rate_history := CASE WHEN TG_OP = 'UPDATE'
        THEN public.with_past_rate(OLD.hourly_rate_history, OLD.hourly_rate, NEW.hourly_rate,
            OLD.status = 'draft'
            OR (OLD.created_at AT TIME ZONE 'Pacific/Auckland')::date = (now() AT TIME ZONE 'Pacific/Auckland')::date) END;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_past_contract_rate() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_contract_rate_history ON public.contracts;
CREATE TRIGGER trg_contract_rate_history
    BEFORE INSERT OR UPDATE ON public.contracts
    FOR EACH ROW EXECUTE FUNCTION public.keep_past_contract_rate();
