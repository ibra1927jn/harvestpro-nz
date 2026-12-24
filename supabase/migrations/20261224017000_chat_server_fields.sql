-- =============================================================================
-- Chat: leído, hora y creador no los decide quien envía
--
-- Quien enviaba podía mandar el mensaje ya marcado como leído por el otro (sin
-- aviso y con «prueba» de lectura), fecharlo en el futuro, o crear un grupo como
-- si lo hubiera creado —y silenciado— otra persona. Con sesión de usuario:
--   · chat_messages: nadie lo ha leído todavía; la hora nunca es del futuro. La
--     del pasado se respeta: la cola sin conexión manda cuándo se escribió.
--   · conversations: la crea quien llama, sin silenciar por nadie.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.set_chat_message_server_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL THEN
        NEW.read_by := '{}';
        NEW.created_at := LEAST(COALESCE(NEW.created_at, now()), now());
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_chat_message_server_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_chat_message_server_fields ON public.chat_messages;
CREATE TRIGGER trg_chat_message_server_fields
    BEFORE INSERT ON public.chat_messages
    FOR EACH ROW EXECUTE FUNCTION public.set_chat_message_server_fields();

CREATE OR REPLACE FUNCTION public.set_conversation_server_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL THEN
        NEW.created_by := auth.uid();
        NEW.muted_by := '{}';
        NEW.created_at := now();
        NEW.updated_at := now();
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_conversation_server_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_conversation_server_fields ON public.conversations;
CREATE TRIGGER trg_conversation_server_fields
    BEFORE INSERT ON public.conversations
    FOR EACH ROW EXECUTE FUNCTION public.set_conversation_server_fields();
