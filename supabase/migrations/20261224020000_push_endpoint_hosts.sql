-- =============================================================================
-- Suscripciones push: solo servidores push conocidos
--
-- send-push manda un POST a la dirección guardada en push_subscriptions. El alta
-- por RPC pedía https, pero un INSERT directo aceptaba cualquier dirección: se
-- podía hacer que el servidor llamara a servicios internos (http://kong:8000).
-- Se admiten los de los navegadores: Google (Chrome, Edge en Android…), Mozilla,
-- Apple y Windows. Vale para el INSERT y para register_push_subscription.
--
-- Es un trigger y no un CHECK: las filas que ya hay no se tocan (se pueden
-- silenciar y borrar; el emisor vuelve a mirar la dirección antes de enviar), y
-- el servidor (sin auth.uid()) puede usar un receptor local en las pruebas.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_push_endpoint()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    -- Tras el servidor solo puede venir ":443" y "/": ni usuario@ ni otro puerto
    IF auth.uid() IS NOT NULL AND (
        NEW.endpoint IS NULL
        OR NEW.endpoint !~* ('^https://(fcm\.googleapis\.com'
            || '|([a-z0-9-]+\.)+push\.services\.mozilla\.com'
            || '|([a-z0-9-]+\.)+push\.apple\.com'
            || '|([a-z0-9-]+\.)+notify\.windows\.com)(:443)?/[^[:space:]]*$')
    ) THEN
        RAISE EXCEPTION 'Invalid push endpoint' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guard_push_endpoint() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.guard_push_endpoint() IS
    'Users can only store https endpoints of FCM, Mozilla, Apple or Windows push services.';

DROP TRIGGER IF EXISTS trg_guard_push_endpoint ON public.push_subscriptions;
CREATE TRIGGER trg_guard_push_endpoint
    BEFORE INSERT OR UPDATE OF endpoint ON public.push_subscriptions
    FOR EACH ROW EXECUTE FUNCTION public.guard_push_endpoint();
