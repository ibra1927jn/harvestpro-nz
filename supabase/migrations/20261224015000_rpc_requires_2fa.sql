-- =============================================================================
-- 2FA dentro de las funciones que se saltan el RLS
--
-- La política «Require 2FA for privileged roles» no llega a las funciones
-- SECURITY DEFINER. Con solo la contraseña de un manager o de RRHH (aal1) se
-- podía registrar un dispositivo ajeno y recibir sus notificaciones (nombres,
-- notas de calidad, permisos) y meter gente en sus grupos de chat.
-- Tres funciones iguales que antes más esa comprobación (cuenta activa y 2FA):
-- register_push_subscription, set_conversation_muted y update_conversation.
--
-- update_my_profile no cambia: solo toca la fila propia, que el RLS de users ya
-- deja editar en aal1. 70_mfa.sql vigila que no aparezca otra sin comprobar.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.register_push_subscription(
    p_endpoint text,
    p_p256dh text,
    p_auth text,
    p_user_agent text DEFAULT NULL::text,
    p_muted_types text[] DEFAULT '{}'::text[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
    END IF;
    IF NOT public.is_active_member() OR NOT public.mfa_satisfied() THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF p_endpoint IS NULL OR p_endpoint !~ '^https://' OR char_length(p_endpoint) > 1000 THEN
        RAISE EXCEPTION 'Invalid push endpoint' USING ERRCODE = '22023';
    END IF;
    IF coalesce(char_length(p_p256dh), 0) NOT BETWEEN 20 AND 200
       OR coalesce(char_length(p_auth), 0) NOT BETWEEN 8 AND 100 THEN
        RAISE EXCEPTION 'Invalid push keys' USING ERRCODE = '22023';
    END IF;

    -- El dispositivo era de otra cuenta (cerró sesión sin red, o el navegador lo
    -- comparte): esa cuenta deja de recibir aquí
    DELETE FROM public.push_subscriptions WHERE endpoint = p_endpoint AND user_id <> v_uid;

    INSERT INTO public.push_subscriptions (user_id, endpoint, keys_p256dh, keys_auth, user_agent, muted_types, updated_at)
    VALUES (v_uid, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300), coalesce(p_muted_types, '{}'), now())
    ON CONFLICT (endpoint) DO UPDATE
        SET keys_p256dh = EXCLUDED.keys_p256dh,
            keys_auth = EXCLUDED.keys_auth,
            user_agent = EXCLUDED.user_agent,
            muted_types = EXCLUDED.muted_types,
            updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.set_conversation_muted(p_conversation_id uuid, p_muted boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid text := (SELECT auth.uid())::text;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
    END IF;
    IF NOT public.is_active_member() OR NOT public.mfa_satisfied() THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    UPDATE public.conversations
    SET muted_by = CASE
            WHEN p_muted THEN array_append(array_remove(muted_by, v_uid), v_uid)
            ELSE array_remove(muted_by, v_uid)
        END
    WHERE id = p_conversation_id AND v_uid = ANY (participant_ids);
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Conversation not found' USING ERRCODE = 'P0002';
    END IF;
    RETURN p_muted;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_conversation(
    p_conversation_id uuid,
    p_name text DEFAULT NULL::text,
    p_add uuid[] DEFAULT NULL::uuid[],
    p_remove uuid[] DEFAULT NULL::uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := (SELECT auth.uid());
    v_conv public.conversations%ROWTYPE;
    v_name text;
    v_ids text[];
    v_bad int;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
    END IF;
    -- Una cuenta dada de baja (o privilegiada sin 2FA) no gestiona nada
    IF NOT public.is_active_member() OR NOT public.mfa_satisfied() THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_conv FROM public.conversations WHERE id = p_conversation_id FOR UPDATE;
    IF NOT FOUND OR NOT (v_uid::text = ANY (v_conv.participant_ids)) THEN
        RAISE EXCEPTION 'Conversation not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_conv.type <> 'group' THEN
        RAISE EXCEPTION 'Only group chats can be changed' USING ERRCODE = '22023';
    END IF;
    IF v_conv.created_by IS DISTINCT FROM v_uid AND NOT (SELECT public.is_role(ARRAY['manager', 'admin'])) THEN
        RAISE EXCEPTION 'Only the group creator or a manager can change the group' USING ERRCODE = '42501';
    END IF;

    v_name := v_conv.name;
    IF p_name IS NOT NULL THEN
        v_name := btrim(p_name);
        IF char_length(v_name) NOT BETWEEN 1 AND 80 THEN
            RAISE EXCEPTION 'Group name must be 1-80 characters' USING ERRCODE = '22023';
        END IF;
    END IF;

    v_ids := v_conv.participant_ids;
    IF p_add IS NOT NULL AND cardinality(p_add) > 0 THEN
        -- Solo cuentas que existen y siguen activas
        SELECT count(*) INTO v_bad
        FROM unnest(p_add) AS a(id)
        WHERE NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = a.id AND u.is_active IS DISTINCT FROM false);
        IF v_bad > 0 THEN
            RAISE EXCEPTION 'Some people cannot be added' USING ERRCODE = '22023';
        END IF;
        SELECT array_agg(DISTINCT x ORDER BY x) INTO v_ids
        FROM unnest(v_ids || p_add::text[]) AS x;
    END IF;
    IF p_remove IS NOT NULL AND cardinality(p_remove) > 0 THEN
        SELECT COALESCE(array_agg(x ORDER BY x), '{}') INTO v_ids
        FROM unnest(v_ids) AS x
        WHERE x <> ALL (p_remove::text[]);
    END IF;
    IF cardinality(v_ids) < 2 THEN
        RAISE EXCEPTION 'A group needs at least two people' USING ERRCODE = '22023';
    END IF;
    IF cardinality(v_ids) > 500 THEN
        RAISE EXCEPTION 'Too many people in the group' USING ERRCODE = '22023';
    END IF;

    UPDATE public.conversations
    SET name = v_name,
        participant_ids = v_ids,
        -- quien sale deja de tenerla silenciada
        muted_by = ARRAY(SELECT m FROM unnest(muted_by) AS m WHERE m = ANY (v_ids)),
        updated_at = now()
    WHERE id = p_conversation_id
    RETURNING * INTO v_conv;

    RETURN jsonb_build_object(
        'id', v_conv.id,
        'name', v_conv.name,
        'type', v_conv.type,
        'participant_ids', to_jsonb(v_conv.participant_ids),
        'created_by', v_conv.created_by
    );
END;
$$;
