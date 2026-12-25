-- =============================================================================
-- Cubetas ya recogidas a las que toca un cambio de precio o de variedad
--
-- El precio es uno por huerto, variedad y día: cambiarlo a mediodía cambia también
-- las cubetas de la mañana, y la pantalla no lo decía. Al revés, corregir la variedad
-- de una fila no cambia las que ya se recogieron allí. Las pantallas lo dicen ahora con
-- el número contado aquí, no en el móvil, que puede ir por detrás.
--
-- Sin SECURITY DEFINER: cada uno cuenta solo lo que ya puede leer (RLS).
-- =============================================================================

-- Las de hoy cuyo precio cambia con el de hoy de una variedad (NULL = el general:
-- las que no tienen precio propio). Mismo criterio que pieceRateOn (pay.ts).
CREATE OR REPLACE FUNCTION public.buckets_priced_today(p_orchard_id uuid, p_variety text)
RETURNS integer
LANGUAGE sql STABLE
SET search_path = public
AS $$
    WITH d AS (SELECT (now() AT TIME ZONE 'Pacific/Auckland')::date AS today)
    SELECT count(*)::integer
    FROM d
    JOIN public.bucket_records b
      ON b.orchard_id = p_orchard_id
     AND b.scanned_at >= (d.today::timestamp AT TIME ZONE 'Pacific/Auckland')
     AND b.scanned_at < ((d.today + 1)::timestamp AT TIME ZONE 'Pacific/Auckland')
    WHERE b.deleted_at IS NULL
      AND b.quality_grade IS DISTINCT FROM 'reject'
      AND CASE WHEN NULLIF(btrim(p_variety), '') IS NULL
               THEN NOT EXISTS (
                   SELECT 1 FROM public.piece_rates r
                   WHERE r.orchard_id = b.orchard_id AND r.effective_date <= d.today
                     AND NULLIF(btrim(r.variety), '') IS NOT NULL
                     AND lower(btrim(r.variety)) = lower(btrim(b.variety)))
               ELSE lower(btrim(b.variety)) = lower(btrim(p_variety))
          END;
$$;

-- Las recogidas esta temporada en unas filas con otra variedad que la de ahora
CREATE OR REPLACE FUNCTION public.buckets_keeping_variety(p_block_id uuid, p_from integer, p_to integer, p_variety text)
RETURNS TABLE (variety text, buckets integer)
LANGUAGE sql STABLE
SET search_path = public
AS $$
    SELECT mode() WITHIN GROUP (ORDER BY NULLIF(btrim(b.variety), '')), count(*)::integer
    FROM public.orchard_blocks k
    JOIN public.harvest_seasons s ON s.id = k.season_id
    JOIN public.bucket_records b
      ON b.orchard_id = k.orchard_id
     AND b.scanned_at >= (s.start_date::timestamp AT TIME ZONE 'Pacific/Auckland')
     AND (s.status = 'active' OR s.end_date IS NULL
          OR b.scanned_at < ((s.end_date + 1)::timestamp AT TIME ZONE 'Pacific/Auckland'))
    WHERE k.id = p_block_id
      AND b.row_number BETWEEN p_from AND p_to
      AND b.deleted_at IS NULL
      AND b.quality_grade IS DISTINCT FROM 'reject'
      AND lower(COALESCE(btrim(b.variety), '')) <> lower(COALESCE(btrim(p_variety), ''))
    GROUP BY lower(COALESCE(btrim(b.variety), ''))
    ORDER BY 2 DESC, 1;
$$;

REVOKE EXECUTE ON FUNCTION public.buckets_priced_today(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.buckets_keeping_variety(uuid, integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buckets_priced_today(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.buckets_keeping_variety(uuid, integer, integer, text) TO authenticated, service_role;
