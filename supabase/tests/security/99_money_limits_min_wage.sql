-- =============================================================================
-- Importes imposibles y salario mínimo de la empresa
-- (migraciones 20261224090000_money_limits_and_min_wage_roles y 20261224092000_past_rates_repair)
-- El mínimo por hora solo lo cambian admin, RRHH y nómina: el guardado de un
-- manager deja el que había y guarda el resto. Topes: 100 por cubeta, 200 por hora.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

UPDATE public.harvest_settings SET min_wage_rate = 25, target_tons = 40, piece_rate = 6.5 WHERE orchard_id = sec_test.id_of('A');

-- ── El mínimo por hora ──────────────────────────────────────────────────────
SELECT sec_test.returns('A.manager', 'saves the target but keeps the minimum wage it cannot change',
    $$UPDATE harvest_settings SET target_tons = 55, min_wage_rate = 23.95 WHERE orchard_id = {A}
      RETURNING target_tons || ' / ' || min_wage_rate$$, '55.00 / 25.00');
SELECT sec_test.returns('A.manager', 'raising it is not possible either',
    $$UPDATE harvest_settings SET min_wage_rate = 90 WHERE orchard_id = {A} RETURNING min_wage_rate::text$$, '25.00');
-- El guardado de la app es un upsert: el INSERT previo no debe colar otro valor
SELECT sec_test.returns('A.manager', 'same through an upsert, as the app saves',
    $$INSERT INTO harvest_settings (orchard_id, target_tons, min_wage_rate) VALUES ({A}, 60, 23.95)
      ON CONFLICT (orchard_id) DO UPDATE SET target_tons = EXCLUDED.target_tons, min_wage_rate = EXCLUDED.min_wage_rate
      RETURNING target_tons || ' / ' || min_wage_rate$$, '60.00 / 25.00');
SELECT sec_test.returns('A.admin', 'changes the minimum wage',
    $$UPDATE harvest_settings SET min_wage_rate = 26 WHERE orchard_id = {A} RETURNING min_wage_rate::text$$, '26.00');

-- Borrar la fila y volver a darla de alta cambiaba el mínimo (y perdía los anteriores)
SELECT sec_test.returns('A.manager', 'cannot delete the settings row to write the minimum wage again',
    $$WITH d AS (DELETE FROM harvest_settings WHERE orchard_id = {A} RETURNING 1) SELECT count(*)::text FROM d$$, '0');
SELECT sec_test.returns('A.admin', 'an admin can delete it',
    $$WITH d AS (DELETE FROM harvest_settings WHERE orchard_id = {A} RETURNING 1) SELECT count(*)::text FROM d$$, '1');

-- ── Topes ───────────────────────────────────────────────────────────────────
SELECT sec_test.deny('A.manager', 'cannot set 650 per bucket',
    $$INSERT INTO piece_rates (orchard_id, variety, effective_date, piece_rate)
      VALUES ({A}, 'SecTest Limit', (now() AT TIME ZONE 'Pacific/Auckland')::date, 650)$$, ARRAY['23514']);
SELECT sec_test.allow('A.manager', 'sets 6.50 per bucket',
    $$INSERT INTO piece_rates (orchard_id, variety, effective_date, piece_rate)
      VALUES ({A}, 'SecTest Limit', (now() AT TIME ZONE 'Pacific/Auckland')::date, 6.5)$$);
SELECT sec_test.deny('A.manager', 'cannot leave 650 as the saved general price',
    $$UPDATE harvest_settings SET piece_rate = 650 WHERE orchard_id = {A}$$, ARRAY['23514']);
SELECT sec_test.deny('A.admin', 'cannot set a minimum wage of 2395',
    $$UPDATE harvest_settings SET min_wage_rate = 2395 WHERE orchard_id = {A}$$, ARRAY['23514']);
SELECT sec_test.deny('A.hr_admin', 'cannot create a contract at 2550 an hour',
    $$INSERT INTO contracts (employee_id, orchard_id, type, start_date, hourly_rate, status)
      VALUES ({A.picker}, {A}, 'seasonal', current_date, 2550, 'active')$$, ARRAY['23514']);
SELECT sec_test.allow('A.hr_admin', 'creates a contract at 25.50 an hour',
    $$INSERT INTO contracts (employee_id, orchard_id, type, start_date, hourly_rate, status)
      VALUES ({A.picker}, {A}, 'seasonal', current_date, 25.5, 'active')$$);

SELECT sec_test.record(
    NOT has_function_privilege('authenticated', 'public.keep_min_wage_for_other_roles()', 'EXECUTE'),
    'keep_min_wage_for_other_roles cannot be called from a session', NULL);

SELECT sec_test.finish();
ROLLBACK;
