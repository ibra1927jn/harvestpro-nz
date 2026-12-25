-- =============================================================================
-- db-6 (parte): hora de la cubeta y quién la subió (20261224021000_bucket_uploader)
--
-- scanned_by se guarda tal como llega (la cola sin conexión de un dispositivo
-- compartido lo manda); uploaded_by lo pone la BD y no se puede fingir. Escanearse
-- a uno mismo sigue permitido: es una decisión del negocio, no se prueba aquí.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

SELECT sec_test.deny(w, 'cannot record a bucket dated 5 days ahead',
    $$INSERT INTO bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
      VALUES ({A}, {A.picker}, auth.uid(), now() + interval '5 days', 'A')$$, ARRAY['22023'])
FROM unnest(ARRAY['A.runner', 'A.team_leader', 'A.manager', 'A.admin']) AS w;
SELECT sec_test.deny('A.runner', 'cannot record a bucket 11 minutes ahead',
    $$INSERT INTO bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
      VALUES ({A}, {A.picker}, auth.uid(), now() + interval '11 minutes', 'A')$$, ARRAY['22023']);
SELECT sec_test.allow('A.runner', 'a phone 9 minutes fast can still scan',
    $$INSERT INTO bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
      VALUES ({A}, {A.picker}, auth.uid(), now() + interval '9 minutes', 'A')$$);
SELECT sec_test.allow('A.runner', 'a scan made offline two days ago still goes in',
    $$INSERT INTO bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
      VALUES ({A}, {A.picker}, auth.uid(), now() - interval '2 days', 'A')$$);
SELECT sec_test.deny('A.manager', 'cannot move a bucket into the future',
    $$UPDATE bucket_records SET scanned_at = now() + interval '5 days' WHERE id = {A.bucket}$$);

-- Una fila vieja con hora futura se tiene que poder corregir y quitar
UPDATE public.bucket_records SET scanned_at = now() + interval '3 days', uploaded_by = sec_test.id_of('A.runner') WHERE id = sec_test.id_of('A.bucket');
SELECT sec_test.returns('A.manager', 'moves an old bucket that is in the future to its owner',
    $$SELECT correct_buckets('reassign', ARRAY[{A.bucket}], {A.picker}, 'Wrong phone clock', {A.team_leader})$$, '1');
SELECT sec_test.returns('A.manager', 'takes an old bucket that is in the future out of the pay',
    $$SELECT correct_buckets('remove', ARRAY[{A.bucket}], {A.picker}, 'Wrong phone clock')$$, '1');

SELECT sec_test.returns('A.runner', 'uploading in someone else''s name records who really sent it',
    $$INSERT INTO bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
      VALUES ({A}, {A.picker}, {A.runner2}, now(), 'A')
      RETURNING concat_ws('|', scanned_by = {A.runner2}, to_jsonb(bucket_records) ->> 'uploaded_by' = auth.uid()::text)$$, 't|t');
SELECT sec_test.returns('A.runner', 'cannot choose the uploader',
    $$INSERT INTO bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade, uploaded_by)
      VALUES ({A}, {A.picker}, auth.uid(), now(), 'A', {A.runner2})
      RETURNING (uploaded_by = auth.uid())::text$$, 'true');
DO $$ BEGIN
    PERFORM sec_test.become('A.manager');
    PERFORM public.correct_buckets('reassign', ARRAY[sec_test.id_of('A.bucket')], sec_test.id_of('A.picker'), 'Wrong person', sec_test.id_of('A.team_leader'));
END $$;
RESET ROLE;
SELECT sec_test.record((SELECT picker_id = sec_test.id_of('A.team_leader') AND uploaded_by = sec_test.id_of('A.runner')
                        FROM public.bucket_records WHERE id = sec_test.id_of('A.bucket')),
    'correcting a bucket does not change who uploaded it', NULL);

SELECT sec_test.finish();
ROLLBACK;
