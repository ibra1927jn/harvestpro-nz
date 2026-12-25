-- =============================================================================
-- Corregir el nombre o el ID (pegatina) de una persona (20261224123000):
--   · el ID que deja queda apuntado con su nombre y la hora: las cubetas escaneadas
--     antes siguen siendo suyas aunque el ID pase a otra persona (record-bucket lo lee);
--   · el nombre corregido por RRHH llega a su cuenta: si no, volvía el malo con el
--     siguiente cambio de la cuenta.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

-- Como ese usuario y sin deshacer: lo que sigue parte de ahí
CREATE FUNCTION sec_test.doing(p_who text, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    PERFORM sec_test.become(p_who);
    EXECUTE sec_test.subst(p_sql);
    PERFORM set_config('role', 'none', true), set_config('request.jwt.claims', '', true);
END $$;
CREATE FUNCTION sec_test.left_ids() RETURNS text LANGUAGE plpgsql AS $$
BEGIN RETURN (SELECT string_agg(r.code || ' ' || p.name, ', ' ORDER BY r.code)
              FROM public.picker_released_codes r JOIN public.pickers p ON p.id = r.picker_id WHERE r.code LIKE 'SecTest-%');
EXCEPTION WHEN undefined_table THEN RETURN 'no table'; END $$;

INSERT INTO public.pickers (picker_id, name, orchard_id, role, status, team_leader_id)
VALUES ('SecTest-b1', 'SecTest wrng', sec_test.id_of('A'), 'picker', 'active', sec_test.id_of('A.team_leader'));
INSERT INTO sec_test.ids SELECT 'person', id FROM public.pickers WHERE picker_id = 'SecTest-b1';

DO $$ BEGIN PERFORM sec_test.doing('A.hr_admin', $q$UPDATE pickers SET picker_id = 'SecTest-b2', name = 'SecTest right' WHERE id = {person}$q$); END $$;
SELECT sec_test.record(sec_test.left_ids() = 'SecTest-b1 SecTest right', 'the ID a person leaves is kept with the person', sec_test.left_ids());
DO $$ BEGIN PERFORM sec_test.doing('A.admin', $q$UPDATE pickers SET name = 'SecTest better' WHERE id = {person}$q$); END $$;
SELECT sec_test.record(sec_test.left_ids() = 'SecTest-b1 SecTest better', 'a change of name leaves no ID behind', sec_test.left_ids());

-- De baja: el ID se libera y se da a otra persona
DO $$ BEGIN PERFORM sec_test.doing('A.hr_admin', $q$UPDATE pickers SET status = 'inactive' WHERE id = {person}$q$); END $$;
SELECT sec_test.deny('A.hr_admin', 'the ID of somebody who left is still taken',
    $$INSERT INTO pickers (picker_id, name, orchard_id, role, status) VALUES ('SecTest-b2', 'SecTest new', {A}, 'picker', 'active')$$, ARRAY['23505']);
DO $$ BEGIN PERFORM sec_test.doing('A.hr_admin', $q$UPDATE pickers SET picker_id = 'SecTest-b2-OLD' WHERE id = {person}$q$); END $$;
SELECT sec_test.allow('A.hr_admin', 'once freed it can be given to somebody new',
    $$INSERT INTO pickers (picker_id, name, orchard_id, role, status) VALUES ('SecTest-b2', 'SecTest new', {A}, 'picker', 'active')$$);

SELECT sec_test.returns(w, 'whoever records buckets can read who had an ID and until when',
    $$SELECT count(*)::text FROM picker_released_codes WHERE code = 'SecTest-b2' AND picker_id = {person} AND released_at <= clock_timestamp()$$, '1')
FROM unnest(ARRAY['A.runner', 'A.team_leader', 'B.manager', 'A.admin', 'A.hr_admin']) AS w;
SELECT sec_test.sees(w, 'reads nothing', $$SELECT 1 FROM picker_released_codes$$, 0) FROM unnest(ARRAY['A.manager@aal1', 'A.inactive_manager']) AS w;
SELECT sec_test.deny('anon', 'reads nothing', $$SELECT 1 FROM picker_released_codes$$);
SELECT sec_test.deny(w, 'cannot change who had an ID', q)
FROM unnest(ARRAY['A.runner', 'A.team_leader', 'A.manager', 'A.hr_admin', 'A.admin']) AS w,
     unnest(ARRAY[
        $$INSERT INTO picker_released_codes (code, picker_id) VALUES ('SecTest-x', {A.picker})$$,
        $$UPDATE picker_released_codes SET picker_id = {B.picker}$$,
        $$DELETE FROM picker_released_codes$$]) AS q;

-- El team leader sigue pudiendo lo de siempre, y también deja rastro
DO $$ BEGIN PERFORM sec_test.doing('A.team_leader', $q$UPDATE pickers SET picker_id = 'SecTest-b3', name = 'SecTest by leader' WHERE id = {person}$q$); END $$;
SELECT sec_test.record(sec_test.left_ids() = 'SecTest-b1 SecTest by leader, SecTest-b2 SecTest by leader, SecTest-b2-OLD SecTest by leader',
    'a team leader still corrects their own team, and it is kept too', sec_test.left_ids());

-- ── Quien tiene cuenta: el nombre es el mismo en los dos sitios ─────────────
DO $$ BEGIN PERFORM sec_test.doing('A.hr_admin', $q$UPDATE pickers SET name = 'SecTest runner right' WHERE id = {A.runner}$q$); END $$;
SELECT sec_test.record(full_name = 'SecTest runner right', 'a name corrected by HR reaches the account', full_name)
FROM public.users WHERE id = sec_test.id_of('A.runner');
UPDATE public.users SET orchard_id = sec_test.id_of('B') WHERE id = sec_test.id_of('A.runner');
SELECT sec_test.record(name = 'SecTest runner right', 'and the wrong name does not come back with the next change of the account', name)
FROM public.pickers WHERE id = sec_test.id_of('A.runner');
-- Lo que otros cambian en la lista no le cambia la cuenta a nadie
DO $$ BEGIN PERFORM sec_test.doing('A.manager', $q$UPDATE pickers SET name = 'SecTest by manager' WHERE id = {A.team_leader}$q$); END $$;
SELECT sec_test.record(full_name IS DISTINCT FROM 'SecTest by manager', 'a name edited by a manager stays in the list', full_name)
FROM public.users WHERE id = sec_test.id_of('A.team_leader');

SELECT sec_test.finish();
ROLLBACK;
