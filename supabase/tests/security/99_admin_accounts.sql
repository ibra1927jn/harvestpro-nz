-- =============================================================================
-- db-7: las cuentas de admin solo las activa o desactiva otro admin, y siempre
-- queda al menos un admin activo. db-12: el email del perfil sale de la cuenta.
-- (20261224014000_account_guards)
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

-- Un admin que además está en la plantilla (la pantalla de RRHH escribe pickers)
INSERT INTO public.pickers (id, picker_id, name, orchard_id, role, status)
VALUES (sec_test.id_of('B.admin'), 'SECTEST-ADM', 'SecTest admin in staff', sec_test.id_of('B'), 'picker', 'active');

DO $$ BEGIN PERFORM sec_test.make_user('A.spare_admin', 'admin', 'A'); END $$;

CREATE FUNCTION sec_test.active_admins() RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    SELECT count(*) FROM users WHERE role = 'admin' AND is_active;
$$;

-- ── Solo un admin ───────────────────────────────────────────────────────────
SELECT sec_test.deny('A.hr_admin', 'cannot deactivate an admin', $$UPDATE users SET is_active = false WHERE id = {A.admin}$$);
SELECT sec_test.deny('A.hr_admin', 'cannot reactivate a dismissed admin', $$UPDATE users SET is_active = true WHERE id = {A.inactive_admin}$$);
SELECT sec_test.deny('A.hr_admin', 'cannot deactivate an admin through the staff list', $$UPDATE pickers SET status = 'inactive' WHERE id = {B.admin}$$);
SELECT sec_test.deny('A.manager', 'cannot deactivate an admin', $$UPDATE users SET is_active = false WHERE id = {A.admin}$$);
SELECT sec_test.allow('A.hr_admin', 'still deactivates other office staff', $$UPDATE users SET is_active = false WHERE id = {A.logistics}$$);
SELECT sec_test.allow('A.admin', 'deactivates another admin', $$UPDATE users SET is_active = false WHERE id = {B.admin}$$);
SELECT sec_test.allow('A.admin', 'reactivates an admin', $$UPDATE users SET is_active = true WHERE id = {A.inactive_admin}$$);

-- ── Nunca sin admin activo ──────────────────────────────────────────────────
SELECT sec_test.deny('A.admin', 'cannot deactivate every admin at once', $$UPDATE users SET is_active = false WHERE role = 'admin'$$);
DO $$ BEGIN
    UPDATE public.users SET is_active = false WHERE role = 'admin' AND is_active AND id <> sec_test.id_of('A.admin');
END $$;
SELECT sec_test.returns('A.admin', 'only one active admin left (test set-up)', $$SELECT sec_test.active_admins()::text$$, '1');
SELECT sec_test.deny('A.admin', 'the last admin cannot deactivate themselves', $$UPDATE users SET is_active = false WHERE id = auth.uid()$$);
SELECT sec_test.deny('A.admin', 'the last admin cannot give up the role', $$UPDATE users SET role = 'manager' WHERE id = auth.uid()$$);
SELECT sec_test.allow('A.admin', 'the last admin still edits their profile', $$UPDATE users SET full_name = 'SecTest admin' WHERE id = auth.uid()$$);
-- También con la clave de servicio / SQL
CREATE FUNCTION sec_test.server_try(p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE sec_test.subst(p_sql);
    RAISE EXCEPTION USING ERRCODE = 'ZZ999';
EXCEPTION
    WHEN SQLSTATE 'ZZ999' THEN RETURN 'allowed';
    WHEN OTHERS THEN RETURN SQLSTATE;
END $$;
SELECT sec_test.record(r = '42501', 'server: cannot deactivate the last admin', r)
FROM sec_test.server_try($$UPDATE public.users SET is_active = false WHERE id = {A.admin}$$) AS r;
SELECT sec_test.record(r = '42501', 'server: cannot change the role of the last admin', r)
FROM sec_test.server_try($$UPDATE public.users SET role = 'manager' WHERE id = {A.admin}$$) AS r;
SELECT sec_test.record(r = '42501', 'server: cannot delete the last admin while there are other users', r)
FROM sec_test.server_try($$UPDATE public.users SET is_active = true WHERE id = {A.spare_admin};
    UPDATE public.users SET is_active = false WHERE id = {A.admin};
    DELETE FROM public.users WHERE id = {A.spare_admin}$$) AS r;
SELECT sec_test.record(r = 'allowed', 'server: deletes an admin while another one is active', r)
FROM sec_test.server_try($$DELETE FROM public.users WHERE id = {A.spare_admin}$$) AS r;

-- ── Alta: el email es el de la cuenta (db-12) ───────────────────────────────
SELECT sec_test.returns('A.invitee', 'cannot register the profile with someone else''s email',
    $$INSERT INTO users (id, email, full_name, role, orchard_id) VALUES (auth.uid(), 'someone.else@example.test', 'New', 'runner', {A}) RETURNING email$$,
    'sectest.invite-a@example.test');

SELECT sec_test.finish();
ROLLBACK;
