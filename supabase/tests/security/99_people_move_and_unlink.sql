-- =============================================================================
-- 20261224100000: un manager solo desvincula o archiva a gente de SU huerto.
-- 20261224101000: quien cambia de equipo sale de la fila activa del equipo anterior.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

-- ── Desvincular (users.orchard_id) ──────────────────────────────────────────
SELECT sec_test.allow('A.manager', 'unlinks a team leader of own orchard', $$UPDATE users SET orchard_id = NULL WHERE id = {A.team_leader2}$$);
SELECT sec_test.deny('A.manager', 'cannot unlink a ' || r || ' who works in another orchard',
    'UPDATE users SET orchard_id = NULL WHERE id = {B.' || r || '}')
FROM unnest(ARRAY['team_leader', 'runner', 'qc_inspector', 'logistics']) AS r;
SELECT sec_test.allow('A.admin', 'can still take anyone out of an orchard', $$UPDATE users SET orchard_id = NULL WHERE id = {B.runner}$$);
SELECT sec_test.allow('A.manager', 'can still link field staff to own orchard', $$UPDATE users SET orchard_id = {A} WHERE id = {B.runner}$$);

-- ── La ficha (pickers) ──────────────────────────────────────────────────────
-- Persona de campo del otro huerto sin cuenta (no la frena guard_user_changes)
DO $$
DECLARE k text; v_id uuid;
BEGIN
    FOREACH k IN ARRAY ARRAY['A', 'B'] LOOP
        INSERT INTO public.pickers (picker_id, name, orchard_id, role, status)
        VALUES ('SECTEST-NOACC-' || k, 'SecTest runner without account', sec_test.id_of(k), 'bucket_runner', 'active')
        RETURNING id INTO v_id;
        INSERT INTO sec_test.ids VALUES (k || '.noaccount', v_id);
    END LOOP;
END $$;
SELECT sec_test.deny('A.manager', 'cannot take the file of someone of another orchard out of it',
    'UPDATE pickers SET orchard_id = NULL WHERE id = {B.' || k || '}')
FROM unnest(ARRAY['team_leader', 'runner', 'noaccount', 'picker']) AS k;
SELECT sec_test.deny('A.manager', 'cannot archive someone of another orchard',
    'UPDATE pickers SET status = ''archived'' WHERE id = {B.' || k || '}')
FROM unnest(ARRAY['team_leader', 'runner', 'noaccount']) AS k;
SELECT sec_test.deny('A.manager', 'cannot mark someone of another orchard as deleted', $$UPDATE pickers SET deleted_at = now() WHERE id = {B.noaccount}$$);
SELECT sec_test.allow('A.manager', 'archives a runner of own orchard', $$UPDATE pickers SET status = 'archived', orchard_id = NULL WHERE id = {A.noaccount}$$);
SELECT sec_test.returns('A.manager', 'unlinking someone of own orchard archives their file',
    $$WITH u AS (UPDATE users SET orchard_id = NULL WHERE id = {A.team_leader2} RETURNING id) SELECT count(*)::text FROM u$$, '1');

-- ── Cambio de equipo: fuera de la fila del equipo anterior ──────────────────
DO $$
DECLARE v_id uuid;
BEGIN
    INSERT INTO public.row_assignments (orchard_id, row_number, assigned_pickers, team_leader_id, status)
    VALUES (sec_test.id_of('A'), 41, ARRAY[sec_test.id_of('A.picker'), sec_test.id_of('A.team_leader')], sec_test.id_of('A.team_leader'), 'active')
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.row_old', v_id);
    INSERT INTO public.row_assignments (orchard_id, row_number, assigned_pickers, team_leader_id, status)
    VALUES (sec_test.id_of('A'), 42, ARRAY[sec_test.id_of('A.picker')], sec_test.id_of('A.team_leader'), 'completed')
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.row_done', v_id);
    UPDATE public.pickers SET current_row = 41 WHERE id = sec_test.id_of('A.picker');
END $$;

-- Como RRHH de verdad (sin deshacer): después se mira cómo ha quedado
DO $$ BEGIN PERFORM sec_test.become('A.hr_admin');
    UPDATE public.pickers SET team_leader_id = (SELECT id FROM public.pickers WHERE name = 'SecTest A.team_leader2') WHERE current_row = 41 AND role = 'picker'; END $$;
RESET ROLE;
SELECT sec_test.record((SELECT team_leader_id = sec_test.id_of('A.team_leader2') FROM public.pickers WHERE id = sec_test.id_of('A.picker')),
    'HR moves a picker to another team', NULL);
SELECT sec_test.record((SELECT assigned_pickers = ARRAY[sec_test.id_of('A.team_leader')] FROM public.row_assignments WHERE id = sec_test.id_of('A.row_old')),
    'the person leaves the active row of the old team; the rest stay', (SELECT assigned_pickers::text FROM public.row_assignments WHERE id = sec_test.id_of('A.row_old')));
SELECT sec_test.record((SELECT sec_test.id_of('A.picker') = ANY (assigned_pickers) FROM public.row_assignments WHERE id = sec_test.id_of('A.row_done')),
    'finished rows keep who worked there', NULL);
SELECT sec_test.record((SELECT current_row = 0 FROM public.pickers WHERE id = sec_test.id_of('A.picker')),
    'the person has no row until the new team gives one', (SELECT current_row::text FROM public.pickers WHERE id = sec_test.id_of('A.picker')));
SELECT sec_test.record((SELECT count(*) = 1 FROM public.bucket_records WHERE id = sec_test.id_of('A.bucket') AND picker_id = sec_test.id_of('A.picker'))
    AND (SELECT count(*) = 1 FROM public.daily_attendance WHERE id = sec_test.id_of('A.att') AND picker_id = sec_test.id_of('A.picker')),
    'buckets and shifts already recorded stay', NULL);

SELECT sec_test.finish();
ROLLBACK;
