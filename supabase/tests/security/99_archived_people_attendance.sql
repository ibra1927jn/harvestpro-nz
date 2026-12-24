-- =============================================================================
-- edge-authz-06 (mitad de la BD): no se ficha a quien ya está de baja
-- (20261224019000_no_checkin_after_leaving). Los fichajes sin conexión de antes
-- de la baja siguen entrando: son horas trabajadas.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

DO $$
DECLARE v_id uuid; r record;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('gone', 'archived', NULL::timestamptz),
        ('left', 'inactive', NULL),
        ('removed', 'active', now() - interval '1 hour'),
        ('back', 'archived', NULL)) AS t(k, status, deleted_at)
    LOOP
        INSERT INTO public.pickers (picker_id, name, orchard_id, team_leader_id, role, status, archived_at, deleted_at)
        VALUES ('SECTEST-L-' || r.k, 'SecTest ' || r.k, sec_test.id_of('A'), sec_test.id_of('A.team_leader'), 'picker', r.status,
                CASE WHEN r.status <> 'active' THEN now() - interval '1 hour' END, r.deleted_at)
        RETURNING id INTO v_id;
        INSERT INTO sec_test.ids VALUES ('A.' || r.k, v_id);
    END LOOP;
    -- Vuelve a trabajar
    UPDATE public.pickers SET status = 'active' WHERE id = sec_test.id_of('A.back');
END $$;

SELECT sec_test.deny(w, 'cannot check in a person who left (' || k || ')',
    'INSERT INTO daily_attendance (picker_id, orchard_id, date, check_in, status)
     VALUES ({A.' || k || '}, {A}, (now() AT TIME ZONE ''Pacific/Auckland'')::date, now(), ''present'')')
FROM unnest(ARRAY['A.team_leader', 'A.manager', 'A.hr_admin', 'A.admin']) AS w, unnest(ARRAY['gone', 'left', 'removed']) AS k;
SELECT sec_test.deny('A.team_leader', 'cannot add a whole shift after the person left',
    $$INSERT INTO daily_attendance (picker_id, orchard_id, date, check_in, check_out, status)
      VALUES ({A.gone}, {A}, (now() AT TIME ZONE 'Pacific/Auckland')::date, now() - interval '30 minutes', now(), 'present')$$);
SELECT sec_test.deny('A.team_leader', 'cannot leave the check-in empty to get around it',
    $$INSERT INTO daily_attendance (picker_id, orchard_id, date, status) VALUES ({A.gone}, {A}, (now() AT TIME ZONE 'Pacific/Auckland')::date, 'present')$$);
SELECT sec_test.deny('A.team_leader', 'cannot date the shift after the person left',
    $$INSERT INTO daily_attendance (picker_id, orchard_id, date, check_in, status)
      VALUES ({A.gone}, {A}, (now() AT TIME ZONE 'Pacific/Auckland')::date + 1, now() - interval '3 hours', 'present')$$);

-- Lo trabajado antes de la baja (la cola sin conexión lo sube después)
SELECT sec_test.allow(w, 'an offline check-in from before the person left still goes in (' || k || ')',
    'INSERT INTO daily_attendance (picker_id, orchard_id, date, check_in, check_out, status)
     VALUES ({A.' || k || '}, {A}, ((now() - interval ''3 hours'') AT TIME ZONE ''Pacific/Auckland'')::date, now() - interval ''3 hours'', now() - interval ''2 hours'', ''present'')')
FROM unnest(ARRAY['A.team_leader', 'A.hr_admin']) AS w, unnest(ARRAY['gone', 'left', 'removed']) AS k;
SELECT sec_test.allow('A.team_leader', 'checks in a person who came back',
    $$INSERT INTO daily_attendance (picker_id, orchard_id, date, check_in, status)
      VALUES ({A.back}, {A}, (now() AT TIME ZONE 'Pacific/Auckland')::date, now(), 'present')$$);
SELECT sec_test.allow('A.team_leader', 'checks in a person of the crew as always',
    $$INSERT INTO daily_attendance (picker_id, orchard_id, date, check_in, check_out, status)
      VALUES ({A.picker}, {A}, (now() AT TIME ZONE 'Pacific/Auckland')::date - 1, now() - interval '26 hours', now() - interval '20 hours', 'present')$$);

-- ── Las mismas reglas al cambiar un fichaje (20261224023000) ────────────────
-- Sin esto bastaba fichar a una persona en activo y pasarle el turno a la que se fue
DO $$
DECLARE v_id uuid; v_today date := (now() AT TIME ZONE 'Pacific/Auckland')::date;
BEGIN
    -- Turno de antes de la baja, ya guardado
    INSERT INTO public.daily_attendance (picker_id, orchard_id, date, check_in, check_out, status)
    VALUES (sec_test.id_of('A.gone'), sec_test.id_of('A'), v_today - 2, now() - interval '50 hours', now() - interval '42 hours', 'present')
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.att_gone', v_id);
    -- Fila antigua, de después de la baja (entró cuando aún no había regla)
    INSERT INTO public.daily_attendance (picker_id, orchard_id, date, check_in, check_out, status)
    VALUES (sec_test.id_of('A.left'), sec_test.id_of('A'), v_today, now() - interval '40 minutes', now() - interval '5 minutes', 'present')
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.att_left_old', v_id);
END $$;
SELECT sec_test.deny(w, 'cannot hand a shift of someone else to a person who left (' || k || ')',
    'UPDATE daily_attendance SET picker_id = {A.' || k || '}, check_in = now() WHERE id = {A.att}')
FROM unnest(ARRAY['A.team_leader', 'A.manager', 'A.admin']) AS w, unnest(ARRAY['gone', 'left', 'removed']) AS k;
SELECT sec_test.deny('A.team_leader', 'cannot move an old shift to today after the person left',
    $$UPDATE daily_attendance SET date = date + 2, check_in = now() - interval '30 minutes', check_out = now() WHERE id = {A.att_gone}$$);
SELECT sec_test.deny('A.team_leader', 'cannot move only the day of an old shift past the leave date',
    $$UPDATE daily_attendance SET date = date + 3 WHERE id = {A.att_gone}$$);
SELECT sec_test.deny('A.team_leader', 'cannot empty the check-in to get around it',
    $$UPDATE daily_attendance SET check_in = NULL WHERE id = {A.att_gone}$$);
SELECT sec_test.allow(w, 'corrects the hours of a shift worked before the person left',
    $$UPDATE daily_attendance SET check_in = check_in - interval '30 minutes', check_out = check_out + interval '10 minutes' WHERE id = {A.att_gone}$$)
FROM unnest(ARRAY['A.team_leader', 'A.manager', 'A.hr_admin']) AS w;
SELECT sec_test.returns('A.payroll_admin', 'still approves a shift worked before the person left',
    $$SELECT (verified_by = auth.uid())::text FROM review_timesheet({A.att_gone}, 'approve')$$, 'true');
SELECT sec_test.allow('A.manager', 'an old row from after the leave date can still be corrected',
    $$UPDATE daily_attendance SET check_in = check_in + interval '5 minutes', check_out = check_out - interval '5 minutes' WHERE id = {A.att_left_old}$$);
SELECT sec_test.allow('A.manager', 'checks out a person who left during the shift',
    $$UPDATE daily_attendance SET check_out = now() WHERE id = {A.att_gone}$$);

-- La fecha de la baja la pone la BD: moverla al futuro volvía a abrir los fichajes
SELECT sec_test.returns(w, 'the leave date cannot be moved with a session',
    $$UPDATE pickers SET archived_at = '2099-01-01' WHERE id = {A.gone} RETURNING (archived_at <= now() - interval '59 minutes')::text$$, 'true')
FROM unnest(ARRAY['A.manager', 'A.hr_admin']) AS w;
SELECT sec_test.returns('A.hr_admin', 'the leave date cannot be sent in the future when terminating',
    $$UPDATE pickers SET status = 'inactive', archived_at = '2099-01-01' WHERE id = {A.picker} RETURNING (archived_at = now())::text$$, 'true');
SELECT sec_test.returns('A.hr_admin', 'the leave date cannot be erased while the person is out',
    $$UPDATE pickers SET archived_at = NULL WHERE id = {A.gone} RETURNING (archived_at <= now() - interval '59 minutes')::text$$, 'true');

SELECT sec_test.finish();
ROLLBACK;
