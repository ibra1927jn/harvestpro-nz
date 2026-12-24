-- =============================================================================
-- Enlaces de invitación de un solo uso (migración 20261224045000)
--
-- Saber el email de una invitación no sirve de nada: ni para averiguar que
-- existe ni para registrarse con ella. Hace falta el token del enlace, del que
-- la base solo guarda su SHA-256. El perfil se crea con la cuenta, en la misma
-- transacción; si ese paso faltó, lo termina complete_registration() al entrar.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

-- ── Ayudas ──────────────────────────────────────────────────────────────────
-- Ejecuta como un usuario y CONSERVA lo hecho (sec_test.run lo deshace todo):
-- estos recorridos tienen varios pasos. Devuelve la primera columna o 'ERR <estado>'.
CREATE FUNCTION sec_test.step(p_who text, p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE v_sql text := sec_test.subst(p_sql); v_out text;
BEGIN
    BEGIN
        IF p_who <> 'server' THEN PERFORM sec_test.become(p_who); END IF;
        EXECUTE v_sql INTO v_out;
    EXCEPTION WHEN OTHERS THEN
        v_out := 'ERR ' || SQLSTATE;
    END;
    PERFORM set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
    RETURN v_out;
END $$;
CREATE FUNCTION sec_test.is(p_label text, p_got text, p_expected text) RETURNS text
LANGUAGE sql AS $$
    SELECT sec_test.record(p_got IS NOT DISTINCT FROM p_expected, p_label,
        'got ' || COALESCE(p_got, '<null>') || ', expected ' || COALESCE(p_expected, '<null>'));
$$;
-- Alta como la hace GoTrue: cuenta + identidad (que copia los metadatos)
CREATE FUNCTION sec_test.gotrue_signup(p_key text, p_email text, p_token text, p_confirmed boolean DEFAULT true) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
    v_id uuid := gen_random_uuid();
    v_meta jsonb := jsonb_strip_nulls(jsonb_build_object('full_name', 'Person ' || p_key, 'invite_token', p_token));
BEGIN
    INSERT INTO auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data)
    VALUES (v_id, p_email, 'authenticated', 'authenticated', CASE WHEN p_confirmed THEN now() END, v_meta);
    INSERT INTO auth.identities (id, provider_id, user_id, provider, identity_data)
    VALUES (gen_random_uuid(), v_id::text, v_id, 'email', v_meta || jsonb_build_object('sub', v_id, 'email', p_email));
    -- GoTrue vuelve a volcar los datos de la identidad en los metadatos de la cuenta
    UPDATE auth.users SET raw_user_meta_data = COALESCE(raw_user_meta_data, '{}') || v_meta WHERE id = v_id;
    INSERT INTO sec_test.who VALUES (p_key, v_id, p_email);
    RETURN 'ok';
EXCEPTION WHEN OTHERS THEN
    RETURN 'ERR ' || SQLSTATE;
END $$;
CREATE TABLE sec_test.tokens (key text PRIMARY KEY, id uuid, token text);
CREATE FUNCTION sec_test.token(p_key text) RETURNS text LANGUAGE sql STABLE AS $$ SELECT token FROM sec_test.tokens WHERE key = p_key $$;
-- Invita (como RRHH, admin…) y guarda el token que la app enseña una sola vez
CREATE FUNCTION sec_test.invite(p_who text, p_key text, p_email text, p_role text, p_orchard text DEFAULT 'A') RETURNS text
LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
    v := sec_test.step(p_who, format('SELECT id || ''|'' || token FROM public.create_invitation(%L, %L, %L::uuid, %L)',
        p_email, p_role, sec_test.id_of(p_orchard), 'Invited ' || p_key));
    IF v LIKE 'ERR%' OR v IS NULL THEN RETURN v; END IF;
    INSERT INTO sec_test.tokens VALUES (p_key, split_part(v, '|', 1)::uuid, split_part(v, '|', 2));
    INSERT INTO sec_test.ids VALUES ('inv.' || p_key, split_part(v, '|', 1)::uuid);
    RETURN 'ok';
END $$;
CREATE FUNCTION sec_test.resend(p_who text, p_key text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
    v := sec_test.step(p_who, format('SELECT token FROM public.resend_invitation(%L::uuid)', sec_test.id_of('inv.' || p_key)));
    IF v LIKE 'ERR%' OR v IS NULL THEN RETURN COALESCE(v, 'nothing'); END IF;
    UPDATE sec_test.tokens SET token = v WHERE key = p_key;
    RETURN 'ok';
END $$;
CREATE FUNCTION sec_test.profile(p_key text) RETURNS text LANGUAGE sql STABLE AS $$
    SELECT role || '|' || COALESCE((SELECT key FROM sec_test.ids i WHERE i.id = u.orchard_id AND key IN ('A', 'B')), '-') || '|' || full_name || '|' || email
    FROM public.users u WHERE id = sec_test.id_of(p_key);
$$;
-- complete_registration como la llama la app
CREATE FUNCTION sec_test.complete(p_who text, p_token text) RETURNS text LANGUAGE sql AS $$
    SELECT sec_test.step(p_who, format('SELECT public.complete_registration(%L)', p_token));
$$;

-- ── 1) Quién invita y qué guarda la base ────────────────────────────────────
SELECT sec_test.is('A.hr_admin: creates an invitation and gets its link token', sec_test.invite('A.hr_admin', 'tl', 'sectest.link-tl@example.test', 'team_leader'), 'ok');
SELECT sec_test.is('A.admin: invites an admin', sec_test.invite('A.admin', 'admin', 'sectest.link-admin@example.test', 'admin'), 'ok');
SELECT sec_test.is(w || ': cannot create an invitation', sec_test.invite(w, 'no', 'sectest.link-no@example.test', 'runner'), 'ERR 42501')
FROM unnest(ARRAY['anon', 'A.manager', 'A.team_leader', 'A.runner', 'A.payroll_admin', 'A.inactive_hr_admin', 'A.hr_admin@aal1', 'A.admin@aal1']) AS w;
SELECT sec_test.is('A.hr_admin: cannot create an admin invitation', sec_test.invite('A.hr_admin', 'no', 'sectest.link-no@example.test', 'admin'), 'ERR 42501');
SELECT sec_test.record(sec_test.token('tl') ~ '^[0-9a-f]{64}$' AND sec_test.token('tl') <> sec_test.token('admin'),
    'the token has 32 random bytes', sec_test.token('tl'));
SELECT sec_test.is('only the SHA-256 of the token is stored',
    (SELECT to_jsonb(ar) ->> 'token_hash' FROM public.allowed_registrations ar WHERE id = sec_test.id_of('inv.tl')),
    encode(sha256(convert_to(sec_test.token('tl'), 'UTF8')), 'hex'));
SELECT sec_test.record(NOT EXISTS (SELECT 1 FROM public.allowed_registrations ar WHERE to_jsonb(ar)::text LIKE '%' || sec_test.token('tl') || '%'),
    'the raw token is not in the table', NULL);
SELECT sec_test.is(w || ': cannot read the stored hash',
    sec_test.step(w, $$SELECT token_hash FROM allowed_registrations WHERE id = {inv.tl}$$), 'ERR 42501')
FROM unnest(ARRAY['A.hr_admin', 'A.admin', 'anon']) AS w;
SELECT sec_test.returns('A.hr_admin', 'sees that the invitation has a live link',
    $$SELECT has_link::text FROM allowed_registrations WHERE id = {inv.tl}$$, 'true');
SELECT sec_test.is(w || ': cannot tie an invitation to an account by hand',
    sec_test.step(w, $$UPDATE allowed_registrations SET claimed_by = {A.runner} WHERE id = {inv.tl} RETURNING id$$), 'ERR 42501')
FROM unnest(ARRAY['A.hr_admin', 'A.admin']) AS w;

-- ── 2) Con el email solo no se averigua nada ────────────────────────────────
SELECT sec_test.record(to_regprocedure('public.check_registration(text)') IS NULL,
    'nobody can ask by email whether someone is invited', 'check_registration(email) still answers');
SELECT sec_test.is('the auth account of someone who only knows the email', sec_test.gotrue_signup('email_only', 'sectest.link-tl@example.test', NULL), 'ok');
SELECT sec_test.is('an auth account nobody invited', sec_test.gotrue_signup('uninvited', 'sectest.uninvited@example.test', NULL), 'ok');
SELECT sec_test.is(w || ': gets no profile', sec_test.profile(w), NULL) FROM unnest(ARRAY['email_only', 'uninvited']) AS w;
SELECT sec_test.sees(w, 'sees no invitation, not even for its own email', $$SELECT 1 FROM allowed_registrations$$, 0)
FROM unnest(ARRAY['email_only', 'uninvited', 'anon']) AS w;
SELECT sec_test.is(w || ': the server gives the same answer to invited and uninvited emails', sec_test.complete(w, NULL), 'no_invitation')
FROM unnest(ARRAY['email_only', 'uninvited']) AS w;
SELECT sec_test.is('email_only: a made-up token does not help', sec_test.complete('email_only', repeat('ab', 32)), 'no_invitation');
SELECT sec_test.deny('email_only', 'cannot take the invited role writing its own profile',
    $$INSERT INTO users (id, email, full_name, role, orchard_id) VALUES (auth.uid(), 'sectest.link-tl@example.test', 'X', 'team_leader', {A})$$);
SELECT sec_test.is('anon: cannot complete a registration', sec_test.complete('anon', sec_test.token('tl')), 'ERR 42501');

-- ── 3) El enlace, sin sesión ────────────────────────────────────────────────
SELECT sec_test.is('anon: a valid link shows the invited email',
    sec_test.step('anon', format('SELECT status || ''|'' || email || ''|'' || full_name FROM check_invitation(%L)', sec_test.token('tl'))),
    'valid|sectest.link-tl@example.test|Invited tl');
SELECT sec_test.is('anon: an unknown token shows nothing',
    sec_test.step('anon', format('SELECT count(*) FROM check_invitation(%L)', t)), '0')
FROM unnest(ARRAY[repeat('0', 64), '', 'sectest.link-tl@example.test', encode(sha256('x'), 'hex')]) AS t;
SELECT sec_test.is('anon: the stored hash is not a valid token',
    sec_test.step('anon', format('SELECT count(*) FROM check_invitation(%L)', encode(sha256(convert_to(sec_test.token('tl'), 'UTF8')), 'hex'))), '0');

-- ── 4) Alta con el enlace: cuenta y perfil juntos ───────────────────────────
SELECT sec_test.is('invites a runner', sec_test.invite('A.hr_admin', 'run', 'sectest.link-run@example.test', 'runner'), 'ok');
SELECT sec_test.is('the token only works with the invited email',
    sec_test.gotrue_signup('thief', 'sectest.thief@example.test', sec_test.token('run')), 'ERR 42501');
SELECT sec_test.record(NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'sectest.thief@example.test'), 'and no account is left behind', NULL);
SELECT sec_test.is('a made-up token cannot sign up',
    sec_test.gotrue_signup('faker', 'sectest.link-run@example.test', repeat('cd', 32)), 'ERR 42501');
SELECT sec_test.is('signs up with the link', sec_test.gotrue_signup('run', 'Sectest.Link-Run@example.test', sec_test.token('run')), 'ok');
SELECT sec_test.is('the profile is there with the account: invited role and orchard, name typed by the person',
    sec_test.profile('run'), 'runner|A|Person run|Sectest.Link-Run@example.test');
SELECT sec_test.record((SELECT used_at IS NOT NULL FROM public.allowed_registrations WHERE id = sec_test.id_of('inv.run')), 'the invitation is marked as used', NULL);
SELECT sec_test.record(
    NOT EXISTS (SELECT 1 FROM auth.users WHERE id = sec_test.id_of('run') AND raw_user_meta_data::text LIKE '%' || sec_test.token('run') || '%')
    AND NOT EXISTS (SELECT 1 FROM auth.identities WHERE user_id = sec_test.id_of('run') AND identity_data::text LIKE '%' || sec_test.token('run') || '%'),
    'the raw token does not stay in the account data', NULL);
SELECT sec_test.is('the used link says so, without the email',
    sec_test.step('anon', format('SELECT status || ''|'' || COALESCE(email, ''-'') FROM check_invitation(%L)', sec_test.token('run'))), 'used|-');
SELECT sec_test.is('run: completing again changes nothing', sec_test.complete('run', NULL), 'ready');
SELECT sec_test.is('run: still one profile, one invitation', (SELECT count(*)::text FROM public.users WHERE id = sec_test.id_of('run')), '1');
SELECT sec_test.is('uninvited: a used token is worth nothing', sec_test.complete('uninvited', sec_test.token('run')), 'used');
SELECT sec_test.is('uninvited: and gives no profile', sec_test.profile('uninvited'), NULL);

-- ── 5) Se perdió el paso del perfil: se termina al entrar ───────────────────
SELECT sec_test.is('invites a QC inspector', sec_test.invite('A.hr_admin', 'qc', 'sectest.link-qc@example.test', 'qc_inspector'), 'ok');
-- El perfil falla justo al crear la cuenta
CREATE FUNCTION sec_test.fail_profile() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'sec_test: profile step lost'; END $$;
CREATE TRIGGER aaa_sectest_fail BEFORE INSERT ON public.users FOR EACH ROW EXECUTE FUNCTION sec_test.fail_profile();
SELECT sec_test.is('the account is created even if the profile step fails', sec_test.gotrue_signup('qc', 'sectest.link-qc@example.test', sec_test.token('qc')), 'ok');
DROP TRIGGER aaa_sectest_fail ON public.users;
SELECT sec_test.is('and has no profile yet', sec_test.profile('qc'), NULL);
SELECT sec_test.is('anon: the token is already spent', sec_test.step('anon', format('SELECT status FROM check_invitation(%L)', sec_test.token('qc'))), 'used');
SELECT sec_test.is('uninvited: cannot take a token spent by another account', sec_test.complete('uninvited', sec_test.token('qc')), 'used');
SELECT sec_test.deny('qc', 'cannot write its own profile with a higher role',
    $$INSERT INTO users (id, email, full_name, role, orchard_id) VALUES (auth.uid(), 'sectest.link-qc@example.test', 'X', 'admin', {A})$$);
-- Gastó el token a tiempo; vuelve cuando la invitación ya habría caducado
UPDATE public.allowed_registrations SET claimed_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE id = sec_test.id_of('inv.qc');
SELECT sec_test.is('qc: the next sign-in creates the profile without the link', sec_test.complete('qc', NULL), 'ready');
SELECT sec_test.is('qc: with the invited role and orchard', sec_test.profile('qc'), 'qc_inspector|A|Person qc|sectest.link-qc@example.test');
SELECT sec_test.is('qc: twice is the same', sec_test.complete('qc', NULL), 'ready');

-- ── 6) Ya había cuenta sin perfil (altas a medias de antes): vale el enlace ─
INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
VALUES (gen_random_uuid(), sec_test.id_of('uninvited'), 'own', 'totp', 'verified', now(), now());
SELECT sec_test.is('another account cannot use the link', sec_test.complete('uninvited', sec_test.token('tl')), 'other_email');
SELECT sec_test.is('and trying does not touch its 2FA', (SELECT count(*)::text FROM auth.mfa_factors WHERE user_id = sec_test.id_of('uninvited')), '1');
-- La cuenta la pudo abrir otra persona que solo sabía el email, con SU contraseña y
-- SU 2FA. Una sesión abierta desde un correo (recuperar, confirmar) no quita esa
-- contraseña: el enlace no se gasta hasta entrar con la propia
CREATE FUNCTION sec_test.complete_by_mail(p_who text, p_token text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
    PERFORM sec_test.become(p_who);
    PERFORM set_config('request.jwt.claims',
        jsonb_set(current_setting('request.jwt.claims')::jsonb, '{amr}', '[{"method": "otp", "timestamp": 0}]')::text, true);
    v_out := public.complete_registration(p_token);
    PERFORM set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
    RETURN v_out;
END $$;
INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
VALUES (gen_random_uuid(), sec_test.id_of('email_only'), 'not hers', 'totp', 'verified', now(), now());
SELECT sec_test.is('a session opened from an email does not spend the link: the password may be someone else''s',
    sec_test.complete_by_mail('email_only', sec_test.token('tl')), 'password_needed');
SELECT sec_test.is('but removes the 2FA someone else set up (with it the password cannot be changed)',
    (SELECT count(*)::text FROM auth.mfa_factors WHERE user_id = sec_test.id_of('email_only')), '0');
SELECT sec_test.is('and gives no profile', sec_test.profile('email_only'), NULL);
SELECT sec_test.is('the link still works', sec_test.step('anon', format('SELECT status FROM check_invitation(%L)', sec_test.token('tl'))), 'valid');
SELECT sec_test.is('the owner of the email finishes with the link', sec_test.complete('email_only', sec_test.token('tl')), 'ready');
SELECT sec_test.is('once it has a profile, how it signed in does not matter', sec_test.complete_by_mail('email_only', NULL), 'ready');
SELECT sec_test.is('and gets the invited role', sec_test.profile('email_only'), 'team_leader|A|Person email_only|sectest.link-tl@example.test');
SELECT sec_test.is('invites a manager', sec_test.invite('A.hr_admin', 'man', 'sectest.link-man@example.test', 'manager', 'B'), 'ok');
SELECT sec_test.is('an account whose email is not confirmed', sec_test.gotrue_signup('unverified', 'sectest.link-man@example.test', NULL, false), 'ok');
SELECT sec_test.is('an unconfirmed email cannot use the link', sec_test.complete('unverified', sec_test.token('man')), 'email_not_verified');

-- ── 7) Reenviar: el enlace viejo deja de valer ──────────────────────────────
CREATE TABLE sec_test.old AS SELECT sec_test.token('man') AS token;
SELECT sec_test.is(w || ': cannot resend', sec_test.resend(w, 'man'), 'nothing')
FROM unnest(ARRAY['A.manager', 'A.runner', 'A.payroll_admin', 'A.hr_admin@aal1']) AS w;
SELECT sec_test.is('A.hr_admin: cannot resend an admin invitation', sec_test.resend('A.hr_admin', 'admin'), 'nothing');
SELECT sec_test.is('A.hr_admin: resends', sec_test.resend('A.hr_admin', 'man'), 'ok');
SELECT sec_test.is('the old link stops working', sec_test.step('anon', format('SELECT count(*) FROM check_invitation(%L)', (SELECT token FROM sec_test.old))), '0');
SELECT sec_test.is('the new one works', sec_test.step('anon', format('SELECT status FROM check_invitation(%L)', sec_test.token('man'))), 'valid');
SELECT sec_test.is('a used invitation cannot be resent', sec_test.resend('A.hr_admin', 'run'), 'nothing');
UPDATE public.allowed_registrations SET expires_at = now() - interval '1 minute' WHERE id = sec_test.id_of('inv.man');
SELECT sec_test.is('an expired link says so, without the email',
    sec_test.step('anon', format('SELECT status || ''|'' || COALESCE(email, ''-'') FROM check_invitation(%L)', sec_test.token('man'))), 'expired|-');
UPDATE auth.users SET email_confirmed_at = now() WHERE id = sec_test.id_of('unverified');
SELECT sec_test.is('an expired link gives no profile', sec_test.complete('unverified', sec_test.token('man')), 'expired');
SELECT sec_test.is('resending renews it for 14 days', sec_test.resend('A.admin', 'man'), 'ok');
SELECT sec_test.is('and then it works', sec_test.complete('unverified', sec_test.token('man')), 'ready');
SELECT sec_test.is('in the invited orchard', sec_test.profile('unverified'), 'manager|B|Person unverified|sectest.link-man@example.test');

-- ── 8) Invitaciones de antes, sin token ─────────────────────────────────────
INSERT INTO sec_test.ids VALUES ('inv.old', gen_random_uuid());
INSERT INTO public.allowed_registrations (id, email, assigned_role, orchard_id)
VALUES (sec_test.id_of('inv.old'), 'sectest.link-old@example.test', 'runner', sec_test.id_of('A'));
SELECT sec_test.returns('A.hr_admin', 'an invitation from before needs a new link',
    $$SELECT has_link::text FROM allowed_registrations WHERE id = {inv.old}$$, 'false');
SELECT sec_test.is('its email alone does not register', sec_test.gotrue_signup('old', 'sectest.link-old@example.test', NULL), 'ok');
SELECT sec_test.is('no profile', sec_test.complete('old', NULL), 'no_invitation');
INSERT INTO sec_test.tokens VALUES ('old', sec_test.id_of('inv.old'), NULL);
SELECT sec_test.is('A.hr_admin: sends a new link', sec_test.resend('A.hr_admin', 'old'), 'ok');
SELECT sec_test.is('and the person gets in', sec_test.complete('old', sec_test.token('old')), 'ready');

-- ── 9) El primer administrador de una instalación vacía ─────────────────────
-- provision-orchard crea la cuenta y el perfil con la clave de servicio, sin invitación
SELECT sec_test.is('the first admin needs no invitation: account', sec_test.gotrue_signup('first_admin', 'sectest.first-admin@example.test', NULL), 'ok');
SELECT sec_test.is('the first admin needs no invitation: profile', sec_test.step('server',
    $$INSERT INTO public.users (id, email, full_name, role, orchard_id, is_active)
      VALUES ({first_admin}, 'sectest.first-admin@example.test', 'First', 'admin', {B}, true) RETURNING role$$), 'admin');

-- ── 10) Las piezas internas no se llaman desde fuera ────────────────────────
SELECT sec_test.record(NOT has_function_privilege(r, p.oid, 'execute'), r || ': cannot call ' || p.proname || '()', 'has EXECUTE')
FROM pg_proc p, unnest(ARRAY['anon', 'authenticated']) AS r
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('create_invited_profile', 'claim_invitation_on_signup', 'create_profile_on_signup', 'strip_invite_token', 'reset_invitation_claim');
SELECT sec_test.record(NOT has_function_privilege('anon', p.oid, 'execute'), 'anon: cannot call ' || p.proname || '()', 'has EXECUTE')
FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('create_invitation', 'resend_invitation', 'complete_registration');

SELECT sec_test.finish();
ROLLBACK;
