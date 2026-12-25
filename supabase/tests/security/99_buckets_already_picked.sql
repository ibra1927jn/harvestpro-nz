-- =============================================================================
-- Cuántas cubetas ya recogidas toca un cambio (migración 20261224121000):
--   · buckets_priced_today: las de hoy cuyo precio cambia al cambiar el de hoy;
--   · buckets_keeping_variety: las que se quedan con la variedad (y el precio) de
--     antes al corregir la variedad de unas filas.
-- Cada uno cuenta solo lo que puede leer.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

-- Hoy en A: 4 Lapins (con su precio, escrita de dos formas), 2 Rainier y 1 sin variedad (al general).
-- No cuentan: la rechazada, la quitada, la de ayer ni la de otro huerto.
DO $$
DECLARE v_block uuid;
BEGIN
    DELETE FROM public.bucket_records WHERE orchard_id IN (sec_test.id_of('A'), sec_test.id_of('B')) AND scanned_at > now() - interval '2 days';
    UPDATE public.harvest_seasons SET start_date = (now() AT TIME ZONE 'Pacific/Auckland')::date - 30 WHERE id = sec_test.id_of('A.season');
    INSERT INTO public.piece_rates (orchard_id, variety, effective_date, piece_rate) VALUES
        (sec_test.id_of('A'), NULL, (now() AT TIME ZONE 'Pacific/Auckland')::date - 5, 6.5),
        (sec_test.id_of('A'), 'LAPINS', (now() AT TIME ZONE 'Pacific/Auckland')::date - 5, 8);
    INSERT INTO public.orchard_blocks (orchard_id, season_id, name) VALUES (sec_test.id_of('A'), sec_test.id_of('A.season'), 'SecTest picked') RETURNING id INTO v_block;
    INSERT INTO sec_test.ids VALUES ('A.picked_block', v_block);
    INSERT INTO public.block_rows (block_id, row_number, variety) VALUES (v_block, 901, 'Sweetheart'), (v_block, 902, 'Sweetheart');
END $$;
INSERT INTO public.bucket_records (orchard_id, picker_id, scanned_by, scanned_at, row_number, variety, quality_grade, deleted_at)
SELECT sec_test.id_of(o), sec_test.id_of(o || '.picker'), sec_test.id_of(o || '.runner'), now() - ms * interval '1 millisecond' - days * interval '1 day', row_number, variety, grade, gone
FROM (VALUES
    ('A', 1, 0, 901, 'Lapins', 'A', NULL::timestamptz), ('A', 2, 0, 901, 'Lapins', 'B', NULL), ('A', 3, 0, 902, ' lapins ', 'A', NULL), ('A', 4, 0, NULL, 'Lapins', 'A', NULL),
    ('A', 5, 0, 901, 'Lapins', 'reject', NULL), ('A', 6, 0, 901, 'Lapins', 'A', now()), ('A', 7, 40, 901, 'Lapins', 'A', NULL),
    ('A', 8, 0, NULL, 'Rainier', 'A', NULL), ('A', 9, 0, NULL, 'Rainier', 'A', NULL),
    ('B', 10, 0, 901, 'Lapins', 'A', NULL)
) AS v(o, ms, days, row_number, variety, grade, gone);
-- El trigger da variedad a la que llega sin ella: esta es de cuando la fila no la tenía
INSERT INTO public.bucket_records (orchard_id, picker_id, scanned_by, scanned_at, row_number, quality_grade)
VALUES (sec_test.id_of('A'), sec_test.id_of('A.picker'), sec_test.id_of('A.runner'), now() - interval '11 milliseconds', 999, 'A');
UPDATE public.bucket_records SET row_number = 901, variety = NULL WHERE orchard_id = sec_test.id_of('A') AND row_number = 999;

-- ── El precio de hoy ────────────────────────────────────────────────────────
SELECT sec_test.returns(w, 'today''s price of a variety: its buckets of today, however it is written', $$SELECT buckets_priced_today({A}, ' lapins')$$, '4')
FROM unnest(ARRAY['A.manager', 'A.admin', 'B.admin']) AS w;
SELECT sec_test.returns('A.manager', 'a variety that is paid the general price', $$SELECT buckets_priced_today({A}, 'Rainier')$$, '2');
SELECT sec_test.returns('A.manager', 'the general price: only those without a price of their own', $$SELECT buckets_priced_today({A}, NULL)$$, '3');
SELECT sec_test.returns('A.manager', 'nothing picked of it today', $$SELECT buckets_priced_today({A}, 'Kordia')$$, '0');
SELECT sec_test.returns(w, 'counts nothing of an orchard they cannot read', $$SELECT buckets_priced_today({A}, 'Lapins')$$, '0')
FROM unnest(ARRAY['B.manager', 'A.manager@aal1', 'A.inactive_manager']) AS w;
SELECT sec_test.deny('anon', 'cannot count buckets', $$SELECT buckets_priced_today({A}, NULL)$$);

-- ── La variedad de unas filas ───────────────────────────────────────────────
SELECT sec_test.returns(w, 'one row: what was picked there this season with another variety',
    $$SELECT string_agg(COALESCE(variety, '-') || buckets, ',' ORDER BY variety) FROM buckets_keeping_variety({A.picked_block}, 901, 901, 'sweetheart ')$$, 'Lapins2,-1')
FROM unnest(ARRAY['A.manager', 'A.admin']) AS w;
SELECT sec_test.returns('A.manager', 'several rows, the same variety written in two ways counts once',
    $$SELECT string_agg(COALESCE(variety, '-') || buckets, ',' ORDER BY variety) FROM buckets_keeping_variety({A.picked_block}, 901, 902, 'Sweetheart')$$, 'Lapins3,-1');
SELECT sec_test.returns('A.manager', 'taking the variety off: those with one keep it',
    $$SELECT string_agg(COALESCE(variety, '-') || buckets, ',' ORDER BY variety) FROM buckets_keeping_variety({A.picked_block}, 901, 901, NULL)$$, 'Lapins2');
SELECT sec_test.returns('B.manager', 'counts nothing of another orchard',
    $$SELECT count(*)::text FROM buckets_keeping_variety({A.picked_block}, 901, 902, 'Sweetheart')$$, '0');
SELECT sec_test.deny('anon', 'cannot count buckets of rows', $$SELECT * FROM buckets_keeping_variety({A.picked_block}, 901, 902, 'Sweetheart')$$);

SELECT sec_test.finish();
ROLLBACK;
