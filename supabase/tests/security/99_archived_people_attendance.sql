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

SELECT sec_test.finish();
ROLLBACK;
