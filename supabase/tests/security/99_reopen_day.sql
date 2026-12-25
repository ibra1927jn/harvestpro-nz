-- =============================================================================
-- 20261224111000: reabrir un día cerrado. Solo un admin, con motivo, y nunca dentro
-- de una semana de pago cerrada.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

DO $$
DECLARE v_id uuid;
BEGIN
    -- El turno de A.picker es de hoy: hoy cerrado en A
    INSERT INTO public.day_closures (orchard_id, date, status, closed_by, closed_at)
    VALUES (sec_test.id_of('A'), (now() AT TIME ZONE 'Pacific/Auckland')::date, 'closed', sec_test.id_of('A.manager'), now())
    ON CONFLICT (orchard_id, date) DO UPDATE SET status = 'closed'
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.today', v_id);
END $$;

\set reopen_today 'SELECT 1 FROM (SELECT reopen_day({A}, (now() AT TIME ZONE ''Pacific/Auckland'')::date, ''Ana forgot to check out'') AS done) q WHERE done'

SELECT sec_test.sees('A.admin', 'reopens a closed day, giving a reason', :'reopen_today', 1);
SELECT sec_test.sees('B.admin', 'reopens a day of any orchard', :'reopen_today', 1);
SELECT sec_test.deny(w, 'cannot reopen a day', :'reopen_today')
FROM unnest(ARRAY['A.manager', 'A.team_leader', 'A.hr_admin', 'A.payroll_admin', 'A.runner', 'B.manager', 'A.inactive_admin', 'A.admin@aal1', 'anon']) AS w;
SELECT sec_test.deny('A.admin', 'cannot reopen without saying why',
    'SELECT reopen_day({A}, (now() AT TIME ZONE ''Pacific/Auckland'')::date, ' || r || ')', ARRAY['22023'])
FROM unnest(ARRAY['NULL', '''''', '''  err  ''', 'repeat(''x'', 501)']) AS r;

-- Lo que hacía falta: con el día cerrado el líder no puede poner la salida; reabierto, sí
SELECT sec_test.deny('A.team_leader', 'cannot add a check-out on the closed day',
    $$UPDATE daily_attendance SET check_out = now() WHERE id = {A.att}$$, ARRAY['P0001']);
DO $$ BEGIN
    PERFORM sec_test.become('A.admin');
    PERFORM public.reopen_day(sec_test.id_of('A'), (now() AT TIME ZONE 'Pacific/Auckland')::date, '  Ana forgot to check out ');
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
END $$;
SELECT sec_test.record((SELECT status = 'open' FROM public.day_closures WHERE id = sec_test.id_of('A.today')), 'the day is open', NULL);
SELECT sec_test.allow('A.team_leader', 'adds the check-out once the day is open', $$UPDATE daily_attendance SET check_out = now() WHERE id = {A.att}$$);
SELECT sec_test.sees('A.admin', 'the reason and the author are in the audit log',
    $$SELECT 1 FROM audit_logs WHERE table_name = 'day_closures' AND record_id = {A.today} AND user_id = auth.uid()
        AND new_values ->> 'event' = 'day_reopened' AND new_values ->> 'reason' = 'Ana forgot to check out'$$, 1);
SELECT sec_test.sees(w, 'reads why a day of own orchard was reopened: ' || n,
    $$SELECT 1 FROM audit_logs WHERE new_values ->> 'event' = 'day_reopened' AND record_id = {A.today}$$, n)
FROM (VALUES ('A.manager', 1), ('B.manager', 0)) AS v(w, n);
-- Repetirlo (se perdió la respuesta) no cambia ni apunta nada
SELECT sec_test.returns('A.admin', 'reopening it twice changes nothing', 'SELECT reopen_day({A}, (now() AT TIME ZONE ''Pacific/Auckland'')::date, ''Ana forgot to check out'')::text', 'false');
SELECT sec_test.allow('A.manager', 'closes it again', $$UPDATE day_closures SET status = 'closed' WHERE id = {A.today}$$);

-- Con la semana de pago cerrada, no: ni con la función ni escribiendo la fila
INSERT INTO public.day_closures (orchard_id, date, status, closed_by, closed_at)
SELECT sec_test.id_of('A'), w.week_start + 2, 'closed', sec_test.id_of('A.manager'), now() - interval '900 days'
FROM public.pay_weeks w WHERE w.status = 'closed' ORDER BY w.week_start LIMIT 1
ON CONFLICT (orchard_id, date) DO UPDATE SET status = 'closed';
INSERT INTO sec_test.ids SELECT 'A.paid_day', id FROM public.day_closures
WHERE orchard_id = sec_test.id_of('A') AND public.is_pay_day_closed(date) AND status = 'closed' LIMIT 1;
SELECT sec_test.record(sec_test.id_of('A.paid_day') IS NOT NULL, 'fixture: a closed day inside a closed pay week', NULL);
SELECT sec_test.deny('A.admin', 'cannot reopen a day whose pay week is closed',
    $$SELECT reopen_day({A}, (SELECT date FROM day_closures WHERE id = {A.paid_day}), 'Ana forgot to check out')$$, ARRAY['P0001']);
SELECT sec_test.deny('A.admin', 'nor by writing the row', $$UPDATE day_closures SET status = 'open' WHERE id = {A.paid_day}$$, ARRAY['P0001']);
SELECT sec_test.deny('A.admin', 'nor by hiding it', $$UPDATE day_closures SET deleted_at = now() WHERE id = {A.paid_day}$$, ARRAY['P0001']);
SELECT sec_test.deny('A.admin', 'nor by deleting it', $$DELETE FROM day_closures WHERE id = {A.paid_day}$$, ARRAY['P0001']);
SELECT sec_test.allow('A.admin', 'its totals can still be written', $$UPDATE day_closures SET total_buckets = 9 WHERE id = {A.paid_day}$$);

SELECT sec_test.finish();
ROLLBACK;
