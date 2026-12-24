-- =============================================================================
-- El registro público crea UNA empresa, aunque lleguen dos altas a la vez
--
-- provision-orchard miraba si la instalación estaba vacía y luego creaba huerto,
-- perfil de admin y configuración en llamadas sueltas: dos altas a la vez en una
-- instalación vacía salían bien las dos (dos empresas, dos admin). Y si el
-- proceso moría a mitad quedaba un huerto sin admin y el registro ya cerrado.
-- Ahora se mira y se crea en una sola transacción y de una en una.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.create_first_company(
    p_user_id uuid,
    p_email text,
    p_full_name text,
    p_orchard_name text,
    p_location text,
    p_total_rows integer,
    p_piece_rate numeric,
    p_min_wage numeric
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_orchard uuid;
BEGIN
    -- La segunda espera aquí a que la primera termine y entonces ve su huerto
    PERFORM pg_advisory_xact_lock(hashtextextended('create_first_company', 0));
    -- Misma regla que isInstallationSetUp (_shared/installation.ts): también archivados y de baja
    IF EXISTS (SELECT 1 FROM public.orchards) OR EXISTS (SELECT 1 FROM public.users WHERE role = 'admin') THEN
        RAISE EXCEPTION 'INSTALLATION_SET_UP: this installation already has a company' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.orchards (name, location, total_rows)
    VALUES (p_orchard_name, p_location, p_total_rows)
    RETURNING id INTO v_orchard;
    INSERT INTO public.users (id, email, full_name, role, orchard_id, is_active, privacy_consent_at)
    VALUES (p_user_id, p_email, p_full_name, 'admin', v_orchard, true, now());
    INSERT INTO public.harvest_settings (orchard_id, piece_rate, min_wage_rate)
    VALUES (v_orchard, p_piece_rate, p_min_wage);
    RETURN v_orchard;
END;
$$;

-- Solo la Edge Function (el registro no tiene sesión): nadie más puede llamarla
REVOKE ALL ON FUNCTION public.create_first_company(uuid, text, text, text, text, integer, numeric, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_first_company(uuid, text, text, text, text, integer, numeric, numeric) TO service_role;
