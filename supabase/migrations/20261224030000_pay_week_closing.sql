-- =============================================================================
-- Cierre de la semana de pago: primero se bloquea la semana, después se calcula
--
-- close-pay-week leía las cubetas y las horas, guardaba la foto y SOLO entonces
-- la semana quedaba cerrada: una cubeta subida entre medias se contestaba
-- «guardada» y no estaba en la nómina pagada.
--
-- 1) begin_pay_week_close marca la semana como «cerrándose» (pay_week_locks).
--    Espera a que terminen las escrituras a medias; a partir de ahí los
--    triggers rechazan las nuevas con PAY_WEEK_CLOSING (55P03: pasajero, el
--    móvil las guarda y las reintenta).
-- 2) La función calcula la nómina.
-- 3) finish_pay_week_close guarda la foto y quita la marca en una transacción;
--    si algo está pendiente o falla, release_pay_week_close la suelta.
-- La marca caduca sola (2 min): si la función muere a medias la semana vuelve a
-- estar abierta, y un cierre que llega tarde se rechaza (la foto ya no vale).
--
-- Los escritores toman un bloqueo compartido por semana y el cierre el
-- exclusivo: así ninguno se queda entre la comprobación y su COMMIT.
-- =============================================================================

CREATE TABLE public.pay_week_locks (
    week_start date PRIMARY KEY CHECK (EXTRACT(ISODOW FROM week_start) = 1),
    token uuid NOT NULL DEFAULT gen_random_uuid(),
    locked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    expires_at timestamptz NOT NULL
);
COMMENT ON TABLE public.pay_week_locks IS
    'Pay weeks being closed right now (close-pay-week). Short-lived: a row past expires_at does not count.';

-- Solo el servidor: sin políticas que abran la tabla ni permisos de cliente
ALTER TABLE public.pay_week_locks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Require 2FA for privileged roles" ON public.pay_week_locks AS RESTRICTIVE FOR ALL TO public
    USING ((SELECT public.mfa_satisfied())) WITH CHECK ((SELECT public.mfa_satisfied()));
REVOKE ALL ON public.pay_week_locks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_week_locks TO service_role;

-- Clave del bloqueo de la semana (lunes) de un día
CREATE OR REPLACE FUNCTION public.pay_week_lock_key(p_day date)
RETURNS bigint
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT hashtextextended('pay_week:' || (p_day - EXTRACT(ISODOW FROM p_day)::int + 1 - DATE '2000-01-03')::text, 0);
$$;
REVOKE EXECUTE ON FUNCTION public.pay_week_lock_key(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pay_week_lock_key(date) TO service_role;

-- Lo llaman los triggers ANTES de mirar si la semana está cerrada: a partir de
-- aquí un cierre espera al COMMIT de esta escritura. Falla si se está cerrando.
CREATE OR REPLACE FUNCTION public.hold_pay_week_open(p_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_day IS NULL THEN
        RETURN;
    END IF;
    PERFORM pg_advisory_xact_lock_shared(public.pay_week_lock_key(p_day));
    IF EXISTS (
        SELECT 1 FROM public.pay_week_locks
        WHERE p_day BETWEEN week_start AND week_start + 6 AND expires_at > clock_timestamp()
    ) THEN
        RAISE EXCEPTION 'PAY_WEEK_CLOSING: payroll is closing the pay week of % right now. Try again in a minute.', p_day
            USING ERRCODE = '55P03';
    END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.hold_pay_week_open(date) FROM PUBLIC, anon, authenticated;

-- Día de pago de una cubeta. Igual que payDateOfScan (pay-rules.ts): la de
-- después de medianoche es del turno que la cubre, salvo que la cubra uno de su
-- propio día. Solo importa en lunes: el turno del domingo es de otra semana.
CREATE OR REPLACE FUNCTION public.bucket_pay_date(p_picker_id uuid, p_scanned_at timestamptz)
RETURNS date
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_day date := (p_scanned_at AT TIME ZONE 'Pacific/Auckland')::date;
    v_dates date[];
BEGIN
    IF v_day IS NULL OR EXTRACT(ISODOW FROM v_day) <> 1 THEN
        RETURN v_day;
    END IF;
    SELECT array_agg(a.date ORDER BY a.date) INTO v_dates
    FROM public.daily_attendance a
    WHERE a.picker_id = p_picker_id
      AND a.date BETWEEN v_day - 2 AND v_day
      AND a.deleted_at IS NULL
      AND a.check_out > a.check_in
      AND p_scanned_at BETWEEN a.check_in AND a.check_out;
    IF v_dates IS NULL OR v_day = ANY (v_dates) THEN
        RETURN v_day;
    END IF;
    RETURN v_dates[1];
END;
$$;
REVOKE EXECUTE ON FUNCTION public.bucket_pay_date(uuid, timestamptz) FROM PUBLIC, anon, authenticated;

-- Triggers de siempre (20261012040000_pay_week_close), ahora con el bloqueo delante
CREATE OR REPLACE FUNCTION public.block_closed_pay_week_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        PERFORM public.hold_pay_week_open(OLD.date);
        IF public.is_pay_day_closed(OLD.date) THEN
            RAISE EXCEPTION 'PAY_WEEK_CLOSED: the pay week containing % is closed. Reopen it to change timesheets.', OLD.date
                USING ERRCODE = 'P0001';
        END IF;
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        PERFORM public.hold_pay_week_open(NEW.date);
        IF public.is_pay_day_closed(NEW.date) THEN
            RAISE EXCEPTION 'PAY_WEEK_CLOSED: the pay week containing % is closed. Reopen it to change timesheets.', NEW.date
                USING ERRCODE = 'P0001';
        END IF;
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.block_closed_pay_week_buckets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_day date;
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.scanned_at IS NOT NULL THEN
        v_day := public.bucket_pay_date(OLD.picker_id, OLD.scanned_at);
        PERFORM public.hold_pay_week_open(v_day);
        IF public.is_pay_day_closed(v_day) THEN
            RAISE EXCEPTION 'PAY_WEEK_CLOSED: the pay week of this bucket (%) is closed.', OLD.scanned_at
                USING ERRCODE = 'P0001';
        END IF;
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.scanned_at IS NOT NULL THEN
        v_day := public.bucket_pay_date(NEW.picker_id, NEW.scanned_at);
        PERFORM public.hold_pay_week_open(v_day);
        IF public.is_pay_day_closed(v_day) THEN
            RAISE EXCEPTION 'PAY_WEEK_CLOSED: the pay week of this bucket (%) is closed.', NEW.scanned_at
                USING ERRCODE = 'P0001';
        END IF;
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;

-- Precio por cubeta de un día: también entra en la foto. Las políticas ya
-- congelan los de una semana cerrada; aquí, los de una que se está cerrando (y
-- con sesión, los de una que se cerró mientras se esperaba el bloqueo).
CREATE OR REPLACE FUNCTION public.block_closing_pay_week_rates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_day date;
BEGIN
    FOREACH v_day IN ARRAY CASE TG_OP
        WHEN 'INSERT' THEN ARRAY[NEW.effective_date]
        WHEN 'DELETE' THEN ARRAY[OLD.effective_date]
        ELSE ARRAY[OLD.effective_date, NEW.effective_date] END
    LOOP
        PERFORM public.hold_pay_week_open(v_day);
        IF auth.uid() IS NOT NULL AND public.is_pay_day_closed(v_day) THEN
            RAISE EXCEPTION 'PAY_WEEK_CLOSED: the pay week of % is closed. Reopen it to change its piece rates.', v_day
                USING ERRCODE = '42501';
        END IF;
    END LOOP;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.block_closing_pay_week_rates() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_block_closing_pay_week_rates ON public.piece_rates;
CREATE TRIGGER trg_block_closing_pay_week_rates
    BEFORE INSERT OR UPDATE OR DELETE ON public.piece_rates
    FOR EACH ROW EXECUTE FUNCTION public.block_closing_pay_week_rates();

-- ── Cierre en tres pasos (solo service_role: close-pay-week) ────────────────

-- Marca la semana y devuelve el token del cierre; NULL si ya está cerrada.
-- PAY_WEEK_CLOSING si otra persona la está cerrando ahora.
CREATE OR REPLACE FUNCTION public.begin_pay_week_close(p_week_start date, p_user uuid, p_ttl_seconds integer DEFAULT 120)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public
SET lock_timeout = '10s'
AS $$
DECLARE
    v_token uuid;
BEGIN
    PERFORM pg_advisory_xact_lock(public.pay_week_lock_key(p_week_start));
    IF public.is_pay_day_closed(p_week_start) THEN
        RETURN NULL;
    END IF;
    INSERT INTO public.pay_week_locks AS l (week_start, locked_by, expires_at)
    VALUES (p_week_start, p_user, clock_timestamp() + make_interval(secs => LEAST(GREATEST(p_ttl_seconds, 1), 600)))
    ON CONFLICT (week_start) DO UPDATE
        SET token = gen_random_uuid(), locked_by = EXCLUDED.locked_by, expires_at = EXCLUDED.expires_at
        WHERE l.expires_at <= clock_timestamp()
    RETURNING token INTO v_token;
    IF v_token IS NULL THEN
        RAISE EXCEPTION 'PAY_WEEK_CLOSING: the pay week % is already being closed. Try again in a couple of minutes.', p_week_start
            USING ERRCODE = '55P03';
    END IF;
    RETURN v_token;
END;
$$;

-- Guarda la foto y cierra. Solo si la marca sigue siendo la de este cierre y no
-- ha caducado: si caducó, pudo entrar algo que la foto no tiene.
CREATE OR REPLACE FUNCTION public.finish_pay_week_close(
    p_week_start date, p_token uuid, p_user uuid, p_snapshot jsonb, p_total numeric)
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

-- Suelta la marca de ESTE cierre (algo pendiente o un fallo): la semana sigue abierta
CREATE OR REPLACE FUNCTION public.release_pay_week_close(p_week_start date, p_token uuid)
RETURNS void
LANGUAGE sql
SET search_path = public
AS $$
    DELETE FROM public.pay_week_locks WHERE week_start = p_week_start AND token = p_token;
$$;

REVOKE EXECUTE ON FUNCTION public.begin_pay_week_close(date, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.finish_pay_week_close(date, uuid, uuid, jsonb, numeric) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.release_pay_week_close(date, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_pay_week_close(date, uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_pay_week_close(date, uuid, uuid, jsonb, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_pay_week_close(date, uuid) TO service_role;
