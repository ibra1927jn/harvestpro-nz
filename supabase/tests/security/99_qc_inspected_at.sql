-- =============================================================================
-- Hora de una inspección de calidad (20261224081000): la que dice el móvil, no la
-- de llegada; nunca futura; una app que no la mande sigue funcionando.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

CREATE FUNCTION sec_test.made_at(p_sent timestamptz) RETURNS timestamptz LANGUAGE sql AS $$
    INSERT INTO public.qc_inspections (orchard_id, picker_id, inspector_id, grade, inspected_at)
    VALUES (sec_test.id_of('A'), sec_test.id_of('A.picker'), sec_test.id_of('A.qc_inspector'), 'B', p_sent)
    RETURNING inspected_at;
$$;
SELECT sec_test.record(sec_test.made_at(now() - interval '16 hours') = now() - interval '16 hours', 'an inspection sent the next day keeps the time it was made', NULL);
SELECT sec_test.record(sec_test.made_at(now() + interval '3 hours') = now(), 'a phone with a clock ahead does not write in the future', NULL);
SELECT sec_test.record(sec_test.made_at(NULL) = now(), 'without a time it takes the time of the server', NULL);
SELECT sec_test.allow('A.qc_inspector', 'an app that does not send the time still saves',
    $$INSERT INTO qc_inspections (orchard_id, picker_id, inspector_id, grade) VALUES ({A}, {A.picker}, {A.qc_inspector}, 'A')$$);
SELECT sec_test.record((SELECT bool_and(inspected_at IS NOT NULL) FROM public.qc_inspections), 'every inspection has its time', NULL);

SELECT sec_test.finish();
ROLLBACK;
