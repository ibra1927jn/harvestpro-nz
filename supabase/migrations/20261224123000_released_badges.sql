-- =============================================================================
-- Corregir el nombre o el ID (pegatina) de una persona
--
-- Las cubetas que esperan en un móvil sin señal llevan el ID tal como se escaneó. Al
-- corregirlo, o al dárselo a otra persona porque quien lo tenía se fue, el servidor las
-- apuntaba a quien lo tiene ahora (o a nadie). Ahora queda apuntado quién lo tuvo y hasta
-- cuándo, y record-bucket mira de quién era a la hora del escaneo.
-- Lo escribe solo el trigger; lo lee quien ya puede leer a la gente (los ID están ahí).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.picker_released_codes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL,
    picker_id uuid NOT NULL REFERENCES public.pickers(id) ON DELETE CASCADE,
    released_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_picker_released_codes_code ON public.picker_released_codes (code, released_at);
CREATE INDEX IF NOT EXISTS idx_picker_released_codes_picker ON public.picker_released_codes (picker_id);

ALTER TABLE public.picker_released_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.picker_released_codes FROM anon, authenticated;
GRANT SELECT ON public.picker_released_codes TO authenticated;
GRANT ALL ON public.picker_released_codes TO service_role;

DROP POLICY IF EXISTS "Company staff can read who had an ID" ON public.picker_released_codes;
CREATE POLICY "Company staff can read who had an ID" ON public.picker_released_codes
    FOR SELECT TO authenticated
    USING ((SELECT public.is_active_member()));
DROP POLICY IF EXISTS "Require 2FA for privileged roles" ON public.picker_released_codes;
CREATE POLICY "Require 2FA for privileged roles" ON public.picker_released_codes
    AS RESTRICTIVE FOR ALL
    USING ((SELECT public.mfa_satisfied()))
    WITH CHECK ((SELECT public.mfa_satisfied()));

CREATE OR REPLACE FUNCTION public.keep_released_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.picker_released_codes (code, picker_id) VALUES (OLD.picker_id, OLD.id);
    RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.keep_released_code() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_keep_released_code ON public.pickers;
CREATE TRIGGER trg_keep_released_code
    AFTER UPDATE OF picker_id ON public.pickers
    FOR EACH ROW WHEN (NEW.picker_id IS DISTINCT FROM OLD.picker_id)
    EXECUTE FUNCTION public.keep_released_code();

-- Team leaders y runners tienen cuenta: sync_person_from_user copia su nombre a la lista,
-- y el que corregía RRHH volvía al malo con el siguiente cambio de la cuenta (huerto, alta).
-- Solo RRHH y admin: lo que otros cambien en la lista no le cambia la cuenta a nadie.
CREATE OR REPLACE FUNCTION public.sync_account_name_from_person()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF pg_trigger_depth() = 1 AND public.is_role(ARRAY['hr_admin', 'admin']) THEN
        UPDATE public.users SET full_name = NEW.name WHERE id = NEW.id AND full_name IS DISTINCT FROM NEW.name;
    END IF;
    RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.sync_account_name_from_person() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_sync_account_name_from_person ON public.pickers;
CREATE TRIGGER trg_sync_account_name_from_person
    AFTER UPDATE OF name ON public.pickers
    FOR EACH ROW WHEN (NEW.name IS DISTINCT FROM OLD.name)
    EXECUTE FUNCTION public.sync_account_name_from_person();
