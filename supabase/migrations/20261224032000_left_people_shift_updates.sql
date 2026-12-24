-- =============================================================================
-- Tampoco se le pasa un turno a quien ya está de baja
--
-- 20261224019000 rechaza el alta de un fichaje posterior a la baja, pero solo
-- miraba el INSERT. Con la sesión de un team leader bastaba fichar a alguien en
-- activo y cambiar picker_id, o subir un turno de antes de la baja y moverlo a
-- hoy. Y archived_at se podía mandar en el futuro, con lo que la regla no saltaba.
--
-- 1) trg_guard_shift_after_leaving: con sesión de usuario, un cambio de persona,
--    día u hora de entrada sigue la misma regla que el alta. Corregir un turno
--    de antes de la baja sigue igual, y una fila antigua que ya la incumplía se
--    puede corregir (no empeora). Sin auth.uid() (servidor, SQL) no hay regla.
-- 2) set_picker_archived_at (igual que en 20261224011000 más esto): con sesión,
--    la fecha de la baja la pone la BD, y mientras dure la baja no se mueve.
--
-- manage-attendance ficha y corrige con la sesión de quien llama: estas reglas
-- también le valen. Con la clave de servicio, no.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_shift_after_leaving()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_left timestamptz;
    v_left_day date;
BEGIN
    IF auth.uid() IS NULL OR (
           NEW.picker_id IS NOT DISTINCT FROM OLD.picker_id
       AND NEW.date IS NOT DISTINCT FROM OLD.date
       AND NEW.check_in IS NOT DISTINCT FROM OLD.check_in
    ) THEN
        RETURN NEW;
    END IF;

    -- LEAST ignora los NULL; sin ninguna fecha, no entra nada
    SELECT COALESCE(LEAST(p.archived_at, p.deleted_at), '-infinity'::timestamptz) INTO v_left
    FROM public.pickers p
    WHERE p.id = NEW.picker_id
      AND (p.deleted_at IS NOT NULL OR p.status IN ('inactive', 'archived'));
    IF NOT FOUND THEN
        RETURN NEW;
    END IF;
    v_left_day := (v_left AT TIME ZONE 'Pacific/Auckland')::date;

    IF COALESCE(NEW.check_in, now()) < v_left AND NEW.date <= v_left_day THEN
        RETURN NEW;
    END IF;
    -- Fila antigua que ya era posterior a la baja de esta misma persona
    IF NEW.picker_id IS NOT DISTINCT FROM OLD.picker_id
       AND (COALESCE(OLD.check_in, now()) >= v_left OR OLD.date > v_left_day) THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'PERSON_LEFT: this person had already left on %. Bring them back in HR before giving them this shift.', v_left_day
        USING ERRCODE = '42501';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guard_shift_after_leaving() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.guard_shift_after_leaving() IS
    'With a user session, a shift cannot be moved to a person, day or check-in time after that person left (same rule as the INSERT policy "No check-in after the person left").';

DROP TRIGGER IF EXISTS trg_guard_shift_after_leaving ON public.daily_attendance;
CREATE TRIGGER trg_guard_shift_after_leaving
    BEFORE UPDATE OF picker_id, date, check_in ON public.daily_attendance
    FOR EACH ROW EXECUTE FUNCTION public.guard_shift_after_leaving();

CREATE OR REPLACE FUNCTION public.set_picker_archived_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.status IS NULL OR NEW.status NOT IN ('inactive', 'archived') THEN
        NEW.archived_at := NULL;
    ELSIF TG_OP = 'UPDATE' AND COALESCE(OLD.status, 'active') NOT IN ('inactive', 'archived')
          AND (auth.uid() IS NOT NULL OR NEW.archived_at IS NOT DISTINCT FROM OLD.archived_at) THEN
        NEW.archived_at := now();
    ELSIF auth.uid() IS NOT NULL THEN
        -- Alta ya de baja, o cambio en una baja que ya tenía fecha
        NEW.archived_at := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.archived_at, now()) ELSE now() END;
    ELSE
        NEW.archived_at := COALESCE(NEW.archived_at, now());
    END IF;
    RETURN NEW;
END;
$$;
