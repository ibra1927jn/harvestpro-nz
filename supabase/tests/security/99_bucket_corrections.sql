-- =============================================================================
-- Corregir una cubeta apuntada a quien no era (migración 20261224120000):
--   · todo cambio o borrado deja antes, después y quién, venga de donde venga; las altas no;
--   · la única vía es correct_buckets: manager del huerto o admin, con motivo;
--   · día cerrado o semana de pago cerrada o cerrándose: se dice, no «0 filas»;
--   · quitar de la paga aguanta que el móvil reenvíe la misma cubeta.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

-- Un segundo recolector del huerto A, y otra cubeta suya en el mismo instante que A.bucket
DO $$
DECLARE v_id uuid;
BEGIN
    INSERT INTO public.pickers (picker_id, name, orchard_id, team_leader_id, role, status)
    VALUES ('SECTEST-BEN', 'SecTest Ben', sec_test.id_of('A'), sec_test.id_of('A.team_leader2'), 'picker', 'active')
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.ben', v_id);
    -- Recién escaneadas: aquí se pregunta por «hoy», también justo después de medianoche
    UPDATE public.bucket_records SET row_number = 7, variety = 'Lapins', scanned_at = now() - interval '2 milliseconds' WHERE id = sec_test.id_of('A.bucket');
    INSERT INTO public.bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
    SELECT b.orchard_id, v_id, b.scanned_by, b.scanned_at, 'A' FROM public.bucket_records b WHERE b.id = sec_test.id_of('A.bucket')
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.bucket_ben', v_id);
    INSERT INTO public.bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
    VALUES (sec_test.id_of('A'), sec_test.id_of('A.picker'), sec_test.id_of('A.runner'), now() - interval '1 millisecond', 'A')
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.bucket2', v_id);
    -- De la semana cerrada (se guardó antes de cerrarla)
    UPDATE public.pay_weeks SET status = 'reopened' WHERE week_start = DATE '2020-01-06';
    INSERT INTO public.bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
    VALUES (sec_test.id_of('A'), sec_test.id_of('A.picker'), sec_test.id_of('A.runner'), TIMESTAMPTZ '2020-01-07 09:00+13', 'A')
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.bucket_closed_week', v_id);
    UPDATE public.pay_weeks SET status = 'closed' WHERE week_start = DATE '2020-01-06';
    -- De una semana que nómina está cerrando ahora
    INSERT INTO public.bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
    VALUES (sec_test.id_of('A'), sec_test.id_of('A.picker'), sec_test.id_of('A.runner'), TIMESTAMPTZ '2020-02-05 09:00+13', 'A')
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.bucket_closing_week', v_id);
    PERFORM public.begin_pay_week_close(DATE '2020-02-03', sec_test.id_of('A.payroll_admin'), 300);
END $$;
CREATE TABLE sec_test.audit_start AS SELECT count(*) AS n FROM public.audit_logs WHERE table_name = 'bucket_records';

-- ── Sin la función no se cambia nada ────────────────────────────────────────
SELECT sec_test.deny(w, 'cannot move a bucket by hand', $$UPDATE bucket_records SET picker_id = {A.ben} WHERE id = {A.bucket2}$$)
FROM unnest(ARRAY['A.manager', 'A.admin', 'B.manager', 'A.team_leader', 'A.runner']) AS w;
SELECT sec_test.deny(w, 'cannot delete a bucket by hand', $$DELETE FROM bucket_records WHERE id = {A.bucket2}$$)
FROM unnest(ARRAY['A.manager', 'A.admin', 'B.manager', 'A.team_leader', 'A.runner']) AS w;

-- ── Quién puede ─────────────────────────────────────────────────────────────
SELECT sec_test.returns(w, 'moves a bucket to another person',
    $$SELECT correct_buckets('reassign', ARRAY[{A.bucket2}], {A.picker}, 'Swapped stickers', {A.ben})$$, '1')
FROM unnest(ARRAY['A.manager', 'A.admin', 'B.admin']) AS w;
SELECT sec_test.deny(w, 'cannot correct buckets',
    $$SELECT correct_buckets('reassign', ARRAY[{A.bucket2}], {A.picker}, 'Swapped stickers', {A.ben})$$)
FROM unnest(ARRAY['anon', 'A.runner', 'A.team_leader', 'A.team_leader2', 'A.qc_inspector', 'A.logistics', 'A.hr_admin',
                  'A.payroll_admin', 'A.inactive_manager', 'A.manager@aal1', 'B.manager']) AS w;

-- ── Lo que no se acepta ─────────────────────────────────────────────────────
SELECT sec_test.deny('A.manager', 'cannot correct without a reason',
    $$SELECT correct_buckets('remove', ARRAY[{A.bucket2}], {A.picker}, '  ')$$, ARRAY['22023']);
SELECT sec_test.deny('A.manager', 'an unknown action is refused',
    $$SELECT correct_buckets('erase', ARRAY[{A.bucket2}], {A.picker}, 'x')$$, ARRAY['22023']);
SELECT sec_test.deny('A.manager', 'moving needs the other person',
    $$SELECT correct_buckets('reassign', ARRAY[{A.bucket2}], {A.picker}, 'x')$$, ARRAY['22023']);
SELECT sec_test.deny('A.manager', 'cannot move to someone of another orchard',
    $$SELECT correct_buckets('reassign', ARRAY[{A.bucket2}], {A.picker}, 'x', {B.picker})$$, ARRAY['22023']);
SELECT sec_test.returns('A.manager', 'can move to someone lent by another orchard who worked here that day',
    $$SELECT correct_buckets('reassign', ARRAY[{A.bucket2}], {A.picker}, 'x', {B.rotated_picker})$$, '1');
SELECT sec_test.deny('A.manager', 'a bucket that is no longer that person''s is not touched',
    $$SELECT correct_buckets('remove', ARRAY[{A.bucket2}], {A.ben}, 'x')$$, ARRAY['P0001']);
SELECT sec_test.deny('A.manager', 'a bucket already in the pay cannot be put back',
    $$SELECT correct_buckets('put_back', ARRAY[{A.bucket2}], {A.picker}, 'x')$$, ARRAY['P0001']);
SELECT sec_test.deny('A.manager', 'a bucket that does not exist is not counted as done',
    $$SELECT correct_buckets('remove', ARRAY[{A.bucket2}, gen_random_uuid()], {A.picker}, 'x')$$, ARRAY['P0001']);

-- Día cerrado, semana cerrada y semana cerrándose: el motivo, también al admin
CREATE FUNCTION sec_test.why(p_who text, p_key text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
    SELECT * INTO r FROM sec_test.run(p_who, format('SELECT correct_buckets(''remove'', ARRAY[{%s}], {A.picker}, ''x'')', p_key), false);
    RETURN COALESCE(r.state || ' ' || split_part(r.err, ':', 1), 'done');
END $$;
SELECT sec_test.record(sec_test.why(w, 'A.bucket_closed_day') = 'P0001 DAY_CLOSED', w || ': a closed day says so', sec_test.why(w, 'A.bucket_closed_day'))
FROM unnest(ARRAY['A.manager', 'A.admin']) AS w;
SELECT sec_test.record(sec_test.why('A.manager', 'A.bucket_closed_week') = 'P0001 PAY_WEEK_CLOSED', 'a closed pay week says so', sec_test.why('A.manager', 'A.bucket_closed_week'));
SELECT sec_test.record(sec_test.why('A.manager', 'A.bucket_closing_week') = '55P03 PAY_WEEK_CLOSING', 'a pay week being closed asks to retry', sec_test.why('A.manager', 'A.bucket_closing_week'));
SELECT sec_test.deny('A.manager', 'all or nothing: one of a closed day stops the rest',
    $$SELECT correct_buckets('remove', ARRAY[{A.bucket2}, {A.bucket_closed_day}], {A.picker}, 'x')$$, ARRAY['P0001']);
SELECT sec_test.record((SELECT count(*) FROM public.audit_logs WHERE table_name = 'bucket_records') = (SELECT n FROM sec_test.audit_start),
    'nothing refused or undone leaves an audit row', NULL);

-- ── Mover de verdad ─────────────────────────────────────────────────────────
DO $$ BEGIN
    PERFORM sec_test.become('A.manager');
    PERFORM public.correct_buckets('reassign', ARRAY[sec_test.id_of('A.bucket'), sec_test.id_of('A.bucket2')], sec_test.id_of('A.picker'),
        ' Swapped stickers ', sec_test.id_of('A.ben'));
END $$;
RESET ROLE;
SELECT sec_test.record((SELECT count(*) = 3 FROM public.bucket_records WHERE picker_id = sec_test.id_of('A.ben') AND deleted_at IS NULL),
    'both buckets are now of the other person, also the one of the same second', NULL);
SELECT sec_test.record((SELECT row_number = 7 AND variety = 'Lapins' AND scanned_by = sec_test.id_of('A.runner')
                               AND abs(extract(epoch FROM scanned_at - (SELECT scanned_at FROM public.bucket_records WHERE id = sec_test.id_of('A.bucket_ben')))) < 0.001
                        FROM public.bucket_records WHERE id = sec_test.id_of('A.bucket')),
    'the row, the variety, who scanned it and when stay', NULL);
SELECT sec_test.record((SELECT count(*) = 1 FROM public.audit_logs
                        WHERE table_name = 'bucket_records' AND record_id = sec_test.id_of('A.bucket') AND action = 'UPDATE'
                          AND user_id = sec_test.id_of('A.manager') AND user_email = 'manager@harvestpro.nz'
                          AND old_values ->> 'picker_id' = sec_test.id_of('A.picker')::text
                          AND new_values ->> 'picker_id' = sec_test.id_of('A.ben')::text
                          AND new_values ->> 'reason' = 'Swapped stickers'),
    'one audit row with before, after, who and why', NULL);

-- ── Quitar de la paga, y el móvil la vuelve a mandar ────────────────────────
DO $$ BEGIN
    PERFORM sec_test.become('A.manager');
    PERFORM public.correct_buckets('remove', ARRAY[sec_test.id_of('A.bucket')], sec_test.id_of('A.ben'), 'Scanned twice');
END $$;
RESET ROLE;
SELECT sec_test.record((SELECT deleted_at IS NOT NULL FROM public.bucket_records WHERE id = sec_test.id_of('A.bucket')), 'taken out of the pay', NULL);
SELECT sec_test.deny('A.runner', 'the phone sending the same bucket again does not bring it back',
    $$INSERT INTO bucket_records (id, orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
      VALUES ({A.bucket}, {A}, {A.picker}, auth.uid(), now() - interval '10 minutes', 'A') ON CONFLICT (id) DO NOTHING$$);
SELECT sec_test.sees('A.runner', 'does not see a bucket taken out', $$SELECT 1 FROM bucket_records WHERE id = {A.bucket}$$, 0);
SELECT sec_test.returns(w, 'learns that it was taken out today', $$SELECT string_agg(x::text, ',') FROM buckets_taken_out_today({A}) x$$, sec_test.id_of('A.bucket')::text)
FROM unnest(ARRAY['A.runner', 'A.team_leader', 'A.logistics', 'A.qc_inspector', 'A.manager', 'B.admin']) AS w;
SELECT sec_test.deny(w, 'cannot ask what was taken out in another orchard', $$SELECT * FROM buckets_taken_out_today({A})$$)
FROM unnest(ARRAY['anon', 'B.runner', 'B.manager', 'A.inactive_manager']) AS w;

-- ── Lo que ve quien corrige ─────────────────────────────────────────────────
SELECT sec_test.returns('A.manager', 'sees who has buckets that day',
    $$SELECT buckets || '|' || taken_out FROM bucket_people_of_day({A}, (now() AT TIME ZONE 'Pacific/Auckland')::date) WHERE picker_id = {A.ben}$$, '2|1');
SELECT sec_test.returns('A.manager', 'sees who can take them, also someone lent',
    $$SELECT count(*)::text FROM bucket_people_of_day({A}, (now() AT TIME ZONE 'Pacific/Auckland')::date) WHERE picker_id IN ({A.picker}, {B.rotated_picker}, {B.picker})$$, '2');
SELECT sec_test.returns('A.manager', 'sees the buckets of a person with their last change',
    $$SELECT string_agg(concat_ws('/', taken_out, row_number, change, change_from, change_reason), ' ' ORDER BY taken_out DESC, row_number NULLS LAST, change NULLS LAST)
      FROM buckets_of_person({A}, {A.ben}, (now() AT TIME ZONE 'Pacific/Auckland')::date)$$,
    't/7/remove/Scanned twice f/reassign/SecTest picker A/Swapped stickers f');
SELECT sec_test.returns('B.manager', 'sees nothing of another orchard',
    $$SELECT count(*)::text FROM buckets_of_person({A}, {A.ben}, (now() AT TIME ZONE 'Pacific/Auckland')::date)$$, '0');

-- ── Devolver a la paga ──────────────────────────────────────────────────────
DO $$ BEGIN
    PERFORM sec_test.become('A.admin');
    PERFORM public.correct_buckets('put_back', ARRAY[sec_test.id_of('A.bucket')], sec_test.id_of('A.ben'), 'It was right');
END $$;
RESET ROLE;
SELECT sec_test.record((SELECT deleted_at IS NULL FROM public.bucket_records WHERE id = sec_test.id_of('A.bucket')), 'put back in the pay', NULL);
SELECT sec_test.record((SELECT count(*) = 3 FROM public.audit_logs WHERE table_name = 'bucket_records' AND record_id = sec_test.id_of('A.bucket') AND new_values ? 'reason'),
    'each correction of the same bucket has its own audit row', NULL);

-- ── Rastro por cualquier otra vía (servidor, SQL directo), nunca en las altas ─
DO $$
DECLARE v_id uuid;
BEGIN
    INSERT INTO public.bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
    VALUES (sec_test.id_of('A'), sec_test.id_of('A.picker'), sec_test.id_of('A.runner'), now() - interval '4 minutes', 'A') RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.bucket3', v_id);
    UPDATE public.bucket_records SET quality_grade = 'B' WHERE id = v_id;
    DELETE FROM public.bucket_records WHERE id = v_id;
END $$;
SELECT sec_test.record((SELECT string_agg(action || ' ' || COALESCE(old_values ->> 'quality_grade', '-') || COALESCE(new_values ->> 'quality_grade', '-'), ', ' ORDER BY action)
                        FROM public.audit_logs WHERE table_name = 'bucket_records' AND record_id = sec_test.id_of('A.bucket3')) = 'DELETE B-, UPDATE AB',
    'a change and a deletion made straight in the database leave their trace, the scan itself does not', NULL);

SELECT sec_test.finish();
ROLLBACK;
