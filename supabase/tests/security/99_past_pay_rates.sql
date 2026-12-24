-- =============================================================================
-- Las tarifas por hora recuerdan las anteriores
-- (migración 20261224091000_keep_past_pay_rates)
-- Al cambiar el mínimo de la empresa o la tarifa de un contrato, la que había queda
-- guardada con el día NZ del cambio. Nadie la escribe a mano desde una sesión.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

CREATE FUNCTION pg_temp.nz(p_days int) RETURNS text LANGUAGE sql STABLE AS
$$ SELECT ((now() AT TIME ZONE 'Pacific/Auckland')::date + p_days)::text $$;

-- ── Mínimo por hora ─────────────────────────────────────────────────────────
ALTER TABLE public.harvest_settings DISABLE TRIGGER trg_min_wage_history;
UPDATE public.harvest_settings SET min_wage_rate = 25, min_wage_history = NULL WHERE orchard_id = sec_test.id_of('A');
ALTER TABLE public.harvest_settings ENABLE TRIGGER trg_min_wage_history;

SELECT sec_test.returns('A.admin', 'saving another setting leaves no trace in the minimum wage',
    $$UPDATE harvest_settings SET target_tons = 41 WHERE orchard_id = {A} RETURNING COALESCE(min_wage_history::text, 'none')$$, 'none');
SELECT sec_test.returns('A.admin', 'raising the minimum wage keeps the one there was, until today',
    $$UPDATE harvest_settings SET min_wage_rate = 26 WHERE orchard_id = {A}
      RETURNING min_wage_rate || ' ' || (min_wage_history = jsonb_build_array(jsonb_build_object('rate', 25.00,
          'until', ((now() AT TIME ZONE 'Pacific/Auckland')::date)::text)))$$, '26.00 true');
-- (el arnés deshace cada prueba: el cambio se repite aquí para las siguientes)
UPDATE public.harvest_settings SET min_wage_rate = 26 WHERE orchard_id = sec_test.id_of('A');
SELECT sec_test.returns('A.manager', 'a manager that changes nothing in it adds no trace',
    $$UPDATE harvest_settings SET target_tons = 42, min_wage_rate = 24 WHERE orchard_id = {A}
      RETURNING min_wage_rate || ' ' || jsonb_array_length(min_wage_history)$$, '26.00 1');
SELECT sec_test.returns('A.admin', 'the past cannot be written by hand',
    $$UPDATE harvest_settings SET min_wage_history = '[]'::jsonb WHERE orchard_id = {A} RETURNING (min_wage_history -> 0 ->> 'rate')$$, '25.00');

-- ── Contratos ───────────────────────────────────────────────────────────────
UPDATE public.contracts SET status = 'terminated' WHERE employee_id = sec_test.id_of('A.picker') AND status = 'active';
INSERT INTO public.contracts (employee_id, orchard_id, type, start_date, hourly_rate, status, notes)
VALUES (sec_test.id_of('A.picker'), sec_test.id_of('A'), 'seasonal', current_date - 30, 27, 'active', 'SecTest rate');

SELECT sec_test.returns('A.hr_admin', 'a rate corrected the day the contract was created leaves no trace',
    $$UPDATE contracts SET hourly_rate = 28 WHERE notes = 'SecTest rate' RETURNING hourly_rate || ' ' || COALESCE(hourly_rate_history::text, 'none')$$, '28.00 none');

UPDATE public.contracts SET hourly_rate = 28, created_at = now() - interval '20 days' WHERE notes = 'SecTest rate';
SELECT sec_test.returns('A.hr_admin', 'lowering it another day keeps the signed one until today',
    $$UPDATE contracts SET hourly_rate = 26 WHERE notes = 'SecTest rate'
      RETURNING hourly_rate || ' ' || (hourly_rate_history = jsonb_build_array(jsonb_build_object('rate', 28.00,
          'until', ((now() AT TIME ZONE 'Pacific/Auckland')::date)::text)))$$, '26.00 true');
UPDATE public.contracts SET hourly_rate = 26 WHERE notes = 'SecTest rate';
SELECT sec_test.returns('A.hr_admin', 'a second change the same day replaces the first',
    $$UPDATE contracts SET hourly_rate = 26.5 WHERE notes = 'SecTest rate'
      RETURNING hourly_rate || ' ' || jsonb_array_length(hourly_rate_history) || ' ' || (hourly_rate_history -> 0 ->> 'rate')$$, '26.50 1 28.00');
SELECT sec_test.returns('A.hr_admin', 'the past of a contract cannot be written by hand',
    $$UPDATE contracts SET hourly_rate_history = NULL, end_date = current_date + 90 WHERE notes = 'SecTest rate'
      RETURNING (hourly_rate_history -> 0 ->> 'rate')$$, '28.00');

-- Días después: la siguiente se añade detrás
ALTER TABLE public.contracts DISABLE TRIGGER trg_contract_rate_history;
UPDATE public.contracts SET hourly_rate_history = jsonb_build_array(jsonb_build_object('rate', 28, 'until', pg_temp.nz(-3))) WHERE notes = 'SecTest rate';
ALTER TABLE public.contracts ENABLE TRIGGER trg_contract_rate_history;
SELECT sec_test.returns('A.hr_admin', 'later changes are added in order',
    $$UPDATE contracts SET hourly_rate = 30 WHERE notes = 'SecTest rate'
      RETURNING hourly_rate || ' ' || (hourly_rate_history -> 0 ->> 'rate') || ' ' || (hourly_rate_history -> 1 ->> 'rate')$$, '30.00 28 26.00');

-- Quien no lee el contrato no lee sus tarifas anteriores
SELECT sec_test.sees('A.team_leader', 'a team leader sees no past rate',
    $$SELECT hourly_rate_history FROM contracts WHERE hourly_rate_history IS NOT NULL$$, 0);
SELECT sec_test.sees('A.payroll_admin', 'payroll reads them, for the pay',
    $$SELECT hourly_rate_history FROM contracts WHERE notes = 'SecTest rate' AND hourly_rate_history IS NOT NULL$$, 1);

SELECT sec_test.record(
    NOT has_function_privilege('authenticated', f, 'EXECUTE') AND NOT has_function_privilege('anon', f, 'EXECUTE'),
    f || ' cannot be called from a session', NULL)
FROM unnest(ARRAY['public.keep_past_min_wage()', 'public.keep_past_contract_rate()', 'public.with_past_rate(jsonb,numeric,numeric,boolean)']) f;

SELECT sec_test.finish();
ROLLBACK;
