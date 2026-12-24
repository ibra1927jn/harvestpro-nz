/**
 * Bandeja de salida de mensajes de chat.
 *
 * Todo mensaje se guarda cifrado en el móvil antes de enviarlo y se borra cuando
 * el servidor lo tiene: Android puede cerrar la app con el envío a medias. Cada
 * uno lleva su id desde el principio: si un envío se corta y se repite, no se duplica.
 */
import { db, type QueuedMessage } from './db';
import { encryptRecord, decryptRecord } from './dbCrypto';
import { messagingRepository } from '@/repositories/messaging.repository';
import { chatAttachmentsService } from './chat-attachments.service';
import { pendingFiles } from './pending-uploads.service';
import { isHeldForOwner, isWaitingFor2FA, sessionUserId } from './sync-queue/queueOwner';
import { maxRetriesFor } from './sync-queue/categorizeError';
import { createRetryScheduler } from './sync-queue/retryScheduler';
import { logger } from '@/utils/logger';

/** El archivo del adjunto ya no está en el móvil (se borraron los datos de la app) */
const ATTACHMENT_LOST = 'Attachment file is no longer on this device';

/**
 * Por qué no salió: sin señal, el servidor falló al recibirlo (saturado, reiniciándose:
 * pasa solo) o lo rechazó. Solo lo rechazado queda como «No enviado».
 */
function whyNotSent(e: unknown): 'no_signal' | 'server_busy' | 'rejected' {
    const { message = String(e), status, code } = (e ?? {}) as { message?: string; status?: number; code?: string };
    if (code === '23505' || message === ATTACHMENT_LOST) return 'rejected';
    // Token caducado: el almacén de archivos lo dice con un 400
    if (message.includes('"exp" claim')) return 'server_busy';
    if (status) return status >= 500 || [401, 408, 429].includes(status) ? 'server_busy' : 'rejected';
    if (/fetch|network|offline|timeout|load failed/i.test(message)) return 'no_signal';
    return code ? 'rejected' : 'server_busy';
}

/** Los adjuntos van por su carril: una foto que no acaba de subir no retiene los textos */
type LaneName = 'text' | 'file';
const newLane = () => ({
    /** Pasada en marcha */
    running: null as Promise<number> | null,
    /** Se pidió enviar con una pasada en marcha: al acabar se mira otra vez */
    again: false,
    scheduleRetry: createRetryScheduler(),
});
const lanes = { text: newLane(), file: newLane() };

/**
 * Rechazado al reenviar: si un intento anterior llegó al servidor y se perdió la
 * respuesta, el mensaje ya está entregado (p. ej. RLS rechaza el reenvío antes de
 * ver que el id existe). Si no se puede comprobar, se trata como no entregado.
 */
async function alreadyDelivered(id: string): Promise<boolean> {
    try {
        return await messagingRepository.messageExists(id);
    } catch (e) {
        logger.warn('[Outbox] Could not check whether a rejected message was already delivered:', e);
        return false;
    }
}

/** Mensaje propio que aún no llegó: 'pending' (se reintenta solo) o 'failed' (rechazado) */
export type OutboxStatus = 'pending' | 'failed';
export interface OutboxMessage extends QueuedMessage {
    status: OutboxStatus;
}

// Avisos a la pantalla de chat cuando cambia la bandeja (enviado, fallido, reintento, borrado)
type Listener = (discardedId?: string) => void;
const listeners = new Set<Listener>();
const notify = (discardedId?: string) => listeners.forEach(fn => {
    try { fn(discardedId); } catch (e) { logger.warn('[Outbox] listener failed', e); }
});

/** Una pasada por lo que espera en un carril, del más antiguo al más nuevo */
async function sendWaiting(lane: LaneName): Promise<{ sent: number; remaining: number }> {
    const inLane = (m: QueuedMessage) => !!m.upload === (lane === 'file');
    const pending = await db.message_queue.where('synced').equals(0).filter(inLane).toArray();
    if (pending.length === 0) return { sent: 0, remaining: 0 };
    // Solo lo de quien ha entrado (null: sin sesión o con el token por renovar)
    // y con su 2FA puesto si su rol lo pide: el servidor rechaza el resto y un
    // rechazo lo dejaba como «no enviado»
    const userId = await sessionUserId();
    const rows = pending.filter(m => !isHeldForOwner({ owner_id: m.sender_id }, userId));
    if (rows.length === 0 || (await isWaitingFor2FA())) return { sent: 0, remaining: 0 };
    const items = (await Promise.all(
        rows.map(r => decryptRecord('message_queue', r as unknown as Record<string, unknown>))
    )) as unknown as QueuedMessage[];
    items.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    let sent = 0;
    for (const m of items) {
        try {
            const a = m.upload;
            if (a) {
                // Primero el archivo (subir dos veces la misma ruta no falla), luego el mensaje
                const blob = await pendingFiles.get(a.file_id);
                if (blob) {
                    await chatAttachmentsService.upload(a.path, blob, a.mime);
                } else if (!(await alreadyDelivered(m.id))) {
                    throw new Error(ATTACHMENT_LOST);
                }
            }
            await messagingRepository.sendMessage(m.recipient_id, m.sender_id, m.content, {
                id: m.id,
                createdAt: m.timestamp,
                ...(m.reply_to_id ? { replyToId: m.reply_to_id } : {}),
                ...(a ? { attachment: { path: a.path, type: a.type, name: a.name, size: a.size, duration_ms: a.duration_ms } } : {}),
            });
            await messageOutbox.remove(m);
            sent++;
        } catch (e) {
            const why = whyNotSent(e);
            if (why === 'no_signal') break;
            const failure_reason = ((e as { message?: string })?.message ?? String(e)).slice(0, 300);
            const attempts = (m.attempts ?? 0) + 1;
            if (why === 'server_busy' && attempts < maxRetriesFor('server')) {
                // Se queda en la cola y no retiene a los demás
                logger.warn('[Outbox] The server could not take a message, trying later:', e);
                await db.message_queue.update(m.id, { attempts });
                continue;
            }
            if ((e as { code?: string })?.code === '23505' || (await alreadyDelivered(m.id))) {
                // Ya había llegado en un intento anterior
                await messageOutbox.remove(m);
                sent++;
            } else {
                logger.error('[Outbox] Message rejected:', e);
                await db.message_queue.update(m.id, { synced: -1, failure_reason });
            }
        }
        // Quien lo escribió lo ve enviado (o no) ya, sin esperar a los demás
        notify();
    }
    const remaining = await db.message_queue.where('synced').equals(0)
        .filter(m => inLane(m) && !isHeldForOwner({ owner_id: m.sender_id }, userId)).count();
    return { sent, remaining };
}

/** Vacía un carril. Si queda algo con señal se repite sola: volver a tener señal era el único aviso */
function sendLane(name: LaneName): Promise<number> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(0);
    const lane = lanes[name];
    if (lane.running) {
        lane.again = true;
        return lane.running;
    }
    lane.running = (async () => {
        let sent = 0;
        let remaining = 0;
        try {
            do {
                lane.again = false;
                const pass = await sendWaiting(name);
                sent += pass.sent;
                remaining = pass.remaining;
            } while (lane.again);
        } finally {
            lane.running = null;
            lane.scheduleRetry(remaining, () => {
                sendLane(name).catch(e => logger.warn('[Outbox] Retry failed:', e));
            });
            notify();
        }
        return sent;
    })();
    return lane.running;
}

export const messageOutbox = {
    /** Guarda el mensaje en el móvil; con adjunto, su archivo a la vez (o los dos o ninguno) */
    async queue(msg: Omit<QueuedMessage, 'synced'>, file?: Blob): Promise<void> {
        const record = { ...msg, synced: 0 };
        const fileRow = file ? await pendingFiles.seal(msg.id, 'chat', file, msg.upload?.mime) : null;
        const row = await encryptRecord('message_queue', record).catch(e => {
            logger.error('[Outbox] Encryption failed, storing unencrypted:', e);
            return record;
        });
        await db.transaction('rw', db.message_queue, db.pending_files, async () => {
            if (fileRow) await db.pending_files.put(fileRow);
            await db.message_queue.put(row);
        });
        notify();
    },

    /**
     * Suscribirse a cambios de la bandeja (con el id si quien lo escribió lo ha borrado).
     * Devuelve la función para darse de baja.
     */
    subscribe(fn: Listener): () => void {
        listeners.add(fn);
        return () => { listeners.delete(fn); };
    },

    /**
     * Mensajes propios de una conversación que aún no están en el servidor
     * (pendientes o rechazados), descifrados y del más antiguo al más nuevo.
     * La conversación los enseña para que quien escribe sepa que no llegaron.
     */
    async forConversation(conversationId: string): Promise<OutboxMessage[]> {
        const rows = await db.message_queue.where('recipient_id').equals(conversationId).toArray();
        const items = (await Promise.all(
            rows.map(r => decryptRecord('message_queue', r as unknown as Record<string, unknown>))
        )) as unknown as QueuedMessage[];
        return items
            .filter(m => m.synced === 0 || m.synced === -1)
            .map(m => ({ ...m, status: (m.synced === -1 ? 'failed' : 'pending') as OutboxStatus }))
            .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    },

    /**
     * Reintentar un mensaje rechazado (botón "Retry"). Mismo id: si en realidad
     * ya había llegado, el servidor lo reconoce (23505) y no se duplica.
     */
    async retry(id: string): Promise<void> {
        await db.message_queue.update(id, { synced: 0, failure_reason: undefined, attempts: 0 });
        notify();
        await this.flush();
    },

    /** Quita el mensaje de la bandeja y, si llevaba adjunto, su archivo */
    async remove(m: Pick<QueuedMessage, 'id' | 'upload'>): Promise<void> {
        await db.message_queue.delete(m.id);
        if (m.upload) await pendingFiles.delete(m.upload.file_id);
    },

    /** Quien lo escribió lo da por perdido (el archivo de un mensaje lleva su mismo id) */
    async discard(id: string): Promise<void> {
        await db.message_queue.delete(id);
        await pendingFiles.delete(id);
        notify(id);
    },

    async pendingCount(): Promise<number> {
        return db.message_queue.where('synced').equals(0).count();
    },

    /**
     * Envía lo pendiente, del más antiguo al más nuevo. Devuelve cuántos salieron. Con
     * una pasada en marcha se une a ella, y después sale también lo recién escrito.
     */
    async flush(): Promise<number> {
        const [texts, files] = await Promise.all([sendLane('text'), sendLane('file')]);
        return texts + files;
    },
};
