/**
 * Subida de las cubetas escaneadas sin conexión (una pasada).
 *
 * - Va por la función record-bucket (resuelve tarjeta → persona, aplica la
 *   semana cerrada y guarda en bucket_records).
 * - Cada escaneo lleva su id del móvil: si un envío se cortó a medias y se
 *   repite, el servidor lo reconoce y no se duplica.
 * - Un rechazo definitivo (semana cerrada, tarjeta desconocida) se aparta con
 *   su motivo en vez de reintentarlo para siempre.
 * - Cada una dice quién la escaneó: en un móvil compartido la sube quien esté dentro.
 *
 * bucketLane decide cuándo (HarvestSyncBridge lo arranca y le avisa de lo nuevo).
 */
import { useHarvestStore } from '@/stores/useHarvestStore';
import { edgeFunctionsRepository } from '@/repositories/edge-functions.repository';
import { offlineService } from './offline.service';
import { isRefusedForOrchard, isWaitingForToken, OTHER_ORCHARD, sessionUserId } from './sync-queue/queueOwner';
import { isHeldForOwner, isScanHeld, scannerOf } from './sync-queue/ownerRules';
import { createSendLane } from './sync-queue/sendLane';
import { logger } from '@/utils/logger';

export const BUCKET_BATCH_SIZE = 50;

/** Más lento que esto (ida y vuelta) no sirve para medir el reloj */
const MAX_RTT_FOR_SKEW_MS = 10_000;

/**
 * Desfase del reloj del móvil = hora del servidor − hora del móvil a mitad de
 * la petición. Se guarda en el store (persistido) y addBucket lo usa para
 * corregir la hora de los escaneos siguientes.
 */
export function updateClockSkew(serverTime: string | undefined, sentAt: number, receivedAt: number): void {
    if (!serverTime) return;
    const server = Date.parse(serverTime);
    if (Number.isNaN(server) || receivedAt - sentAt > MAX_RTT_FOR_SKEW_MS || receivedAt < sentAt) return;
    const skew = Math.round(server - (sentAt + receivedAt) / 2);
    if (useHarvestStore.getState().clockSkew !== skew) {
        useHarvestStore.setState({ clockSkew: skew });
    }
}

export type ScanResult = {
    id: string | null;
    status: 'saved' | 'duplicate' | 'rejected' | 'retry';
    reason?: string;
    /** Guardado pero con la hora dudosa (el manager lo ve en rejected_scans) */
    flag?: string;
};

/** idle: nada que subir · offline: sin red · done: todo resuelto · retry: queda algo para luego */
export type UploadOutcome = 'idle' | 'offline' | 'done' | 'retry';

/**
 * Sube lo pendiente, del más antiguo al más nuevo, en lotes.
 * Lanza si la petición falla (sin red, 5xx, timeout): lo pendiente sigue pendiente.
 */
export async function uploadPendingBuckets(): Promise<UploadOutcome> {
    // Lo recién escaneado, primero en el móvil: si no cabe se retira con «no guardado» y se
    // escanea otra vez; enviarla además serían dos cubetas
    await offlineService.whenAllWritten();
    const { buckets, currentUser, markAsSynced, markAsFailed } = useHarvestStore.getState();
    const waiting = buckets.filter(b => !b.synced && !b.failed);

    if (waiting.length === 0) return 'idle';
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
    // Reabierta sin señal con el token caducado: es como no tener red hasta renovarlo
    if (await isWaitingForToken()) return 'offline';

    // Al entrar otra persona el store tarda un momento en cambiar: su rol y su huerto aún no se saben
    const sessionId = await sessionUserId();
    const me = sessionId && sessionId !== currentUser?.id ? { id: sessionId } : currentUser;
    const pending = waiting.filter(b => !isScanHeld(b, me));
    if (pending.length === 0) return 'idle';

    // Los más antiguos primero
    const ordered = [...pending].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    let anyRetry = false;

    for (let i = 0; i < ordered.length; i += BUCKET_BATCH_SIZE) {
        const chunk = ordered.slice(i, i + BUCKET_BATCH_SIZE);
        const scans = chunk.map(b => ({
            id: b.id,
            picker_id: b.picker_id,
            orchard_id: b.orchard_id,
            quality_grade: b.quality_grade,
            scanned_at: b.timestamp,
            ...(scannerOf(b) ? { scanned_by: scannerOf(b) } : {}),
            ...(b.row_number ? { row_number: b.row_number } : {}),
            ...(b.bin_id ? { bin_id: b.bin_id } : {}),
            ...(b.clock_skew_ms ? { clock_skew_ms: b.clock_skew_ms } : {}),
        }));

        // Si se corta a mitad y se repite, los ids evitan duplicados.
        // client_now: el servidor compara con su hora y marca lo dudoso.
        const sentAt = Date.now();
        const { data } = await edgeFunctionsRepository.invoke<{ results: ScanResult[]; server_time?: string }>(
            'record-bucket',
            { scans, client_now: sentAt },
            { maxRetries: 1, timeoutMs: 30_000 }
        );
        updateClockSkew(data?.server_time, sentAt, Date.now());
        const results = data?.results ?? [];
        const byId = new Map(results.filter(r => r.id).map(r => [r.id as string, r]));

        for (const b of chunk) {
            const r = byId.get(b.id);
            if (!r || r.status === 'retry') {
                anyRetry = true;
            } else if (r.status === 'saved' || r.status === 'duplicate') {
                markAsSynced(b.id);
            } else {
                logger.warn(`[Upload] Bucket ${b.id} rejected: ${r.reason}`);
                const reason = r.reason || 'Rejected';
                if (!(await isRefusedForOrchard(b.orchard_id, reason))) markAsFailed(b.id, reason);
                // A quien envía lo cambiaron de huerto; quien la escaneó sí puede: le espera
                else if (isHeldForOwner({ owner_id: scannerOf(b) }, me?.id)) anyRetry = true;
                else markAsFailed(b.id, OTHER_ORCHARD);
            }
        }
    }

    offlineService.cleanupSynced().catch(e => logger.error('[Upload] Cleanup failed:', e));
    return anyRetry ? 'retry' : 'done';
}

/** El carril de las cubetas. Parado mientras no hay nadie dentro */
export const bucketLane = createSendLane(async () => {
    const outcome = await uploadPendingBuckets();
    // Con red, «offline» es que falta renovar el token
    const failed = outcome === 'retry' || (outcome === 'offline' && navigator.onLine);
    return { sent: outcome === 'done' ? 1 : 0, remaining: failed ? 1 : 0, failed };
}, 5_000);
bucketLane.stop();
