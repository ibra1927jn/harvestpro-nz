-- =============================================================================
-- Volver a cerrar una semana no borra lo que se pagó la primera vez (20261224122000):
--   · el cierre que había pasa a pay_week_snapshots en la misma función que lo pisa;
--   · quien lee las semanas cerradas lee también las anteriores; nadie las escribe;
--   · la diferencia por persona incluye a quien solo está en uno de los dos cierres.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

CREATE FUNCTION sec_test.close_week(p_total numeric, p_people jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_token uuid;
BEGIN
    v_token := begin_pay_week_close(DATE '2020-02-03', sec_test.id_of('A.payroll_admin'), 300);
    PERFORM finish_pay_week_close(DATE '2020-02-03', v_token, sec_test.id_of('A.payroll_admin'),
        jsonb_build_object('picker_breakdown', p_people, 'summary', jsonb_build_object('total_earnings', p_total)), p_total);
END $$;
CREATE FUNCTION sec_test.person(p_n integer, p_name text, p_total numeric) RETURNS jsonb LANGUAGE sql AS $$
    SELECT jsonb_build_object('picker_id', format('5ec7e575-0000-4000-8000-0000000c000%s', p_n), 'picker_name', p_name, 'total_earnings', p_total);
$$;
-- Como la función close-pay-week al reabrir
CREATE FUNCTION sec_test.reopen_week(p_reason text) RETURNS void LANGUAGE sql AS $$
    UPDATE public.pay_weeks SET status = 'reopened', reopened_by = sec_test.id_of('A.admin'), reopened_at = now(), reopen_reason = p_reason
    WHERE week_start = DATE '2020-02-03';
$$;
CREATE FUNCTION sec_test.earlier() RETURNS integer LANGUAGE plpgsql AS $$
BEGIN RETURN (SELECT count(*) FROM public.pay_week_snapshots WHERE week_start = DATE '2020-02-03');
EXCEPTION WHEN undefined_table THEN RETURN -1; END $$;

SELECT sec_test.close_week(365.55, jsonb_build_array(sec_test.person(1, 'Ana', 215.55), sec_test.person(2, 'Ben', 100), sec_test.person(3, 'Cleo', 50)));
SELECT sec_test.record(sec_test.earlier() = 0, 'the first close leaves nothing behind', sec_test.earlier()::text);

SELECT sec_test.reopen_week('Ana was short of hours');
SELECT sec_test.close_week(343.45, jsonb_build_array(sec_test.person(1, 'Ana', 263.45), sec_test.person(3, 'Cleo', 50.00), sec_test.person(4, 'Dan', 30)));
SELECT sec_test.record(sec_test.earlier() = 1, 'closing again keeps the close that was there', sec_test.earlier()::text);

-- Una semana sin nada que perder no deja historial, y un cierre caducado tampoco
DO $$ BEGIN
    BEGIN PERFORM finish_pay_week_close(DATE '2020-02-03', gen_random_uuid(), sec_test.id_of('A.payroll_admin'), '{}', 0);
    EXCEPTION WHEN lock_not_available THEN NULL; END;
END $$;
SELECT sec_test.record(sec_test.earlier() = 1, 'a close that comes late does not touch the history', sec_test.earlier()::text);

-- ── Leer ────────────────────────────────────────────────────────────────────
SELECT sec_test.returns(w, 'reads the earlier close: its figures, who closed it and why it was reopened',
    $$SELECT concat_ws(' ', s.total_earnings, s.snapshot->'picker_breakdown'->0->>'total_earnings', s.reopen_reason,
             s.closed_by = {A.payroll_admin}, s.reopened_by = {A.admin}, s.closed_at IS NOT NULL)
      FROM pay_week_snapshots s WHERE s.week_start = DATE '2020-02-03'$$, '365.55 215.55 Ana was short of hours t t t')
FROM unnest(ARRAY['A.payroll_admin', 'A.admin', 'A.hr_admin', 'B.admin']) AS w;
SELECT sec_test.sees(w, 'cannot read earlier closes', $$SELECT 1 FROM pay_week_snapshots$$, 0)
FROM unnest(ARRAY['A.manager', 'B.manager', 'A.team_leader', 'A.runner', 'A.qc_inspector', 'A.logistics', 'A.payroll_admin@aal1']) AS w;
SELECT sec_test.deny('anon', 'cannot read earlier closes', $$SELECT 1 FROM pay_week_snapshots$$);

SELECT sec_test.returns('A.payroll_admin', 'the difference per person, also who is in only one of the two; not who earns the same',
    $$SELECT string_agg(concat_ws(':', picker_name, COALESCE(before_total::text, '-'), COALESCE(after_total::text, '-')), ' ' ORDER BY picker_name)
      FROM pay_week_snapshots s, pay_week_changes(s.id) WHERE s.week_start = DATE '2020-02-03'$$, 'Ana:215.55:263.45 Ben:100.00:- Dan:-:30.00');
DO $$ BEGIN
    PERFORM set_config('sec_test.first', id::text, true) FROM public.pay_week_snapshots WHERE week_start = DATE '2020-02-03';
END $$;
SELECT sec_test.returns(w, 'gets no difference', format($$SELECT count(*)::text FROM pay_week_changes(%L)$$, current_setting('sec_test.first')), '0')
FROM unnest(ARRAY['A.manager', 'A.runner', 'A.payroll_admin@aal1']) AS w;
SELECT sec_test.deny('anon', 'cannot ask for the difference', $$SELECT * FROM pay_week_changes(gen_random_uuid())$$);

-- Reabierta otra vez: todavía no hay con qué comparar; al cerrar, los dos cierres de antes siguen ahí
SELECT sec_test.reopen_week('Dan is not ours');
SELECT sec_test.returns('A.payroll_admin', 'while it is open there is nothing to compare', format($$SELECT count(*)::text FROM pay_week_changes(%L)$$, current_setting('sec_test.first')), '0');
SELECT sec_test.close_week(313.45, jsonb_build_array(sec_test.person(1, 'Ana', 263.45), sec_test.person(3, 'Cleo', 50)));
SELECT sec_test.record(sec_test.earlier() = 2, 'the second one is kept too', sec_test.earlier()::text);
SELECT sec_test.returns('A.payroll_admin', 'and the first one compares with the close of now',
    format($$SELECT string_agg(concat_ws(':', picker_name, COALESCE(before_total::text, '-'), COALESCE(after_total::text, '-')), ' ' ORDER BY picker_name) FROM pay_week_changes(%L)$$, current_setting('sec_test.first')),
    'Ana:215.55:263.45 Ben:100.00:-');

-- ── Nadie las cambia ────────────────────────────────────────────────────────
SELECT sec_test.deny(w, 'cannot write earlier closes', q)
FROM unnest(ARRAY['A.manager', 'A.hr_admin', 'A.payroll_admin', 'A.admin']) AS w,
     unnest(ARRAY[
        $$INSERT INTO pay_week_snapshots (week_start, snapshot, total_earnings) VALUES (DATE '2020-02-03', '{}', 0)$$,
        $$UPDATE pay_week_snapshots SET total_earnings = 0$$,
        $$DELETE FROM pay_week_snapshots$$]) AS q;

SELECT sec_test.finish();
ROLLBACK;
