/**
 * Una pasada por la cola (se llama ya con el cerrojo cogido): envía cada elemento,
 * cuenta reintentos, manda a la dead letter queue lo que no tiene arreglo y borra
 * lo terminado.
 */
import { conflictService } from '../conflict.service';
import { toNZST, nowNZST } from '@/utils/nzst';
import { logger } from '@/utils/logger';
import { analytics } from '@/config/analytics';
import { db } from '../db';
import type { QueuedSyncItem } from '../db';
import { dispatchSyncItem } from './dispatchItem';
import { maxRetriesFor } from './categorizeError';
import type { SyncErrorCategory } from './categorizeError';
import { isSyncRejected } from './rejectedError';
import { orderGroupOf } from './orderGroup';
import { isHeldForOwner, isMissing2FA, isRefusedForOrchard, isWaitingFor2FA, isWaitingForToken, OTHER_ORCHARD, sessionUserId } from './queueOwner';

/** Lo que la pasada usa del servicio (por `this`, para que se pueda espiar/sustituir) */
export interface QueuePassDeps {
  getQueue(): Promise<QueuedSyncItem[]>;
  categorizeError(error: unknown): SyncErrorCategory;
  moveToDeadLetter(item: QueuedSyncItem, failureReason: string, errorCode: string, retryCount: number): Promise<boolean>;
  setLastSyncTime(): Promise<void>;
}

/** Fallos de red seguidos que cortan la pasada (señal mala de verdad) */
const MAX_CONSECUTIVE_NETWORK_ERRORS = 3;

type FailureOutcome = 'stop' | 'removed' | 'kept';

interface PassState {
  consecutiveNetworkErrors: number;
  /** Grupos con un elemento sin enviar en esta pasada: los de detrás esperan */
  blockedGroups: Set<string>;
}

/** Huerto en el que se hizo el cambio (no todos los tipos lo llevan, ni con el mismo nombre) */
const orchardOf = (item: QueuedSyncItem): unknown => item.payload?.orchard_id ?? item.payload?.orchardId;

/** Tipo que esta versión no sabe procesar: a la dead letter queue con el motivo */
async function deadLetterUnknownType(deps: QueuePassDeps, item: QueuedSyncItem): Promise<boolean> {
  // Cola de otra versión de la app, dato corrupto: antes se borraba sin dejar
  // rastro. Reintentarlo no lo arregla.
  const unknownType = String((item as { type: unknown }).type);
  logger.warn(`[SyncService] Unknown item type: ${unknownType} → dead letter`);
  return deps.moveToDeadLetter(item, `unknown_type: ${unknownType}`, 'UNKNOWN_TYPE', 0);
}

/** Agotó los reintentos: conflicto pendiente + dead letter queue. true si salió de la cola */
async function giveUp(
  deps: QueuePassDeps,
  item: QueuedSyncItem,
  error: unknown,
  category: SyncErrorCategory,
  retryCount: number
): Promise<boolean> {
  logger.error(`[SyncService] Giving up on item ${item.id} after ${retryCount} retries (${category}).`);
  await conflictService.detect(
    item.type.toLowerCase(),
    item.id,
    toNZST(new Date(item.timestamp)),
    nowNZST(),
    item.payload,
    { error: 'max_retries_exceeded', category, retryCount }
  );
  const message = String((error as { message?: unknown } | null)?.message ?? error);
  const moved = await deps.moveToDeadLetter(
    item,
    (await isRefusedForOrchard(orchardOf(item), message)) ? OTHER_ORCHARD : `${category}: max retries exceeded`,
    message,
    retryCount
  );
  // 🔧 V28: solo sale de sync_queue si entró en la DLQ (moveToDeadLetter hace las dos cosas)
  if (moved) analytics.trackDLQError(category, retryCount > 30 ? 'critical' : 'high');
  return moved;
}

async function handleFailure(
  deps: QueuePassDeps,
  item: QueuedSyncItem,
  error: unknown,
  state: PassState
): Promise<FailureOutcome> {
  // Falta el código 2FA: no es culpa del elemento, espera sin gastar reintentos
  if (isMissing2FA(error)) return 'stop';

  // Rechazo definitivo del servidor: a la cola de fallidos con su motivo, ya
  if (isSyncRejected(error)) {
    logger.warn(`[SyncService] Item ${item.id} rejected by the server: ${error.message}`);
    state.consecutiveNetworkErrors = 0;
    const reason = (await isRefusedForOrchard(orchardOf(item), error.message)) ? OTHER_ORCHARD : error.message;
    const moved = await deps.moveToDeadLetter(item, reason, 'REJECTED', item.retryCount + 1);
    return moved ? 'removed' : 'kept';
  }

  const category = deps.categorizeError(error);
  logger.error(`[SyncService] Failed to sync item ${item.id} (${category})`, error);

  // 🔧 U2: sin red se corta la pasada (no tiene sentido seguir). Con red
  // ("online" pero la petición falló) cuenta como un reintento y se sigue
  // con los de detrás; tres fallos de red seguidos cortan la pasada. Antes se
  // cortaba siempre y sin límite: un elemento que fallaba con un mensaje con
  // "fetch" bloqueaba toda la cola para siempre.
  if (category === 'network') {
    state.consecutiveNetworkErrors++;
    if (!navigator.onLine || state.consecutiveNetworkErrors >= MAX_CONSECUTIVE_NETWORK_ERRORS) {
      logger.warn('[SyncService] Network down — aborting queue processing');
      await db.sync_queue.update(item.id, { retryCount: item.retryCount + 1 });
      return 'stop';
    }
  } else {
    state.consecutiveNetworkErrors = 0;
  }

  const newRetryCount = item.retryCount + 1;
  if (newRetryCount < maxRetriesFor(category)) {
    await db.sync_queue.update(item.id, { retryCount: newRetryCount });
    return 'kept';
  }
  return (await giveUp(deps, item, error, category, newRetryCount)) ? 'removed' : 'kept';
}

/** `takes`: qué elementos le tocan a este carril (sin él, todos). Devuelve si alguno no pasó */
export async function runQueuePass(deps: QueuePassDeps, takes: (item: QueuedSyncItem) => boolean = () => true): Promise<boolean> {
  const syncStartTime = Date.now(); // M-3: hora real de inicio para analytics
  // Zod (~45 KB gzip) no va en el arranque: se carga con la primera pasada (5 s después),
  // aunque no haya nada que enviar. Si se instala una versión nueva con la app abierta, el
  // fichero de esta desaparece y la cola no enviaba nada hasta reabrir
  const loading = import('../sync.schemas');
  loading.catch(() => undefined);
  const pending = (await deps.getQueue()).filter(takes);
  if (pending.length === 0 || (await isWaitingForToken())) return false;
  // Sin sesión no se envía nada (el servidor lo rechazaría como anónimo) y lo que dejó
  // otra persona en este móvil espera a que vuelva a entrar
  const userId = await sessionUserId();
  if (userId === null) return false;
  const queue = pending.filter(i => !isHeldForOwner(i, userId));
  if (queue.length === 0 || (await isWaitingFor2FA())) return false;
  const schemas = await loading;

  const processedIds: string[] = [];
  let refused = 0; // ya salieron de la cola al pasar a fallidos (putDeadLetter)
  let failed = false;
  const state: PassState = { consecutiveNetworkErrors: 0, blockedGroups: new Set() };

  for (const item of queue) {
    const group = orderGroupOf(item);
    if (group && state.blockedGroups.has(group)) continue;
    try {
      if (await dispatchSyncItem(item, schemas)) {
        processedIds.push(item.id);
        state.consecutiveNetworkErrors = 0;
      } else if (await deadLetterUnknownType(deps, item)) {
        refused++;
      }
    } catch (e) {
      const outcome = await handleFailure(deps, item, e, state);
      failed ||= outcome !== 'removed';
      if (outcome === 'stop') break;
      if (outcome === 'removed') refused++;
      else if (group) state.blockedGroups.add(group);
    }
  }

  if (processedIds.length + refused === 0) return failed;
  await db.sync_queue.bulkDelete(processedIds);
  await deps.setLastSyncTime();
  // 📊 PostHog: lote sincronizado y duración real
  analytics.trackSync(processedIds.length + refused, Date.now() - syncStartTime, true);
  return failed;
}
