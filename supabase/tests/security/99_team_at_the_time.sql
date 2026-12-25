-- =============================================================================
-- 20261224110000: de quién era una persona a una hora dada (fichajes sin señal que
-- llegan cuando RRHH ya la movió). Lo escribe la BD y solo lo lee el servidor.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

-- A.picker: del jefe de equipo A hasta que RRHH lo pasa a team_leader2, y después sin equipo
DO $$ BEGIN PERFORM sec_test.become('A.hr_admin');
    UPDATE public.pickers SET team_leader_id = sec_test.id_of('A.team_leader2') WHERE id = sec_test.id_of('A.picker');
    UPDATE public.pickers SET team_leader_id = NULL WHERE id = sec_test.id_of('A.picker');
    -- Cambiar otra cosa no es cambiar de equipo
    UPDATE public.pickers SET harness_number = '77' WHERE id = sec_test.id_of('A.picker');
END $$;
RESET ROLE;
DO $$ BEGIN PERFORM set_config('request.jwt.claims', '', true); END $$;
SELECT sec_test.record((SELECT count(*) = 2 FROM public.picker_team_changes WHERE picker_id = sec_test.id_of('A.picker')),
    'every change of team is kept, and nothing else', NULL);
-- En la misma transacción los dos cambios tienen la misma hora: se separan
UPDATE public.picker_team_changes SET changed_at = CASE
        WHEN old_team_leader_id = sec_test.id_of('A.team_leader') THEN now() - interval '3 hours' ELSE now() - interval '1 hour' END
WHERE picker_id = sec_test.id_of('A.picker');

SELECT sec_test.record(public.picker_team_leader_at(sec_test.id_of('A.picker'), now() - ago) IS NOT DISTINCT FROM sec_test.id_of(leader),
    'the leader ' || ago || ' ago was ' || COALESCE(leader, 'nobody'), NULL)
FROM (VALUES (interval '10 hours', 'A.team_leader'), (interval '2 hours', 'A.team_leader2'), (interval '10 minutes', NULL)) AS v(ago, leader);
SELECT sec_test.record(public.picker_team_leader_at(sec_test.id_of('B.picker'), now() - interval '30 hours') = sec_test.id_of('B.team_leader'),
    'somebody who never changed: the leader of now', NULL);
SELECT sec_test.record(public.picker_team_leader_at(gen_random_uuid(), now()) IS NULL, 'somebody who does not exist: nobody', NULL);

-- Nadie con sesión la lee ni la escribe (daría permisos de cuando ya no los tiene)
SELECT sec_test.deny(w, 'cannot read the history of teams', $$SELECT 1 FROM picker_team_changes$$)
FROM unnest(ARRAY['A.team_leader', 'A.team_leader2', 'A.manager', 'A.hr_admin', 'A.admin', 'anon']) AS w;
SELECT sec_test.deny(w, 'cannot make up a past team', $$INSERT INTO picker_team_changes (picker_id, old_team_leader_id) VALUES ({B.picker}, {A.team_leader})$$)
FROM unnest(ARRAY['A.team_leader', 'A.manager', 'A.hr_admin', 'A.admin', 'anon']) AS w;
SELECT sec_test.deny(w, 'cannot change or delete it', $$DELETE FROM picker_team_changes$$)
FROM unnest(ARRAY['A.team_leader', 'A.hr_admin', 'A.admin']) AS w;
SELECT sec_test.deny(w, 'cannot ask who led somebody', $$SELECT picker_team_leader_at({A.picker}, now())$$)
FROM unnest(ARRAY['A.team_leader', 'A.manager', 'A.admin', 'anon']) AS w;

-- La regla de siempre no cambia: por la API, el líder de antes no toca nada suyo de antes
SELECT sec_test.deny('A.team_leader', 'by the API, still cannot write attendance of somebody now in another team',
    $$INSERT INTO daily_attendance (picker_id, orchard_id, date, check_in, status)
      VALUES ({B.picker}, {A}, (now() AT TIME ZONE 'Pacific/Auckland')::date, now() - interval '9 hours', 'present')$$);

-- Se va con la persona
DELETE FROM public.daily_attendance WHERE picker_id = sec_test.id_of('A.archived_picker');
INSERT INTO public.picker_team_changes (picker_id, old_team_leader_id) VALUES (sec_test.id_of('A.archived_picker'), NULL);
DELETE FROM public.pickers WHERE id = sec_test.id_of('A.archived_picker');
SELECT sec_test.record(NOT EXISTS (SELECT 1 FROM public.picker_team_changes WHERE picker_id = sec_test.id_of('A.archived_picker')),
    'it goes with the person', NULL);

SELECT sec_test.finish();
ROLLBACK;
