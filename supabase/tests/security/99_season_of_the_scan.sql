-- =============================================================================
-- Cambio de temporada:
--   · la variedad de una cubeta sale de la temporada en que se escaneó, aunque
--     llegue después de cerrarla o de abrir otra (20261224082000);
--   · al abrir una temporada se retiran las filas asignadas antes de que empiece,
--     y solo esas (20261224083000).
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

-- Un huerto con una temporada abierta hace un mes. La fila 901 es Kordia
UPDATE public.harvest_seasons SET deleted_at = now() WHERE orchard_id = sec_test.id_of('A') AND id <> sec_test.id_of('A.season');
UPDATE public.harvest_seasons SET status = 'active' WHERE id = sec_test.id_of('A.season');
UPDATE public.harvest_seasons SET start_date = (now() AT TIME ZONE 'Pacific/Auckland')::date - 30 WHERE id = sec_test.id_of('A.season');
CREATE FUNCTION sec_test.plant(p_season uuid, p_variety text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_block uuid;
BEGIN
    INSERT INTO public.orchard_blocks (orchard_id, season_id, name) VALUES (sec_test.id_of('A'), p_season, 'SecTest ' || p_variety) RETURNING id INTO v_block;
    INSERT INTO public.block_rows (block_id, row_number, variety) VALUES (v_block, 901, p_variety);
END $$;
SELECT sec_test.plant(sec_test.id_of('A.season'), 'Kordia');
-- Abierta desde el principio (no desde esta transacción), si la columna ya existe
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'harvest_seasons' AND column_name = 'activated_at') THEN
        ALTER TABLE public.harvest_seasons DISABLE TRIGGER USER;
        UPDATE public.harvest_seasons SET activated_at = now() - interval '30 days' WHERE id = sec_test.id_of('A.season');
        ALTER TABLE public.harvest_seasons ENABLE TRIGGER USER;
    END IF;
END $$;

CREATE FUNCTION sec_test.variety_at(p_when timestamptz) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_id uuid; v_variety text;
BEGIN
    INSERT INTO public.bucket_records (orchard_id, picker_id, scanned_by, row_number, scanned_at)
    VALUES (sec_test.id_of('A'), sec_test.id_of('A.picker'), sec_test.id_of('A.runner'), 901, p_when)
    RETURNING id, variety INTO v_id, v_variety;
    DELETE FROM public.bucket_records WHERE id = v_id; -- la misma hora se prueba varias veces
    RETURN COALESCE(v_variety, 'none');
END $$;
CREATE FUNCTION sec_test.is(p_got text, p_want text, p_label text) RETURNS text LANGUAGE sql AS $$
    SELECT sec_test.record(p_got = p_want, p_label, format('got %s, wanted %s', p_got, p_want));
$$;
SELECT sec_test.is(sec_test.variety_at(now() - interval '2 hours'), 'Kordia', 'with the season open: its variety');

-- ── Filas asignadas: ayer, hoy, y a mano ────────────────────────────────────
INSERT INTO public.row_assignments (id, orchard_id, team_leader_id, row_number, status, assigned_at, assigned_pickers) VALUES
    ('5ec7e575-0000-4000-8000-0000000a0001', sec_test.id_of('A'), sec_test.id_of('A.team_leader'), 901, 'active', now() - interval '3 days', ARRAY[sec_test.id_of('A.picker')]),
    ('5ec7e575-0000-4000-8000-0000000a0002', sec_test.id_of('A'), sec_test.id_of('A.manager'), 902, 'active', now(), '{}');
UPDATE public.pickers SET current_row = 901 WHERE id = sec_test.id_of('A.picker');
INSERT INTO public.pickers (id, picker_id, name, orchard_id, role, status, current_row)
VALUES ('5ec7e575-0000-4000-8000-0000000a0003', 'SECTEST-R902', 'SecTest today', sec_test.id_of('A'), 'picker', 'active', 902);

-- ── Se cierra ────────────────────────────────────────────────────────────────
SELECT sec_test.become('A.manager');
SELECT close_harvest_season(sec_test.id_of('A.season'));
RESET ROLE;
SELECT sec_test.is(sec_test.variety_at(now() - interval '1 hour'), 'Kordia', 'sent after the season was closed: still its variety');

-- ── Se abre otra el mismo día, con otra variedad en la misma fila ──────────
INSERT INTO sec_test.ids VALUES ('A.next', gen_random_uuid());
INSERT INTO public.harvest_seasons (id, orchard_id, name, start_date, status)
VALUES (sec_test.id_of('A.next'), sec_test.id_of('A'), 'SecTest next', (now() AT TIME ZONE 'Pacific/Auckland')::date, 'planning');
SELECT sec_test.plant(sec_test.id_of('A.next'), 'Lapins');
SELECT sec_test.is(sec_test.variety_at(now() - interval '1 hour'), 'Kordia', 'a season being planned does not count');
SELECT sec_test.become('A.manager');
SELECT activate_harvest_season(sec_test.id_of('A.next'));
RESET ROLE;
SELECT sec_test.is(sec_test.variety_at(now() - interval '1 hour'), 'Kordia', 'scanned that morning, before the change: the old season');
SELECT sec_test.is(sec_test.variety_at(now()), 'Lapins', 'scanned after the change: the new one');

SELECT sec_test.is((SELECT status || ' ' || (ended_at IS NOT NULL) FROM public.row_assignments WHERE id = '5ec7e575-0000-4000-8000-0000000a0001'), 'moved true', 'a row assigned before the new season is retired');
SELECT sec_test.is((SELECT current_row::text FROM public.pickers WHERE id = sec_test.id_of('A.picker')), '0', 'and nobody stays on it');
SELECT sec_test.is((SELECT status FROM public.row_assignments WHERE id = '5ec7e575-0000-4000-8000-0000000a0002'), 'active', 'a row assigned today stays');
SELECT sec_test.is((SELECT current_row::text FROM public.pickers WHERE id = '5ec7e575-0000-4000-8000-0000000a0003'), '902', 'and so do its people');

-- ── Era la que no era: se vuelve a la anterior ──────────────────────────────
SELECT sec_test.become('A.manager');
SELECT activate_harvest_season(sec_test.id_of('A.season'));
RESET ROLE;
SELECT sec_test.is(sec_test.variety_at(now()), 'Kordia', 'back to the first season: its variety again');
SELECT sec_test.is(sec_test.variety_at(now() - interval '1 hour'), 'Kordia', 'also for what was scanned before the mix-up');

-- ── Una que empieza la semana que viene, abierta antes de tiempo ────────────
UPDATE public.harvest_seasons SET start_date = start_date + 7, end_date = NULL WHERE id = sec_test.id_of('A.next');
SELECT sec_test.become('A.manager');
SELECT activate_harvest_season(sec_test.id_of('A.next'));
RESET ROLE;
SELECT sec_test.is((SELECT status FROM public.row_assignments WHERE id = '5ec7e575-0000-4000-8000-0000000a0002'), 'active', 'opening a future season during the day does not wipe today''s rows');


-- ── Una que empezó hace días y se abre tarde ────────────────────────────────
UPDATE public.harvest_seasons SET status = 'closed' WHERE id = sec_test.id_of('A.next');
UPDATE public.harvest_seasons SET start_date = start_date - 10, end_date = NULL WHERE id = sec_test.id_of('A.next');
UPDATE public.harvest_seasons SET status = 'active' WHERE id = sec_test.id_of('A.next');
SELECT sec_test.is(sec_test.variety_at(now() - interval '26 hours'), 'Lapins', 'scanned after the start date the manager gave it: that season');
SELECT sec_test.is(sec_test.variety_at(now() - interval '9 days'), 'Kordia', 'scanned before that date: the previous one');

SELECT sec_test.deny('A.manager', 'cannot rewrite when a season was opened',
    $$WITH u AS (UPDATE harvest_seasons SET activated_at = NULL WHERE id = {A.next} RETURNING activated_at) SELECT 1 / (SELECT count(*) FROM u WHERE activated_at IS NULL)$$, ARRAY['22012']);

SELECT sec_test.finish();
ROLLBACK;
