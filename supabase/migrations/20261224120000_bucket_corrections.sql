-- =============================================================================
-- Corregir una cubeta apuntada a quien no era (pegatina equivocada, dos personas
-- que se cambian la tarjeta, la misma persona dada de alta dos veces).
--
-- El manager y el admin ya podían cambiarlas o borrarlas con una llamada REST, sin
-- pantalla, sin motivo y sin dejar rastro; en un día cerrado cambiaba 0 filas sin
-- decir nada. Ahora hay una sola vía:
--   · correct_buckets(): mover a otra persona, quitar de la paga o devolverla, con
--     motivo. Comprueba rol, huerto, día cerrado y (por el trigger de siempre) la
--     semana de pago de las dos personas. Todo o nada.
--   · Quitada = deleted_at: el id sigue ocupado, así que si el móvil reenvía la misma
--     cubeta no vuelve a entrar. La fila, la variedad y el precio no cambian al mover.
--   · Cualquier cambio o borrado, venga de donde venga, deja una fila en audit_logs con
--     antes, después y quién. Las altas no: son miles al día y ya llevan quién escaneó.
-- =============================================================================

-- ── 1. Rastro ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.audit_bucket_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason text := NULLIF(current_setting('app.bucket_reason', true), '');
BEGIN
    -- Sin EXCEPTION a propósito: es dinero; si no se puede apuntar, no se cambia
    INSERT INTO public.audit_logs (user_id, user_email, action, table_name, record_id, old_values, new_values)
    VALUES (
        auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()), TG_OP, TG_TABLE_NAME, OLD.id,
        to_jsonb(OLD),
        CASE WHEN TG_OP = 'UPDATE'
             THEN to_jsonb(NEW) || CASE WHEN v_reason IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reason', v_reason) END
        END
    );
    RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.audit_bucket_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS audit_bucket_records ON public.bucket_records;
CREATE TRIGGER audit_bucket_records
    AFTER UPDATE OR DELETE ON public.bucket_records
    FOR EACH ROW EXECUTE FUNCTION public.audit_bucket_change();

-- ── 2. Sin cambios directos ─────────────────────────────────────────────────
-- Ninguna pantalla los usa. Sin el permiso la llamada falla con 42501 en vez de
-- contestar «0 filas». Las políticas RESTRICTIVE de día cerrado se quedan.
DROP POLICY IF EXISTS "Managers correct bucket records" ON public.bucket_records;
DROP POLICY IF EXISTS "Managers delete bucket records" ON public.bucket_records;
REVOKE UPDATE, DELETE, TRUNCATE ON public.bucket_records FROM anon, authenticated;

-- ── 3. La corrección ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.correct_buckets(
    p_action text,              -- 'reassign' | 'remove' | 'put_back'
    p_bucket_ids uuid[],
    p_picker_id uuid,           -- de quién son en la pantalla de quien corrige
    p_reason text,
    p_to_picker_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ids uuid[] := ARRAY(SELECT DISTINCT x FROM unnest(p_bucket_ids) x WHERE x IS NOT NULL ORDER BY x);
    v_reason text := btrim(COALESCE(p_reason, ''));
    v_admin boolean := public.is_role(ARRAY['admin']);
    b public.bucket_records%ROWTYPE;
    v_day date;
    v_at timestamptz;
    v_done integer := 0;
BEGIN
    -- is_role ya comprueba cuenta activa y 2FA; el 2FA se repite: esta función se salta el RLS
    IF NOT (v_admin OR public.is_role(ARRAY['manager'])) OR NOT public.mfa_satisfied() THEN
        RAISE EXCEPTION 'Not allowed to correct buckets' USING ERRCODE = '42501';
    END IF;
    IF p_action IS NULL OR p_action NOT IN ('reassign', 'remove', 'put_back') THEN
        RAISE EXCEPTION 'Unknown correction' USING ERRCODE = '22023';
    END IF;
    IF v_reason = '' THEN
        RAISE EXCEPTION 'REASON_REQUIRED: say why these buckets change' USING ERRCODE = '22023';
    END IF;
    IF cardinality(v_ids) = 0 OR cardinality(v_ids) > 1000 THEN
        RAISE EXCEPTION 'Choose between 1 and 1000 buckets' USING ERRCODE = '22023';
    END IF;
    IF p_action = 'reassign' AND (p_to_picker_id IS NULL OR p_to_picker_id = p_picker_id) THEN
        RAISE EXCEPTION 'Choose the person who picked them' USING ERRCODE = '22023';
    END IF;

    -- El motivo viaja al rastro (audit_bucket_change) dentro de esta transacción
    PERFORM set_config('app.bucket_reason', left(v_reason, 500), true);

    FOR b IN SELECT * FROM public.bucket_records WHERE id = ANY (v_ids) ORDER BY id FOR UPDATE LOOP
        IF NOT v_admin AND b.orchard_id IS DISTINCT FROM public.get_my_orchard_id() THEN
            RAISE EXCEPTION 'Not allowed to correct buckets of another orchard' USING ERRCODE = '42501';
        END IF;
        -- Otro la cambió mientras tanto, o la pantalla es vieja
        IF b.picker_id IS DISTINCT FROM p_picker_id OR (b.deleted_at IS NULL) = (p_action = 'put_back') THEN
            RAISE EXCEPTION 'BUCKET_CHANGED: someone else already changed one of these buckets' USING ERRCODE = 'P0001';
        END IF;
        v_day := (b.scanned_at AT TIME ZONE 'Pacific/Auckland')::date;
        IF public.is_attendance_day_closed(b.orchard_id, v_day) THEN
            RAISE EXCEPTION 'DAY_CLOSED: % is closed for this orchard. Reopen the day first.', v_day USING ERRCODE = 'P0001';
        END IF;

        IF p_action = 'reassign' THEN
            -- Gente del huerto, o prestada por otro que trabajó aquí ese día. También quien ya
            -- se fue: si las recogió, se le pagan
            IF NOT EXISTS (
                SELECT 1 FROM public.pickers p
                WHERE p.id = p_to_picker_id AND p.deleted_at IS NULL
                  AND (p.orchard_id = b.orchard_id
                       OR EXISTS (SELECT 1 FROM public.daily_attendance a
                                  WHERE a.picker_id = p.id AND a.orchard_id = b.orchard_id AND a.date = v_day AND a.deleted_at IS NULL)
                       OR EXISTS (SELECT 1 FROM public.bucket_records o
                                  WHERE o.picker_id = p.id AND o.orchard_id = b.orchard_id AND o.id <> b.id
                                    AND (o.scanned_at AT TIME ZONE 'Pacific/Auckland')::date = v_day))
            ) THEN
                RAISE EXCEPTION 'NOT_IN_ORCHARD: that person did not work in this orchard that day' USING ERRCODE = '22023';
            END IF;
            -- (persona, instante) es única: si la otra tiene una en el mismo, un microsegundo después
            v_at := b.scanned_at;
            WHILE EXISTS (SELECT 1 FROM public.bucket_records o WHERE o.picker_id = p_to_picker_id AND o.scanned_at = v_at) LOOP
                v_at := v_at + interval '1 microsecond';
            END LOOP;
            UPDATE public.bucket_records SET picker_id = p_to_picker_id, scanned_at = v_at WHERE id = b.id;
        ELSE
            UPDATE public.bucket_records SET deleted_at = CASE WHEN p_action = 'remove' THEN now() END WHERE id = b.id;
        END IF;
        v_done := v_done + 1;
    END LOOP;

    IF v_done <> cardinality(v_ids) THEN
        RAISE EXCEPTION 'BUCKET_CHANGED: one of these buckets no longer exists' USING ERRCODE = 'P0001';
    END IF;
    PERFORM set_config('app.bucket_reason', '', true);
    RETURN v_done;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.correct_buckets(text, uuid[], uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.correct_buckets(text, uuid[], uuid, text, uuid) TO authenticated;
COMMENT ON FUNCTION public.correct_buckets(text, uuid[], uuid, text, uuid) IS
    'The only way to move a bucket to another person, take it out of the pay or put it back. Manager of the orchard or admin, with a reason; refuses closed days and closed pay weeks.';

-- ── 4. Lo que ve la pantalla (SECURITY INVOKER: manda el RLS de quien pregunta) ─
CREATE OR REPLACE FUNCTION public.bucket_people_of_day(p_orchard_id uuid, p_day date)
RETURNS TABLE (picker_id uuid, name text, code text, buckets integer, taken_out integer)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    WITH day_buckets AS (
        SELECT r.picker_id,
               count(*) FILTER (WHERE r.deleted_at IS NULL) AS kept,
               count(*) FILTER (WHERE r.deleted_at IS NOT NULL) AS removed
        FROM public.bucket_records r
        WHERE r.orchard_id = p_orchard_id
          AND r.scanned_at >= (p_day::timestamp AT TIME ZONE 'Pacific/Auckland')
          AND r.scanned_at < ((p_day + 1)::timestamp AT TIME ZONE 'Pacific/Auckland')
        GROUP BY r.picker_id
    )
    SELECT p.id, p.name, p.picker_id, COALESCE(d.kept, 0)::integer, COALESCE(d.removed, 0)::integer
    FROM public.pickers p
    LEFT JOIN day_buckets d ON d.picker_id = p.id
    WHERE d.picker_id IS NOT NULL
       OR (p.deleted_at IS NULL AND (
              (p.orchard_id = p_orchard_id AND COALESCE(p.status, 'active') = 'active')
              OR EXISTS (SELECT 1 FROM public.daily_attendance a
                         WHERE a.picker_id = p.id AND a.orchard_id = p_orchard_id AND a.date = p_day AND a.deleted_at IS NULL)))
    ORDER BY p.name, p.picker_id;
$$;
REVOKE EXECUTE ON FUNCTION public.bucket_people_of_day(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bucket_people_of_day(uuid, date) TO authenticated;

-- Las cubetas de una persona en un día, con su último cambio (para no mover dos veces
-- al deshacer un cambio de tarjetas)
CREATE OR REPLACE FUNCTION public.buckets_of_person(p_orchard_id uuid, p_picker_id uuid, p_day date)
RETURNS TABLE (
    id uuid, scanned_at timestamptz, row_number integer, variety text, quality_grade text,
    scanned_by_name text, taken_out boolean, change text, change_from text, change_reason text, change_by text
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    SELECT r.id, r.scanned_at, r.row_number, r.variety, r.quality_grade, s.name, r.deleted_at IS NOT NULL,
           c.change, CASE WHEN c.change = 'reassign' THEN f.name END, c.reason, c.user_email
    FROM public.bucket_records r
    LEFT JOIN public.pickers s ON s.id = r.scanned_by
    LEFT JOIN LATERAL (
        SELECT a.user_email, a.new_values ->> 'reason' AS reason, (a.old_values ->> 'picker_id')::uuid AS from_id,
               CASE WHEN a.old_values ->> 'picker_id' IS DISTINCT FROM a.new_values ->> 'picker_id' THEN 'reassign'
                    WHEN a.new_values ->> 'deleted_at' IS NOT NULL THEN 'remove'
                    WHEN a.old_values ->> 'deleted_at' IS NOT NULL THEN 'put_back' END AS change
        FROM public.audit_logs a
        WHERE a.table_name = 'bucket_records' AND a.record_id = r.id AND a.action = 'UPDATE'
        ORDER BY a.created_at DESC, (a.new_values ->> 'version')::integer DESC
        LIMIT 1
    ) c ON true
    LEFT JOIN public.pickers f ON f.id = c.from_id
    WHERE r.orchard_id = p_orchard_id
      AND r.picker_id = p_picker_id
      AND r.scanned_at >= (p_day::timestamp AT TIME ZONE 'Pacific/Auckland')
      AND r.scanned_at < ((p_day + 1)::timestamp AT TIME ZONE 'Pacific/Auckland')
    ORDER BY r.scanned_at, r.id;
$$;
REVOKE EXECUTE ON FUNCTION public.buckets_of_person(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buckets_of_person(uuid, uuid, date) TO authenticated;

-- ── 5. Que se enteren los demás móviles ─────────────────────────────────────
-- Una cubeta movida llega en vivo a todo el huerto. Una quitada no: el RLS de runner,
-- calidad y logística no deja ver las borradas, y así se queda. Esto dice solo qué ids
-- de hoy sobran, sin más datos.
CREATE INDEX IF NOT EXISTS idx_bucket_records_taken_out
    ON public.bucket_records (orchard_id, scanned_at) WHERE deleted_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.buckets_taken_out_today(p_orchard_id uuid)
RETURNS SETOF uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT public.is_active_member() OR NOT public.mfa_satisfied() THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF NOT (COALESCE(p_orchard_id = public.get_my_orchard_id(), false)
            OR public.is_role(ARRAY['admin', 'payroll_admin', 'hr_admin'])) THEN
        RAISE EXCEPTION 'Not allowed to see buckets of this orchard' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    SELECT r.id FROM public.bucket_records r
    WHERE r.orchard_id = p_orchard_id AND r.deleted_at IS NOT NULL
      AND r.scanned_at >= ((now() AT TIME ZONE 'Pacific/Auckland')::date::timestamp AT TIME ZONE 'Pacific/Auckland');
END;
$$;
REVOKE EXECUTE ON FUNCTION public.buckets_taken_out_today(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buckets_taken_out_today(uuid) TO authenticated;
