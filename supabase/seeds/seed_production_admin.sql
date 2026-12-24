-- =============================================
-- SEED: Production Bootstrap — Initial Manager Account
-- 
-- PURPOSE: Create the invitation of the first manager. The person registers
-- with the link this script returns and sets their OWN secure password.
-- No hardcoded credentials. (The first ADMIN needs no invitation: /signup.)
--
-- USAGE:
--   1. Replace 'your-manager@yourdomain.co.nz' and the name with the real ones
--   2. Run in Supabase SQL Editor (production project)
--   3. Send the person the "registration_link" of the result, after your app's
--      address (https://your-app/login?invite=...). It is shown only once and
--      works once, for 14 days: running this again makes a new link and the
--      old one stops working.
--
-- ⚠️  This file is SAFE for production. No passwords are created.
-- =============================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.orchards) THEN
    RAISE EXCEPTION 'No orchards found. Create an orchard first using the Setup Wizard.';
  END IF;
END $$;

WITH new_token AS MATERIALIZED (
  SELECT encode(extensions.gen_random_bytes(32), 'hex') AS token
), invitation AS (
  INSERT INTO public.allowed_registrations (email, assigned_role, orchard_id, full_name, expires_at, token_hash)
  SELECT
    'your-manager@yourdomain.co.nz',  -- ← REPLACE with real email (lower case)
    'manager',
    (SELECT id FROM public.orchards ORDER BY created_at LIMIT 1),
    'Orchard Manager',                -- ← REPLACE with real name
    now() + interval '14 days',
    public.invite_token_hash(token)   -- solo se guarda el hash del token
  FROM new_token
  ON CONFLICT (email) DO UPDATE
    SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at, resent_at = now()
    WHERE allowed_registrations.used_at IS NULL
  RETURNING email, assigned_role, expires_at
)
SELECT i.email, i.assigned_role, i.expires_at, '/login?invite=' || t.token AS registration_link
FROM invitation i, new_token t;
