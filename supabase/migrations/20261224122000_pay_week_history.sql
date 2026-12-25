-- =============================================================================
-- Volver a cerrar una semana de pago no borra lo que se pagó la primera vez
--
-- pay_weeks tiene una fila por semana: al reabrir, corregir y cerrar otra vez, la foto
-- nueva pisaba la anterior y audit_logs solo guarda el total de la empresa. Nómina no
-- podía saber cuánto falta por pagar a cada persona. Ahora:
--   · finish_pay_week_close() guarda el cierre que había antes de pisarlo, en la misma
--     función: un corte no puede perderlo;
--   · pay_week_changes() da la diferencia por persona entre un cierre anterior y el de
--     ahora, también de quien solo está en uno de los dos.
-- Quién lo lee: los mismos que pay_weeks (nómina, admin y RRHH, con 2FA). Es la paga de
-- todos y solo la escribe el servidor.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.pay_week_snapshots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    week_start date NOT NULL,
    closed_by uuid,
    closed_at timestamptz,
    snapshot jsonb NOT NULL,
    total_earnings numeric(12,2) NOT NULL DEFAULT 0,
    reopened_by uuid,
    reopened_at timestamptz,
    reopen_reason text,
    replaced_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pay_week_snapshots_week ON public.pay_week_snapshots (week_start, closed_at);

ALTER TABLE public.pay_week_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pay_week_snapshots FROM anon, authenticated;
GRANT SELECT ON public.pay_week_snapshots TO authenticated;
GRANT ALL ON public.pay_week_snapshots TO service_role;

DROP POLICY IF EXISTS "Payroll reads earlier closes of pay weeks" ON public.pay_week_snapshots;
CREATE POLICY "Payroll reads earlier closes of pay weeks" ON public.pay_week_snapshots
    FOR SELECT TO authenticated
    USING ((SELECT public.is_role(ARRAY['admin', 'payroll_admin', 'hr_admin'])));
DROP POLICY IF EXISTS "Require 2FA for privileged roles" ON public.pay_week_snapshots;
CREATE POLICY "Require 2FA for privileged roles" ON public.pay_week_snapshots
    AS RESTRICTIVE FOR ALL
    USING ((SELECT public.mfa_satisfied()))
    WITH CHECK ((SELECT public.mfa_satisfied()));

-- Igual que en 20261224030000, salvo que antes de pisar el cierre anterior lo guarda
CREATE OR REPLACE FUNCTION public.finish_pay_week_close(p_week_start date, p_token uuid, p_user uuid, p_snapshot jsonb, p_total numeric)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public
SET lock_timeout = '10s'
AS $$
DECLARE
    v_id uuid;
BEGIN
    PERFORM pg_advisory_xact_lock(public.pay_week_lock_key(p_week_start));
    DELETE FROM public.pay_week_locks
    WHERE week_start = p_week_start AND token = p_token AND expires_at > clock_timestamp();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'PAY_WEEK_CLOSE_EXPIRED: closing the pay week % took too long and it is open again. Try again.', p_week_start
            USING ERRCODE = '55P03';
    END IF;

    INSERT INTO public.pay_week_snapshots (week_start, closed_by, closed_at, snapshot, total_earnings, reopened_by, reopened_at, reopen_reason)
    SELECT w.week_start, w.closed_by, w.closed_at, w.snapshot, w.total_earnings, w.reopened_by, w.reopened_at, w.reopen_reason
    FROM public.pay_weeks w WHERE w.week_start = p_week_start;

    INSERT INTO public.pay_weeks (week_start, week_end, status, closed_by, closed_at, snapshot, total_earnings, updated_at)
    VALUES (p_week_start, p_week_start + 6, 'closed', p_user, now(), p_snapshot, p_total, now())
    ON CONFLICT (week_start) DO UPDATE
        SET week_end = EXCLUDED.week_end, status = EXCLUDED.status, closed_by = EXCLUDED.closed_by,
            closed_at = EXCLUDED.closed_at, snapshot = EXCLUDED.snapshot,
            total_earnings = EXCLUDED.total_earnings, updated_at = EXCLUDED.updated_at
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.finish_pay_week_close(date, uuid, uuid, jsonb, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_pay_week_close(date, uuid, uuid, jsonb, numeric) TO service_role;

-- Sin SECURITY DEFINER: solo ve algo quien puede leer las dos tablas
CREATE OR REPLACE FUNCTION public.pay_week_changes(p_snapshot_id uuid)
RETURNS TABLE (picker_id uuid, picker_name text, before_total numeric, after_total numeric)
LANGUAGE sql STABLE
SET search_path = public
AS $$
    WITH both_closes AS (
        SELECT s.snapshot AS earlier, w.snapshot AS current
        FROM public.pay_week_snapshots s
        JOIN public.pay_weeks w ON w.week_start = s.week_start AND w.status = 'closed'
        WHERE s.id = p_snapshot_id
    ),
    b AS (SELECT x->>'picker_id' AS id, x->>'picker_name' AS name, round((x->>'total_earnings')::numeric, 2) AS total
          FROM both_closes, jsonb_array_elements(earlier->'picker_breakdown') AS x),
    a AS (SELECT x->>'picker_id' AS id, x->>'picker_name' AS name, round((x->>'total_earnings')::numeric, 2) AS total
          FROM both_closes, jsonb_array_elements(current->'picker_breakdown') AS x)
    SELECT COALESCE(a.id, b.id)::uuid, COALESCE(a.name, b.name), b.total, a.total
    FROM b FULL JOIN a ON a.id = b.id
    WHERE a.total IS DISTINCT FROM b.total
    ORDER BY 2, 1;
$$;
REVOKE EXECUTE ON FUNCTION public.pay_week_changes(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_week_changes(uuid) TO authenticated, service_role;
