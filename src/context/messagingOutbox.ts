/**
 * Une los mensajes del servidor con los propios que aún están en la bandeja de
 * salida (pendientes o rechazados), para que quien escribe vea cuáles no han
 * llegado. Lógica pura (sin React).
 */
import type { OutboxMessage } from '@/services/message-outbox.service';
import type { DBMessage } from './messaging.types';
import type { MessagePriority } from '../types';

export function outboxToMessage(m: OutboxMessage): DBMessage {
    return {
        id: m.id,
        sender_id: m.sender_id,
        conversation_id: m.recipient_id,
        content: m.content,
        priority: (m.priority as MessagePriority | undefined) ?? 'normal',
        read_by: [],
        created_at: m.timestamp,
        delivery: m.status,
        ...(m.reply_to_id ? { reply_to_id: m.reply_to_id } : {}),
        ...(m.failure_reason ? { failure_reason: m.failure_reason } : {}),
        ...(m.upload ? {
            attachment_path: m.upload.path,
            attachment_type: m.upload.type,
            attachment_name: m.upload.name ?? null,
            attachment_size: m.upload.size,
            duration_ms: m.upload.duration_ms ?? null,
            local_file_id: m.upload.file_id,
        } : {}),
    };
}

/**
 * Mensajes del servidor + los de la bandeja que el servidor aún no tiene, en
 * orden de fecha. Si un mensaje ya está en el servidor (llegó pero la bandeja
 * no se enteró: respuesta perdida) se enseña como entregado: nunca dos veces.
 */
export function mergeOutbox(server: DBMessage[], outbox: OutboxMessage[]): DBMessage[] {
    const onServer = new Set(server.map(m => m.id));
    return withExtra(server, outbox.filter(m => !onServer.has(m.id)).map(outboxToMessage));
}

const withExtra = (list: DBMessage[], extra: DBMessage[]): DBMessage[] =>
    extra.length === 0 ? list : [...list, ...extra].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

/**
 * Cómo va lo propio que ya se ve, sin volver a bajar la conversación: lo que ya no está
 * en la bandeja ha llegado. La misma lista si no cambia nada (no se mueve la pantalla).
 */
export function followOutbox(shown: DBMessage[], outbox: OutboxMessage[]): DBMessage[] {
    const waiting = new Map(outbox.map(m => [m.id, m]));
    const settled = shown.map(m => {
        const inOutbox = waiting.get(m.id);
        if (!m.delivery || m.delivery === inOutbox?.status) return m;
        return { ...m, delivery: inOutbox?.status, failure_reason: inOutbox?.failure_reason };
    });
    const same = settled.every((m, i) => m === shown[i]);
    const onScreen = new Set(shown.map(m => m.id));
    return withExtra(same ? shown : settled, outbox.filter(m => !onScreen.has(m.id)).map(outboxToMessage));
}

/**
 * Lista recién leída del servidor, sin perder lo que se escribió o llegó mientras venía de
 * camino (se leyó antes y no lo trae). `before` es lo que se veía al pedirla.
 */
export function keepNewer(loaded: DBMessage[], before: DBMessage[], shown: DBMessage[]): DBMessage[] {
    const known = new Set([...loaded, ...before.filter(m => !m.delivery)].map(m => m.id));
    return withExtra(loaded, shown.filter(m => !known.has(m.id)));
}
