-- =============================================================================
-- 20261224035000_attendance_deletes_and_no_orchard:
--   · Un turno (horas de alguien) solo lo borra un admin, también con deleted_at.
--   · Quien no tiene huerto asignado no pasa por «orchard = NULL».
--   · De baja a «suspendido» no se vuelve a abrir la cuenta.
-- 20261224037000: una versión vieja da PT409, nunca 40001 (PostgREST < 16 lo repite sin fin).
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

DO $$
DECLARE v_id uuid; v_day date := (now() AT TIME ZONE 'Pacific/Auckland')::date - 3;
BEGIN
    INSERT INTO public.daily_attendance (picker_id, orchard_id, date, check_in, check_out, status, hours_worked, verified_by, verified_at)
    VALUES (sec_test.id_of('A.picker'), sec_test.id_of('A'), v_day,
            (v_day + time '08:00') AT TIME ZONE 'Pacific/Auckland', (v_day + time '16:00') AT TIME ZONE 'Pacific/Auckland',
            'present', 7.5, sec_test.id_of('A.payroll_admin'), now())
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.att_paid', v_id);
END $$;

-- ── Borrar horas ────────────────────────────────────────────────────────────
SELECT sec_test.deny(w, 'cannot delete a shift', $$DELETE FROM daily_attendance WHERE id = {A.att_paid}$$)
FROM unnest(ARRAY['A.team_leader', 'A.manager', 'A.hr_admin']) AS w;
SELECT sec_test.deny(w, 'cannot hide a shift with deleted_at', $$UPDATE daily_attendance SET deleted_at = now() WHERE id = {A.att_paid}$$)
FROM unnest(ARRAY['A.team_leader', 'A.manager', 'A.hr_admin']) AS w;
SELECT sec_test.allow('A.admin', 'can delete a shift', $$DELETE FROM daily_attendance WHERE id = {A.att_paid}$$);
SELECT sec_test.allow('A.admin', 'can hide a shift', $$UPDATE daily_attendance SET deleted_at = now() WHERE id = {A.att_paid}$$);
SELECT sec_test.allow('A.team_leader', 'can still write notes on a shift', $$UPDATE daily_attendance SET notes = 'x' WHERE id = {A.att_paid}$$);

-- ── Sin huerto asignado ─────────────────────────────────────────────────────
DO $$ BEGIN UPDATE public.users SET orchard_id = NULL WHERE id IN (sec_test.id_of('B.manager'), sec_test.id_of('B.runner')); END $$;
SELECT sec_test.deny(w, 'without orchard: cannot see who is present in one', $$SELECT * FROM presence_today({A})$$)
FROM unnest(ARRAY['B.runner', 'B.manager']) AS w;
SELECT sec_test.deny('B.manager', 'without orchard: cannot put someone in an orchard',
    $$UPDATE users SET orchard_id = {B} WHERE id = {A.runner}$$);
SELECT sec_test.allow('B.manager', 'without orchard: can choose their own', $$UPDATE users SET orchard_id = {B} WHERE id = {B.manager}$$);
SELECT sec_test.allow('A.manager', 'can still link field staff to their orchard', $$UPDATE users SET orchard_id = {A} WHERE id = {B.runner}$$);
SELECT sec_test.allow('A.payroll_admin', 'can still see presence of any orchard', $$SELECT * FROM presence_today({B})$$, 0);

-- ── Baja → suspendido ───────────────────────────────────────────────────────
DO $$ BEGIN UPDATE public.pickers SET status = 'inactive' WHERE id = sec_test.id_of('A.runner'); END $$;
SELECT sec_test.returns('A.hr_admin', 'suspending someone who had left does not reopen the account',
    $$WITH u AS (UPDATE pickers SET status = 'suspended' WHERE id = {A.runner} RETURNING id)
      SELECT count(*)::text FROM u$$, '1');
DO $$ BEGIN UPDATE public.pickers SET status = 'suspended' WHERE id = sec_test.id_of('A.runner'); END $$;
SELECT sec_test.record((SELECT NOT is_active FROM public.users WHERE id = sec_test.id_of('A.runner')),
    'server: the account of someone suspended after leaving stays closed', NULL);
DO $$ BEGIN UPDATE public.pickers SET status = 'active' WHERE id = sec_test.id_of('A.runner'); END $$;
SELECT sec_test.record((SELECT is_active FROM public.users WHERE id = sec_test.id_of('A.runner')),
    'server: bringing them back opens it', NULL);

-- ── Versión vieja ───────────────────────────────────────────────────────────
CREATE FUNCTION sec_test.state_of(q text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE q;
    RETURN 'no error';
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE;
END $$;
SELECT sec_test.record(v = 'PT409', 'an outdated version answers 409 once: ' || split_part(q, ' ', 2), v)
FROM unnest(ARRAY[
    'UPDATE public.pickers SET version = COALESCE(version, 0) + 7 WHERE id = sec_test.id_of(''A.picker'')',
    'UPDATE public.harvest_settings SET updated_at = updated_at - interval ''1 day'' WHERE orchard_id = sec_test.id_of(''A'')'
]) AS q, sec_test.state_of(q) AS v;
SELECT sec_test.record(count(*) = 0, 'no function of ours raises 40001', string_agg(proname, ', '))
FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prosrc LIKE '%40001%';

SELECT sec_test.finish();
ROLLBACK;
