-- Una petición de transporte nueva avisa a Logística. En un huerto sin nadie de
-- Logística (activo) no se enteraba nadie: ahora avisa a los managers, que son
-- quienes asignan el vehículo en ese caso.
CREATE OR REPLACE FUNCTION public.push_on_transport_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_params jsonb;
    v_to uuid[];
BEGIN
    BEGIN
        IF NEW.deleted_at IS NOT NULL THEN RETURN NULL; END IF;
        v_params := jsonb_build_object('requester_name', NEW.requester_name, 'zone', NEW.zone,
                                       'bins', NEW.bins_count, 'priority', NEW.priority);
        IF TG_OP = 'INSERT' THEN
            IF NEW.status = 'pending' THEN
                v_to := public.push_orchard_role_ids(NEW.orchard_id, ARRAY['logistics']);
                IF cardinality(v_to) = 0 THEN
                    v_to := array_remove(
                        public.push_orchard_role_ids(NEW.orchard_id, ARRAY['manager']), NEW.requested_by);
                END IF;
                PERFORM public.enqueue_push(
                    v_to, 'transport_new', v_params, 'transport_new:' || NEW.id, NEW.orchard_id);
            END IF;
        ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('assigned', 'completed') THEN
            PERFORM public.enqueue_push(
                ARRAY[NEW.requested_by],
                'transport_' || NEW.status, v_params, 'transport_' || NEW.status || ':' || NEW.id, NEW.orchard_id);
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'push_on_transport_request: %', SQLERRM;
    END;
    RETURN NULL;
END;
$$;
