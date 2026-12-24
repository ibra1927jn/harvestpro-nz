-- =============================================================================
-- Hora de los cambios de un bin (20261224061000):
--   · status_at guarda cuándo cambió (hora del móvil), nunca en el futuro;
--   · una app sin esa hora sigue funcionando: vale la del servidor;
--   · fill_started_at marca el llenado en curso: un bin vaciado empieza de cero.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

CREATE FUNCTION sec_test.bin(p_what text) RETURNS timestamptz LANGUAGE sql AS $$
    SELECT CASE p_what WHEN 'status_at' THEN status_at ELSE fill_started_at END
    FROM public.bins WHERE id = '5ec7e575-0000-4000-8000-0000000b1001';
$$;

SELECT sec_test.allow('A.runner', 'registers a scanned bin with the time of the phone',
    $$INSERT INTO bins (id, orchard_id, bin_code, status, status_at)
      VALUES (gen_random_uuid(), {A}, 'SECTEST-T0', 'partial', now() - interval '2 hours')$$);
INSERT INTO public.bins (id, orchard_id, bin_code, status, status_at)
VALUES ('5ec7e575-0000-4000-8000-0000000b1001', sec_test.id_of('A'), 'SECTEST-T1', 'partial', now() - interval '3 hours');
SELECT sec_test.record(sec_test.bin('fill') = now() - interval '3 hours', 'registering in use starts its first fill', sec_test.bin('fill')::text);

UPDATE public.bins SET status = 'full', status_at = now() - interval '2 hours' WHERE id = '5ec7e575-0000-4000-8000-0000000b1001';
SELECT sec_test.record(sec_test.bin('status_at') = now() - interval '2 hours', 'keeps the time of the phone', sec_test.bin('status_at')::text);
SELECT sec_test.record(sec_test.bin('fill') = now() - interval '3 hours', 'filling it up does not start another fill', sec_test.bin('fill')::text);

UPDATE public.bins SET status = 'empty', status_at = now() - interval '90 minutes' WHERE id = '5ec7e575-0000-4000-8000-0000000b1001';
UPDATE public.bins SET status = 'partial', status_at = now() - interval '1 hour' WHERE id = '5ec7e575-0000-4000-8000-0000000b1001';
SELECT sec_test.record(sec_test.bin('fill') = now() - interval '1 hour', 'an emptied bin starts a new fill when it is used again', sec_test.bin('fill')::text);

UPDATE public.bins SET status = 'collected' WHERE id = '5ec7e575-0000-4000-8000-0000000b1001';
SELECT sec_test.record(sec_test.bin('status_at') = now(), 'a change without its time takes the time of the server', sec_test.bin('status_at')::text);

UPDATE public.bins SET status = 'empty', status_at = now() + interval '5 hours' WHERE id = '5ec7e575-0000-4000-8000-0000000b1001';
SELECT sec_test.record(sec_test.bin('status_at') = now(), 'a phone with a clock ahead cannot block later changes', sec_test.bin('status_at')::text);

-- ── Un bin dado de baja que vuelve a escanearse ─────────────────────────────
UPDATE public.bins SET status = 'partial', deleted_at = now() WHERE id = '5ec7e575-0000-4000-8000-0000000b1001';
SELECT sec_test.allow('A.runner', 'uses a retired bin again when its sticker is scanned',
    $$UPDATE bins SET deleted_at = NULL, status = 'partial', filled_at = NULL, status_at = now() - interval '20 minutes'
      WHERE id = '5ec7e575-0000-4000-8000-0000000b1001' AND deleted_at IS NOT NULL$$);
SELECT sec_test.deny('B.runner', 'cannot bring back a bin of another orchard',
    $$UPDATE bins SET deleted_at = NULL WHERE id = '5ec7e575-0000-4000-8000-0000000b1001'$$);
UPDATE public.bins SET deleted_at = NULL, status = 'partial', status_at = now() - interval '20 minutes' WHERE id = '5ec7e575-0000-4000-8000-0000000b1001';
SELECT sec_test.record(sec_test.bin('fill') = now() - interval '20 minutes', 'a retired bin used again starts a new fill', sec_test.bin('fill')::text);

SELECT sec_test.finish();
ROLLBACK;
