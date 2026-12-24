-- =============================================================================
-- Dos personas a la vez sobre lo mismo (migraciones 2026122407*):
--   · nómina aprueba la versión de la hoja que vio, no una corregida mientras tanto;
--   · el registro público crea una sola empresa, y solo la Edge Function puede hacerlo.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

-- ── Aprobar solo lo que se vio ──────────────────────────────────────────────
UPDATE public.daily_attendance SET check_out = check_in + interval '8 hours' WHERE id = sec_test.id_of('A.att');
SELECT sec_test.deny('A.payroll_admin', d || ': a timesheet changed since it was loaded is refused, nothing written',
    format($$SELECT review_timesheet({A.att}, %L, 'wrong hours', now() - interval '1 second')$$, d), ARRAY['PT409'])
FROM unnest(ARRAY['approve', 'reject']) AS d;
SELECT sec_test.returns('A.payroll_admin', d || ': the version on screen is accepted (to the millisecond, as the browser keeps it)',
    format($$SELECT count(*)::text FROM review_timesheet({A.att}, %L, 'wrong hours',
        (SELECT date_trunc('milliseconds', updated_at) FROM daily_attendance WHERE id = {A.att}))$$, d), '1')
FROM unnest(ARRAY['approve', 'reject']) AS d;
-- Reintento de la misma persona con la versión que tenía: hecho. De otra, o con otra decisión: cambió
UPDATE public.daily_attendance SET verified_by = sec_test.id_of('A.payroll_admin'), verified_at = now(), updated_at = now() WHERE id = sec_test.id_of('A.att');
SELECT sec_test.returns('A.payroll_admin', 'the same approval sent twice is done, not a conflict',
    $$SELECT (verified_by = auth.uid())::text FROM review_timesheet({A.att}, 'approve', NULL, now() - interval '5 seconds')$$, 'true');
SELECT sec_test.deny('B.payroll_admin', 'someone else approved it meanwhile',
    $$SELECT review_timesheet({A.att}, 'approve', NULL, now() - interval '5 seconds')$$, ARRAY['PT409']);
SELECT sec_test.deny('A.payroll_admin', 'rejecting with the old copy a timesheet already approved',
    $$SELECT review_timesheet({A.att}, 'reject', 'wrong hours', now() - interval '5 seconds')$$, ARRAY['PT409']);
SELECT sec_test.deny('B.manager', 'the version does not open another orchard',
    $$SELECT review_timesheet({A.att}, 'approve', NULL, now())$$);
SELECT sec_test.deny('A.payroll_admin', 'no decision is not a rejection',
    $$SELECT review_timesheet({A.att}, NULL, 'wrong hours')$$, ARRAY['22023']);
SELECT sec_test.deny(w, 'cannot call the version with four arguments',
    $$SELECT review_timesheet({A.att}, 'approve', NULL, NULL::timestamptz)$$)
FROM unnest(ARRAY['anon', 'A.team_leader', 'A.hr_admin', 'A.payroll_admin@aal1']) AS w;
SELECT sec_test.record(count(*) = 1, 'a single review_timesheet (two would be ambiguous for the API)', count(*)::text)
FROM pg_proc WHERE proname = 'review_timesheet' AND pronamespace = 'public'::regnamespace;

-- ── Primera empresa ─────────────────────────────────────────────────────────
SELECT sec_test.deny(w, 'cannot create a company by calling the database',
    $$SELECT create_first_company(gen_random_uuid(), 'x@example.test', 'x', 'x', NULL, 20, 6.5, 23.95)$$)
FROM unnest(ARRAY['anon', 'A.runner', 'A.manager', 'A.admin']) AS w;
DO $$
BEGIN
    PERFORM create_first_company(gen_random_uuid(), 'x@example.test', 'x', 'SecTest second company', NULL, 20, 6.5, 23.95);
    INSERT INTO sec_test.ids VALUES ('second_company', gen_random_uuid());
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
SELECT sec_test.record(NOT EXISTS (SELECT 1 FROM sec_test.ids WHERE key = 'second_company')
    AND NOT EXISTS (SELECT 1 FROM public.orchards WHERE name = 'SecTest second company'),
    'the server cannot create a second company either', NULL);

SELECT sec_test.finish();
ROLLBACK;
