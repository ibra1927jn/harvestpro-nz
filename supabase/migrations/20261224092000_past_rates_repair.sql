-- =============================================================================
-- Tarifas anteriores: lo que no debe recordarse, cómo se arregla y quién las borra
-- (repaso de 20261224090000 y 20261224091000)
--
-- 1) Una tarifa imposible guardada antes del tope (2550 por 25.50) quedaba en la
--    historia al corregirla, y los días ya trabajados de la semana abierta se pagaban
--    a 2550 la hora. Por encima del tope (200) nunca valió: no deja rastro.
-- 2) Una errata que sí cabía (32.95 por 23.95) y se corrige otro día se queda como la
--    que valía esos días. En un contrato se arregla terminándolo y creando otro; en el
--    mínimo de la empresa no había manera: los triggers pisaban la columna también sin
--    sesión. Ahora, sin sesión (SQL o service_role), se puede corregir a mano, y una
--    fila copiada conserva lo que traía. Desde una sesión sigue sin poder tocarse.
-- 3) «Manage settings» es FOR ALL: un manager podía borrar los ajustes de su huerto y
--    volver a darlos de alta con otro mínimo, sin los anteriores. Ninguna pantalla los
--    borra: solo admin.
-- =============================================================================

-- Igual que antes salvo el tope
CREATE OR REPLACE FUNCTION public.with_past_rate(p_history jsonb, p_old numeric, p_new numeric, p_set_today boolean)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    SELECT CASE
        WHEN p_old IS NULL OR p_new IS NOT DISTINCT FROM p_old OR p_set_today OR p_old > 200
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
    -- Sin sesión, la historia que llega escrita a propósito es la que vale
    IF auth.uid() IS NULL AND (TG_OP = 'INSERT' OR NEW.min_wage_history IS DISTINCT FROM OLD.min_wage_history) THEN
        RETURN NEW;
    END IF;
    NEW.min_wage_history := CASE WHEN TG_OP = 'UPDATE'
        THEN public.with_past_rate(OLD.min_wage_history, OLD.min_wage_rate, NEW.min_wage_rate, false) END;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_past_min_wage() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.keep_past_contract_rate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL AND (TG_OP = 'INSERT' OR NEW.hourly_rate_history IS DISTINCT FROM OLD.hourly_rate_history) THEN
        RETURN NEW;
    END IF;
    -- Un borrador no cuenta para el pago; un contrato dado de alta hoy se corrige sin más
    NEW.hourly_rate_history := CASE WHEN TG_OP = 'UPDATE'
        THEN public.with_past_rate(OLD.hourly_rate_history, OLD.hourly_rate, NEW.hourly_rate,
            OLD.status = 'draft'
            OR (OLD.created_at AT TIME ZONE 'Pacific/Auckland')::date = (now() AT TIME ZONE 'Pacific/Auckland')::date) END;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_past_contract_rate() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Only admins delete settings" ON public.harvest_settings;
CREATE POLICY "Only admins delete settings" ON public.harvest_settings
    AS RESTRICTIVE FOR DELETE TO authenticated
    USING ((SELECT public.is_role(ARRAY['admin'])));
