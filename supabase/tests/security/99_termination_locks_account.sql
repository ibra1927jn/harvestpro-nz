-- =============================================================================
-- db-2: dar de baja a una persona de campo cierra también su cuenta
-- (20261224011000_termination_locks_account). La pantalla de RRHH, para quien
-- está en la plantilla, escribe pickers.status y no users.is_active: las pruebas
-- siguen esa misma vía (UPDATE pickers), en los dos sentidos.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

DO $$ BEGIN
    PERFORM sec_test.make_user('A.gone_runner', 'runner', 'A', false);
    DELETE FROM auth.sessions WHERE user_id IN (sec_test.id_of('A.runner'), sec_test.id_of('A.runner2'), sec_test.id_of('A.team_leader'));
    INSERT INTO auth.sessions (id, user_id, created_at, updated_at)
    SELECT gen_random_uuid(), sec_test.id_of(k), now(), now() FROM unnest(ARRAY['A.runner', 'A.runner2', 'A.team_leader']) AS k;
END $$;

-- cuenta activa | baneada | sesiones | estado en plantilla | con fecha de baja
CREATE FUNCTION sec_test.person_state(p_id uuid) RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    SELECT concat_ws('|',
        COALESCE((SELECT is_active::text FROM public.users WHERE id = p_id), 'no account'),
        COALESCE((SELECT banned_until > now() + interval '50 years' FROM auth.users WHERE id = p_id), false),
        (SELECT count(*) FROM auth.sessions WHERE user_id = p_id),
        (SELECT status || CASE WHEN archived_at IS NULL THEN '' ELSE '+date' END FROM public.pickers WHERE id = p_id));
$$;
-- Con la sesión de quien llama (RLS y triggers de verdad), como setActive()
CREATE FUNCTION sec_test.set_status_then_state(p_id uuid, VARIADIC p_status text[]) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE s text;
BEGIN
    FOREACH s IN ARRAY p_status LOOP
        UPDATE public.pickers SET status = s WHERE id = p_id;
        IF NOT FOUND THEN RETURN 'not allowed'; END IF;
    END LOOP;
    RETURN sec_test.person_state(p_id);
END $$;

CREATE FUNCTION sec_test.soft_delete_then_state(p_id uuid) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE public.pickers SET deleted_at = now() WHERE id = p_id;
    RETURN sec_test.person_state(p_id);
END $$;

-- ── Baja desde la pantalla de RRHH ──────────────────────────────────────────
SELECT sec_test.returns('A.hr_admin', 'terminating a runner in the staff list locks the account',
    $$SELECT sec_test.set_status_then_state({A.runner}, 'inactive')$$, 'false|t|0|inactive+date');
SELECT sec_test.returns('A.admin', 'terminating a team leader in the staff list locks the account',
    $$SELECT sec_test.set_status_then_state({A.team_leader}, 'inactive')$$, 'false|t|0|inactive+date');
SELECT sec_test.returns('A.hr_admin', 'archiving also locks the account',
    $$SELECT sec_test.set_status_then_state({A.runner}, 'archived')$$, 'false|t|0|archived+date');
SELECT sec_test.returns('A.hr_admin', 'removing the person from the list also locks the account',
    $$SELECT sec_test.soft_delete_then_state({A.runner})$$, 'false|t|0|archived+date');
DO $$ BEGIN UPDATE public.pickers SET status = 'inactive' WHERE id = sec_test.id_of('A.runner2'); END $$;
SELECT sec_test.record(sec_test.person_state(sec_test.id_of('A.runner2')) = 'false|t|0|inactive+date',
    'server: terminating with the service role / SQL also locks the account', sec_test.person_state(sec_test.id_of('A.runner2')));
DO $$ BEGIN UPDATE public.pickers SET deleted_at = now() WHERE id = sec_test.id_of('B.runner'); END $$;
SELECT sec_test.record(sec_test.person_state(sec_test.id_of('B.runner')) LIKE 'false|t|0|%',
    'server: soft-deleting the person also locks the account', sec_test.person_state(sec_test.id_of('B.runner')));

-- 'archived' rechaza cubetas; 'inactive' no: las que recogió antes de irse y
-- suben tarde (móvil sin cobertura) se tienen que poder guardar y pagar
SELECT sec_test.allow('A.team_leader', 'a bucket picked before a runner was terminated can still be uploaded',
    $$INSERT INTO bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
      VALUES ({A}, {A.runner2}, auth.uid(), now() - interval '2 hours', 'A')$$);
SELECT sec_test.deny('A.runner2', 'the terminated runner cannot upload buckets',
    $$INSERT INTO bucket_records (orchard_id, picker_id, scanned_by, scanned_at, quality_grade)
      VALUES ({A}, {A.picker}, auth.uid(), now() - interval '2 hours', 'A')$$);

-- ── Alta otra vez ───────────────────────────────────────────────────────────
SELECT sec_test.returns('A.hr_admin', 'bringing a runner back unlocks the account',
    $$SELECT sec_test.set_status_then_state({A.gone_runner}, 'active')$$, 'true|f|0|active');
SELECT sec_test.returns('A.hr_admin', 'terminating and bringing back leaves the person as before (without session)',
    $$SELECT sec_test.set_status_then_state({A.runner}, 'inactive', 'active')$$, 'true|f|0|active');
-- Sin huerto, users archivaba a la persona al reactivar la cuenta: manda lo que puso RRHH
DO $$ BEGIN UPDATE public.users SET orchard_id = NULL WHERE id = sec_test.id_of('A.gone_runner'); END $$;
SELECT sec_test.returns('A.hr_admin', 'bringing back a runner without orchard keeps them active',
    $$SELECT sec_test.set_status_then_state({A.gone_runner}, 'active')$$, 'true|f|0|active');

-- ── Lo que no es una baja no toca la cuenta ─────────────────────────────────
SELECT sec_test.returns('A.manager', 'unlinking a runner from the orchard does not lock the account',
    $$WITH u AS (UPDATE users SET orchard_id = NULL WHERE id = {A.runner} RETURNING id)
      SELECT (SELECT count(*) FROM u)::text || '|' || (SELECT is_active::text FROM users WHERE id = {A.runner})$$, '1|true');
DO $$ BEGIN UPDATE public.users SET role = 'qc_inspector' WHERE id = sec_test.id_of('A.team_leader2'); END $$;
SELECT sec_test.record(sec_test.person_state(sec_test.id_of('A.team_leader2')) = 'true|f|0|archived+date',
    'server: moving a team leader to an office role archives the person, not the account', sec_test.person_state(sec_test.id_of('A.team_leader2')));
SELECT sec_test.returns('A.hr_admin', 'editing other data of a person does not touch the account',
    $$WITH u AS (UPDATE pickers SET name = 'SecTest renamed', status = status WHERE id = {A.runner} RETURNING id)
      SELECT (SELECT count(*) FROM u)::text || '|' || sec_test.person_state({A.runner})$$, '1|true|f|1|active');
SELECT sec_test.returns('A.hr_admin', 'terminating a picker without account records the date',
    $$SELECT sec_test.set_status_then_state({A.picker}, 'inactive')$$, 'no account|f|0|inactive+date');
SELECT sec_test.returns('A.hr_admin', 'bringing back a picker without account clears the date',
    $$SELECT sec_test.set_status_then_state({A.archived_picker}, 'active')$$, 'no account|f|0|active');

-- ── Quién ───────────────────────────────────────────────────────────────────
SELECT sec_test.deny('A.manager', 'cannot lock an account by archiving the person',
    $$UPDATE pickers SET status = 'archived' WHERE id = {A.runner}$$);
SELECT sec_test.deny('A.team_leader', 'cannot lock an account by archiving the person',
    $$UPDATE pickers SET status = 'archived' WHERE id = {A.runner}$$);

-- ── Fichar no es dar de baja (funciones antiguas del servidor) ──────────────
DO $$ BEGIN
    INSERT INTO public.daily_attendance (picker_id, orchard_id, date, check_in, status)
    VALUES (sec_test.id_of('A.runner'), sec_test.id_of('A'), (now() AT TIME ZONE 'Pacific/Auckland')::date, now() - interval '1 hour', 'present');
    PERFORM public.check_out_picker((SELECT id FROM public.daily_attendance
        WHERE picker_id = sec_test.id_of('A.runner') AND check_out IS NULL ORDER BY check_in DESC LIMIT 1));
    PERFORM public.check_in_picker(sec_test.id_of('A.archived_picker'), sec_test.id_of('A'), NULL);
END $$;
SELECT sec_test.record(sec_test.person_state(sec_test.id_of('A.runner')) = 'true|f|1|active',
    'server: checking a runner out does not end their employment', sec_test.person_state(sec_test.id_of('A.runner')));
SELECT sec_test.record(sec_test.person_state(sec_test.id_of('A.archived_picker')) = 'no account|f|0|archived+date',
    'server: checking an archived person in does not bring them back', sec_test.person_state(sec_test.id_of('A.archived_picker')));

-- ── El día de la actualización ──────────────────────────────────────────────
-- 20261224011000 cierra la cuenta de quien ya estaba de baja, y eso lo pasaba de
-- 'inactive' a 'archived' (que rechaza sus cubetas atrasadas): 20261224062000 lo repone.
DO $$ BEGIN
    PERFORM sec_test.make_user('A.old_leaver', 'runner', 'A', true);
    PERFORM sec_test.make_user('A.archived_by_hr', 'runner', 'A', true);
    PERFORM sec_test.make_user('A.old_leaver_deleted', 'runner', 'A', true);
    -- Como estaban antes: de baja o quitada, con la cuenta abierta
    SET LOCAL session_replication_role = replica;
    UPDATE public.pickers SET status = 'inactive', archived_at = now()
    WHERE id IN (sec_test.id_of('A.old_leaver'), sec_test.id_of('A.old_leaver_deleted'));
    UPDATE public.pickers SET deleted_at = now() WHERE id = sec_test.id_of('A.old_leaver_deleted');
    SET LOCAL session_replication_role = origin;
    -- Lo mismo que hace 20261224011000
    UPDATE public.users u SET is_active = false FROM public.pickers p
    WHERE p.id = u.id AND p.status = 'inactive' AND u.is_active AND u.role <> 'admin';
    UPDATE public.pickers SET status = 'archived' WHERE id = sec_test.id_of('A.archived_by_hr');
END $$;
\ir ../../migrations/20261224062000_upgrade_keeps_hr_termination.sql
SELECT sec_test.record(sec_test.person_state(sec_test.id_of('A.old_leaver')) = 'false|t|0|inactive+date',
    'server: the upgrade locks the account of someone who had left and keeps what HR recorded', sec_test.person_state(sec_test.id_of('A.old_leaver')));
SELECT sec_test.record(sec_test.person_state(sec_test.id_of('A.archived_by_hr')) = 'false|t|0|archived+date',
    'server: the upgrade does not change someone who was archived', sec_test.person_state(sec_test.id_of('A.archived_by_hr')));
SELECT sec_test.record(sec_test.person_state(sec_test.id_of('A.old_leaver_deleted')) = 'false|t|0|archived+date',
    'server: the upgrade does not bring back someone removed from the list', sec_test.person_state(sec_test.id_of('A.old_leaver_deleted')));

SELECT sec_test.finish();
ROLLBACK;
