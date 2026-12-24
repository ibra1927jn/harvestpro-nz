-- =============================================================================
-- auth-8: quitar el 2FA a quien perdió el móvil (20261224040000_admin_reset_2fa).
-- Solo un admin con sesión 2FA, nunca a sí mismo; cierra las sesiones de la
-- persona y queda en la auditoría con quien lo hizo.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

DO $$
DECLARE k text;
BEGIN
    FOREACH k IN ARRAY ARRAY['A.admin', 'A.manager', 'B.admin', 'B.manager'] LOOP
        -- Las cuentas sembradas pueden traer ya su factor
        DELETE FROM auth.mfa_factors WHERE user_id = sec_test.id_of(k);
        INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
        VALUES (gen_random_uuid(), sec_test.id_of(k), 'sectest', 'totp', 'verified', now(), now(), 'x');
        DELETE FROM auth.sessions WHERE user_id = sec_test.id_of(k);
        INSERT INTO auth.sessions (id, user_id, created_at, updated_at, aal)
        VALUES (gen_random_uuid(), sec_test.id_of(k), now(), now(), 'aal2');
    END LOOP;
END $$;

-- factores | sesiones | avisos en la auditoría con su autor
CREATE FUNCTION sec_test.mfa_state(p_id uuid) RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    SELECT concat_ws('|',
        (SELECT count(*) FROM auth.mfa_factors WHERE user_id = p_id),
        (SELECT count(*) FROM auth.sessions WHERE user_id = p_id),
        COALESCE((SELECT string_agg(user_id::text || ' ' || (new_values ->> 'factors_removed'), ',')
                  FROM public.audit_logs WHERE record_id = p_id AND new_values ->> 'event' = 'user_2fa_reset'), 'no audit'));
$$;
CREATE FUNCTION sec_test.reset_then_state(p_id uuid) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
    n := public.admin_reset_2fa(p_id);
    RETURN n || ' -> ' || sec_test.mfa_state(p_id);
END $$;

-- ── Quién puede ─────────────────────────────────────────────────────────────
SELECT sec_test.returns('A.admin', 'an admin with 2FA resets a manager: factor gone, sessions closed, audited with the author',
    $$SELECT sec_test.reset_then_state({A.manager})$$, '1 -> 0|0|' || sec_test.id_of('A.admin') || ' 1');
SELECT sec_test.returns('A.admin', 'an admin can reset another admin',
    $$SELECT sec_test.reset_then_state({B.admin})$$, '1 -> 0|0|' || sec_test.id_of('A.admin') || ' 1');
SELECT sec_test.deny('A.admin@aal1', 'an admin with only the password cannot reset anybody', $$SELECT admin_reset_2fa({A.manager})$$);
SELECT sec_test.deny('A.admin', 'an admin cannot reset their own 2FA', $$SELECT admin_reset_2fa({A.admin})$$);
SELECT sec_test.deny(w, 'cannot reset the 2FA of anybody', $$SELECT admin_reset_2fa({B.manager})$$)
FROM unnest(ARRAY['A.manager', 'A.hr_admin', 'A.payroll_admin', 'A.team_leader', 'A.runner', 'A.logistics', 'A.qc_inspector', 'A.inactive_admin', 'anon']) AS w;

-- Con enforce_mfa apagado (PC de desarrollo) sigue haciendo falta la sesión 2FA
UPDATE public.security_settings SET enforce_mfa = false;
SELECT sec_test.deny('A.admin@aal1', 'with 2FA not enforced, the reset still needs a 2FA session', $$SELECT admin_reset_2fa({A.manager})$$);
UPDATE public.security_settings SET enforce_mfa = true;

-- ── Casos sin nada que quitar ───────────────────────────────────────────────
SELECT sec_test.returns('A.admin', 'a person without 2FA: nothing changes, nothing is written',
    $$SELECT sec_test.reset_then_state({A.runner})$$, '0 -> 0|' ||
    (SELECT count(*) FROM auth.sessions WHERE user_id = sec_test.id_of('A.runner')) || '|no audit');
SELECT sec_test.deny('A.admin', 'an unknown person is an error, not a success',
    $$SELECT admin_reset_2fa(gen_random_uuid())$$, ARRAY['P0002']);

-- ── Los demás no notan nada ─────────────────────────────────────────────────
SELECT sec_test.record(sec_test.mfa_state(sec_test.id_of('B.manager')) = '1|1|no audit',
    'other people keep their 2FA and their sessions', sec_test.mfa_state(sec_test.id_of('B.manager')));

SELECT sec_test.finish();
ROLLBACK;
