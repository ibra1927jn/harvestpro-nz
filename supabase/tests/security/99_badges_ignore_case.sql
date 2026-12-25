-- =============================================================================
-- ID de la gente (20261224080000): dos personas no pueden tener el mismo ID
-- cambiando solo mayúsculas o espacios; escrito a mano no se sabría de quién es.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

UPDATE public.pickers SET picker_id = 'SecTest-a12' WHERE id = sec_test.id_of('A.picker');

SELECT sec_test.deny('A.hr_admin', 'cannot add a person whose ID differs from another only in capitals',
    $$INSERT INTO pickers (picker_id, name, orchard_id, role, status) VALUES ('SECTEST-A12', 'SecTest twin', {A}, 'picker', 'active')$$, ARRAY['23505']);
SELECT sec_test.deny('A.team_leader', 'cannot add one that differs only in spaces, also against other orchards',
    $$INSERT INTO pickers (picker_id, name, orchard_id, role, status, team_leader_id) VALUES (' SecTest-a12 ', 'SecTest twin', {A}, 'picker', 'active', {A.team_leader})$$, ARRAY['23505']);
SELECT sec_test.deny('A.hr_admin', 'cannot change an ID into the twin of another',
    $$UPDATE pickers SET picker_id = 'sectest-A12' WHERE id = {B.picker}$$, ARRAY['23505']);
SELECT sec_test.allow('A.hr_admin', 'corrects the capitals of a person''s own ID',
    $$UPDATE pickers SET picker_id = 'SECTEST-A12' WHERE id = {A.picker}$$);
SELECT sec_test.allow('A.hr_admin', 'adds a person with a different ID',
    $$INSERT INTO pickers (picker_id, name, orchard_id, role, status) VALUES ('SecTest-a13', 'SecTest other', {A}, 'picker', 'active')$$);

-- Dos altas a la vez no se veían la una a la otra y entraban las dos (20261224124000):
-- la segunda espera a que se guarde la primera. Esta sesión ya ha dado de alta gente
SELECT sec_test.record(EXISTS (
    SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid() AND mode = 'ExclusiveLock' AND granted
      AND (classid::bigint << 32) | objid::bigint = hashtextextended('pickers.picker_id', 0)
), 'whoever adds a person holds the IDs until it is saved: the twin added meanwhile waits and sees it', NULL);

-- El mismo ID exacto lo sigue parando la clave única: ON CONFLICT funciona igual
SELECT sec_test.allow('A.hr_admin', 'an exact repeat with ON CONFLICT is skipped, not an error',
    $$INSERT INTO pickers (picker_id, name, orchard_id, role, status) VALUES ('SecTest-a12', 'SecTest twin', {A}, 'picker', 'active') ON CONFLICT (picker_id) DO NOTHING$$, 0);

-- Los gemelos que ya hubiera se pueden seguir editando
ALTER TABLE public.pickers DISABLE TRIGGER USER;
UPDATE public.pickers SET picker_id = 'SECTEST-A12' WHERE id = sec_test.id_of('B.picker');
ALTER TABLE public.pickers ENABLE TRIGGER USER;
SELECT sec_test.allow('A.hr_admin', 'edits a person who already had a twin', $$UPDATE pickers SET name = 'SecTest renamed' WHERE id = {A.picker}$$);

SELECT sec_test.finish();
ROLLBACK;
