-- =============================================================================
-- Reabrir un día cerrado
--
-- Los avisos dicen «pídele a un administrador que reabra el día», y ninguna pantalla
-- lo hacía. reopen_day: solo un admin, con el motivo en la auditoría, y nunca dentro
-- de una semana de pago cerrada (primero se reabre la semana: lo pagado no cambia
-- por debajo). La regla de la semana va en el trigger para que valga también
-- escribiendo la fila.
-- =============================================================================

-- Igual que en 20261224013000 más la semana de pago cerrada
CREATE OR REPLACE FUNCTION public.guard_day_closure()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
    END IF;

    IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.status = 'closed' THEN
        IF TG_OP = 'DELETE'
           OR NEW.status IS DISTINCT FROM 'closed'
           OR NEW.id IS DISTINCT FROM OLD.id
           OR NEW.orchard_id IS DISTINCT FROM OLD.orchard_id
           OR NEW.date IS DISTINCT FROM OLD.date
           OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
            IF NOT public.is_role(ARRAY['admin']) THEN
                RAISE EXCEPTION 'DAY_CLOSED: day % is closed for this orchard. Only an admin can reopen it.', OLD.date
                    USING ERRCODE = '42501';
            END IF;
            IF public.is_pay_day_closed(OLD.date) THEN
                RAISE EXCEPTION 'PAY_WEEK_CLOSED: the pay week containing % is closed. Reopen it first.', OLD.date
                    USING ERRCODE = 'P0001';
            END IF;
        END IF;
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    IF NEW.status = 'closed' THEN
        IF TG_OP = 'UPDATE' AND OLD.status = 'closed' THEN
            NEW.closed_by := OLD.closed_by;
            NEW.closed_at := OLD.closed_at;
        ELSE
            NEW.closed_by := v_uid;
            NEW.closed_at := now();
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guard_day_closure() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.guard_day_closure() IS
    'Only an admin can reopen, move or delete a closed day, never inside a closed pay week; closing is signed by the caller with server time.';

-- true: reabierto. false: no estaba cerrado (o ya se reabrió), no se apunta nada
CREATE OR REPLACE FUNCTION public.reopen_day(p_orchard_id uuid, p_date date, p_reason text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason text := trim(COALESCE(p_reason, ''));
    v_id uuid;
BEGIN
    IF NOT (public.is_role(ARRAY['admin']) AND public.mfa_satisfied()) THEN
        RAISE EXCEPTION 'Only an admin can reopen a closed day' USING ERRCODE = '42501';
    END IF;
    IF char_length(v_reason) NOT BETWEEN 5 AND 500 THEN
        RAISE EXCEPTION 'REASON_LENGTH: reopening a day needs a reason of 5 to 500 characters' USING ERRCODE = '22023';
    END IF;

    PERFORM public.hold_pay_week_open(p_date);
    UPDATE public.day_closures SET status = 'open'
    WHERE orchard_id = p_orchard_id AND date = p_date AND status = 'closed' AND deleted_at IS NULL
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
        RETURN false;
    END IF;

    -- El motivo va solo aquí: day_closures la lee cualquier cuenta del huerto
    INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_values)
    VALUES (auth.uid(), 'CUSTOM', 'day_closures', v_id, jsonb_build_object(
        'event', 'day_reopened', 'orchard_id', p_orchard_id, 'date', p_date, 'reason', v_reason));
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.reopen_day(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reopen_day(uuid, date, text) TO authenticated;
COMMENT ON FUNCTION public.reopen_day(uuid, date, text) IS
    'Admin only, with a reason (audit_logs, event day_reopened). Refused inside a closed pay week.';
