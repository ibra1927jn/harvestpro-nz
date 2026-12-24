-- seed_today_local.sql — Registros TEST del día NZ y ventana reciente para dev local
-- Orchard: e1337e6a-54cc-431c-9c00-980e8ea270a4 (Sunrise Apple Orchard)
-- Pickers: 20 activos
-- ON CONFLICT DO NOTHING — seguro para re-ejecutar
-- Datos TEST: reutiliza un runner existente del huerto local, sin crear usuarios.

-- Todo o nada: psql sigue tras un error, y sin esto escribiria aunque lo de abajo se niegue
BEGIN;

-- Solo para bases sin gente de verdad: se niega si hay alguna cuenta que no sea de ejemplo.
-- Con una cuenta tuya de pruebas: PGOPTIONS='-c harvestpro.allow_demo_seed=yes' psql ...
DO $$
BEGIN
  IF coalesce(current_setting('harvestpro.allow_demo_seed', true), '') <> 'yes' AND EXISTS (
    SELECT 1 FROM auth.users
    WHERE email !~* '^((manager|lead|runner[12]?|qc|payroll|admin|hr|logistics|tl[12])@harvestpro\.nz|.*@(loadsim\.nz|centralpac\.sim))$'
  ) THEN
    RAISE EXCEPTION 'Esta base tiene cuentas que no son de ejemplo: aqui no se meten datos de prueba ni contrasenas 111111.';
  END IF;
END $$;

DO $$
DECLARE
    scanner_id uuid;
    nz_today timestamp := date_trunc('day', NOW() AT TIME ZONE 'Pacific/Auckland');
    first_scan_at timestamptz := (nz_today + INTERVAL '7 hours 5 minutes') AT TIME ZONE 'Pacific/Auckland';
BEGIN
    SELECT id INTO scanner_id
    FROM public.users
    WHERE orchard_id = 'e1337e6a-54cc-431c-9c00-980e8ea270a4'
      AND role = 'runner'
      AND is_active = true
    ORDER BY id
    LIMIT 1;

    IF scanner_id IS NULL THEN
        RAISE EXCEPTION 'seed_today_local requires an active runner in the local orchard; run seed_role_users.sql first';
    END IF;

-- ============================================================
-- PARTE 1: 200 registros de hoy NZ, de 07:05 a 16:28:50 (cada 170 s)
-- Pacific/Auckland aplica el desplazamiento NZST/NZDT de la fecha actual.
-- ============================================================
INSERT INTO public.bucket_records (picker_id, orchard_id, row_number, quality_grade, scanned_by, scanned_at)
SELECT
    p.id,
    'e1337e6a-54cc-431c-9c00-980e8ea270a4',
    (1 + (n % 20)) AS row_number,
    CASE (n % 4) WHEN 0 THEN 'A' WHEN 1 THEN 'A' WHEN 2 THEN 'B' ELSE 'A' END,
    scanner_id,
    first_scan_at + (n * 170 * INTERVAL '1 second')
FROM
    generate_series(0, 199) AS n,
    LATERAL (
        SELECT id FROM public.pickers
        WHERE orchard_id = 'e1337e6a-54cc-431c-9c00-980e8ea270a4'
          AND status = 'active'
        ORDER BY name
        LIMIT 1
        OFFSET (n % 20)
    ) AS p
ON CONFLICT (picker_id, scanned_at) DO NOTHING;

-- ============================================================
-- PARTE 2: Registros recientes (últimas 2 horas desde NOW)
-- Para que el cálculo de velocity sea > 0. Solo las de hoy: entre las 00:00 y la
-- 01:30 NZ «hace 90 minutos» es ayer, día ya cerrado, y el seed entero fallaba.
-- ============================================================
INSERT INTO public.bucket_records (picker_id, orchard_id, row_number, quality_grade, scanned_by, scanned_at)
SELECT
    p.id,
    'e1337e6a-54cc-431c-9c00-980e8ea270a4',
    (1 + (n % 20)) AS row_number,
    CASE (n % 3) WHEN 0 THEN 'A' WHEN 1 THEN 'A' ELSE 'B' END,
    scanner_id,
    NOW() - INTERVAL '90 minutes' + (n * 65 * INTERVAL '1 second')
FROM
    generate_series(0, 79) AS n,
    LATERAL (
        SELECT id FROM public.pickers
        WHERE orchard_id = 'e1337e6a-54cc-431c-9c00-980e8ea270a4'
          AND status = 'active'
        ORDER BY name
        LIMIT 1
        OFFSET (n % 20)
    ) AS p
WHERE NOW() - INTERVAL '90 minutes' + (n * 65 * INTERVAL '1 second')
      >= nz_today AT TIME ZONE 'Pacific/Auckland'
ON CONFLICT (picker_id, scanned_at) DO NOTHING;

END $$;

-- Verificación final
SELECT
    to_char(scanned_at AT TIME ZONE 'Pacific/Auckland', 'YYYY-MM-DD HH24:MI') as nz_time_sample,
    COUNT(*) as count
FROM public.bucket_records
WHERE orchard_id = 'e1337e6a-54cc-431c-9c00-980e8ea270a4'
  AND scanned_at >= NOW() - INTERVAL '24 hours'
GROUP BY 1
ORDER BY 1;

SELECT 'total_today_nz' as label, COUNT(*) as count
FROM public.bucket_records
WHERE orchard_id = 'e1337e6a-54cc-431c-9c00-980e8ea270a4'
  AND (scanned_at AT TIME ZONE 'Pacific/Auckland')::date = (NOW() AT TIME ZONE 'Pacific/Auckland')::date;

SELECT 'in_velocity_window' as label, COUNT(*) as count
FROM public.bucket_records
WHERE orchard_id = 'e1337e6a-54cc-431c-9c00-980e8ea270a4'
  AND scanned_at > NOW() - INTERVAL '2 hours';

COMMIT;
