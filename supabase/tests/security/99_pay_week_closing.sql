-- =============================================================================
-- Semana de pago mientras se cierra (migración 20261224030000):
--   · con la marca puesta, cubetas, fichajes y precios de esa semana se rechazan
--     con 55P03 (pasajero: el móvil reintenta), los de otra semana no;
--   · la marca caduca sola y un cierre que llega tarde no se guarda;
--   · la cubeta de la madrugada del lunes dentro del turno del domingo es de la
--     semana cerrada (antes se contestaba «guardada» y no la pagaba ninguna);
--   · solo el servidor maneja el cierre.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

-- Semana 2020-02-03 (lunes) → 2020-02-09, con un turno de noche del domingo
DO $$
DECLARE v_id uuid;
BEGIN
    INSERT INTO public.daily_attendance (picker_id, orchard_id, date, check_in, check_out, status)
    VALUES (sec_test.id_of('A.picker'), sec_test.id_of('A'), DATE '2020-02-04',
            TIMESTAMPTZ '2020-02-04 07:00+13', TIMESTAMPTZ '2020-02-04 15:00+13', 'present')
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.att_week', v_id);
    INSERT INTO public.daily_attendance (picker_id, orchard_id, date, check_in, check_out, status)
    VALUES (sec_test.id_of('A.picker'), sec_test.id_of('A'), DATE '2020-02-09',
            TIMESTAMPTZ '2020-02-09 20:00+13', TIMESTAMPTZ '2020-02-10 02:00+13', 'present');
END $$;

CREATE FUNCTION sec_test.bucket(p_at text) RETURNS text LANGUAGE sql AS $f$
    SELECT format($$INSERT INTO public.bucket_records (picker_id, orchard_id, scanned_by, scanned_at, quality_grade)
                    VALUES ({A.picker}, {A}, auth.uid(), %L, 'A')$$, p_at);
$f$;

-- ── Marca puesta ────────────────────────────────────────────────────────────
DO $$ BEGIN
    PERFORM set_config('sec_test.token', begin_pay_week_close(DATE '2020-02-03', sec_test.id_of('A.payroll_admin'), 300)::text, true);
END $$;

SELECT sec_test.deny('A.runner', 'a bucket of the week being closed is asked to retry',
    sec_test.bucket('2020-02-05 09:00+13'), ARRAY['55P03']);
SELECT sec_test.deny('A.runner', 'Monday 01:00 inside the Sunday night shift belongs to the week being closed',
    sec_test.bucket('2020-02-10 01:00+13'), ARRAY['55P03']);
SELECT sec_test.allow('A.runner', 'Monday 09:00 (after the night shift) is of the next week',
    sec_test.bucket('2020-02-10 09:00+13'));
SELECT sec_test.deny('A.manager', 'a timesheet of the week being closed cannot change',
    $$UPDATE daily_attendance SET check_out = check_out + interval '30 minutes' WHERE id = {A.att_week}$$, ARRAY['55P03']);
SELECT sec_test.deny('A.admin', 'a timesheet cannot be added either',
    $$INSERT INTO daily_attendance (picker_id, orchard_id, date, check_in, check_out, status)
      VALUES ({A.picker}, {A}, DATE '2020-02-06', '2020-02-06 07:00+13', '2020-02-06 09:00+13', 'present')$$, ARRAY['55P03']);
SELECT sec_test.deny('A.admin', 'nor its piece rate',
    $$INSERT INTO piece_rates (orchard_id, effective_date, piece_rate, set_by) VALUES ({A}, DATE '2020-02-06', 7.5, auth.uid())$$, ARRAY['55P03']);
SELECT sec_test.allow('A.admin', 'a piece rate of another open week can be set',
    $$INSERT INTO piece_rates (orchard_id, effective_date, piece_rate, set_by) VALUES ({A}, DATE '2020-02-11', 7.5, auth.uid())$$);

DO $$
DECLARE v_state text;
BEGIN
    BEGIN
        PERFORM begin_pay_week_close(DATE '2020-02-03', sec_test.id_of('A.admin'), 300);
        v_state := 'no error';
    EXCEPTION WHEN lock_not_available THEN v_state := SQLERRM;
    END;
    PERFORM set_config('sec_test.err', v_state, true);
END $$;
SELECT sec_test.record(current_setting('sec_test.err') LIKE 'PAY_WEEK_CLOSING%',
    'a second close of the same week is refused', current_setting('sec_test.err'));

-- ── Marca caducada: la semana vuelve a estar abierta y el cierre no vale ────
UPDATE public.pay_week_locks SET expires_at = clock_timestamp() - interval '1 second';
SELECT sec_test.allow('A.runner', 'expired mark: the bucket is saved', sec_test.bucket('2020-02-05 09:00+13'));
DO $$
DECLARE v_state text;
BEGIN
    BEGIN
        PERFORM finish_pay_week_close(DATE '2020-02-03', current_setting('sec_test.token')::uuid, sec_test.id_of('A.payroll_admin'), '{}', 0);
        v_state := 'no error';
    EXCEPTION WHEN lock_not_available THEN v_state := SQLERRM;
    END;
    PERFORM set_config('sec_test.err', v_state, true);
END $$;
SELECT sec_test.record(current_setting('sec_test.err') LIKE 'PAY_WEEK_CLOSE_EXPIRED%'
        AND NOT EXISTS (SELECT 1 FROM public.pay_weeks WHERE week_start = DATE '2020-02-03'),
    'a close that comes late is not stored', current_setting('sec_test.err'));

-- ── Soltar solo quita la marca propia; terminar cierra y la quita ───────────
DO $$ BEGIN
    PERFORM set_config('sec_test.token', begin_pay_week_close(DATE '2020-02-03', sec_test.id_of('A.payroll_admin'), 300)::text, true);
END $$;
DO $$ BEGIN PERFORM release_pay_week_close(DATE '2020-02-03', gen_random_uuid()); END $$;
SELECT sec_test.record(EXISTS (SELECT 1 FROM public.pay_week_locks WHERE week_start = DATE '2020-02-03'),
    'releasing with another token keeps the mark', NULL);
DO $$ BEGIN
    PERFORM finish_pay_week_close(DATE '2020-02-03', current_setting('sec_test.token')::uuid, sec_test.id_of('A.payroll_admin'), '{"a":1}', 12.5);
END $$;
SELECT sec_test.record(
    (SELECT status = 'closed' AND week_end = DATE '2020-02-09' AND total_earnings = 12.5 AND closed_by = sec_test.id_of('A.payroll_admin')
     FROM public.pay_weeks WHERE week_start = DATE '2020-02-03')
    AND NOT EXISTS (SELECT 1 FROM public.pay_week_locks), 'finishing stores the snapshot and removes the mark', NULL);
SELECT sec_test.record(begin_pay_week_close(DATE '2020-02-03', sec_test.id_of('A.admin')) IS NULL, 'a closed week cannot be closed again', NULL);

SELECT sec_test.deny('A.runner', 'closed week: its buckets are refused for good', sec_test.bucket('2020-02-05 09:00+13'), ARRAY['P0001']);
SELECT sec_test.deny('A.runner', 'closed week: also the Monday 01:00 ones of the Sunday night shift',
    sec_test.bucket('2020-02-10 01:00+13'), ARRAY['P0001']);
SELECT sec_test.allow('A.runner', 'next week stays open', sec_test.bucket('2020-02-10 09:00+13'));

-- ── Solo el servidor ────────────────────────────────────────────────────────
SELECT sec_test.deny(w, 'cannot run the closing steps', q)
FROM unnest(ARRAY['anon', 'A.runner', 'A.manager', 'A.payroll_admin', 'A.admin']) AS w,
     unnest(ARRAY[
        $$SELECT begin_pay_week_close(DATE '2020-02-17', auth.uid())$$,
        $$SELECT finish_pay_week_close(DATE '2020-02-17', gen_random_uuid(), auth.uid(), '{}', 0)$$,
        $$SELECT release_pay_week_close(DATE '2020-02-17', gen_random_uuid())$$,
        $$INSERT INTO pay_week_locks (week_start, expires_at) VALUES (DATE '2020-02-17', now() + interval '1 day')$$]) AS q;

SELECT sec_test.finish();
ROLLBACK;
