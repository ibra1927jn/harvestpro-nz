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
    $$UPDATE bucket_records SET scanned_at = now() + interval '5 days' WHERE id = {A.bucket}$$, ARRAY['22023']);

-- Una fila vieja con hora futura se tiene que poder corregir y borrar
UPDATE public.bucket_records SET scanned_at = now() + interval '3 days' WHERE id = sec_test.id_of('A.bucket');
SELECT sec_test.allow('A.manager', 'corrects the grade of an old bucket that is in the future',
    $$UPDATE bucket_records SET quality_grade = 'B' WHERE id = {A.bucket}$$);
SELECT sec_test.allow('A.manager', 'moves an old future bucket back to today',
    $$UPDATE bucket_records SET scanned_at = now() WHERE id = {A.bucket}$$);

SELECT sec_test.returns('A.runner', 'uploading in someone else''s name records who really sent it',
    $$INSERT INTO bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
      VALUES ({A}, {A.picker}, {A.runner2}, now(), 'A')
      RETURNING concat_ws('|', scanned_by = {A.runner2}, to_jsonb(bucket_records) ->> 'uploaded_by' = auth.uid()::text)$$, 't|t');
SELECT sec_test.returns('A.runner', 'cannot choose the uploader',
    $$INSERT INTO bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade, uploaded_by)
      VALUES ({A}, {A.picker}, auth.uid(), now(), 'A', {A.runner2})
      RETURNING (uploaded_by = auth.uid())::text$$, 'true');
SELECT sec_test.returns('A.manager', 'correcting a bucket does not change who uploaded it',
    $$UPDATE bucket_records SET quality_grade = 'B', uploaded_by = auth.uid() WHERE id = {A.bucket}
      RETURNING (uploaded_by IS NULL)::text$$, 'true');

SELECT sec_test.finish();
ROLLBACK;
