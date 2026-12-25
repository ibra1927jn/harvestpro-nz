/**
 * rollCall.service — Pase de lista del team leader con y sin cobertura
 * (auditoría 2026-10-23, D).
 *
 * Entrada, salida, inicio y fin de descanso:
 *   · con red se envían ya a manage-attendance;
 *   · sin red (o si la llamada falla por red o no contesta a tiempo) se guardan en la cola del móvil
 *     (ATTENDANCE, formato con `action`) con un id de tramo hecho en el móvil y
 *     la hora del móvil, y se envían solos y en orden al volver la cobertura;
 *   · si ya hay algo de esa persona esperando en la cola, lo nuevo va detrás
 *     (nunca adelanta a lo pendiente).
 * Con red la hora la pone el servidor (no se manda `at`). Sin red se guarda la
 * hora del móvil corregida con el desfase medido contra el servidor (clockSkew,
 * el mismo que usan las cubetas) cuando pasa de 2 minutos, y la corrección
 * aplicada (clock_skew_ms); al enviarla, el servidor la vuelve a corregir con
 * el desfase de ese momento (client_now), nunca la deja en el futuro y apunta
 * el desfase en el fichaje.
 */
import { attendanceService } from './attendance.service';
import { attendanceRepository } from '@/repositories/attendance.repository';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { logger } from '@/utils/logger';
import { todayNZST } from '@/utils/nzst';
import { appliedSkew, correctedNow } from '@/utils/phoneClock';
import { orderGroupOf, personGroup } from './sync-queue/orderGroup';
import { personFromPayload } from './rosterCache';
import { attendanceOnPhone } from './phoneRoster';
import type { AttendancePayload, PickerPayload } from './sync-processors/types';
import type { AttendanceRecord, Picker } from '@/types';

export type RollCallAction = 'check_in' | 'check_out' | 'break_start' | 'break_end';

export interface QueuedRollCall {
    /** id del elemento en la cola */
    queueId: string;
    action: RollCallAction;
    picker_id: string;
    orchard_id: string;
    attendance_id: string;
    at: string;
}

export interface RollCallResult {
    state: 'saved' | 'queued';
    /** Tramo (el del servidor si se guardó, el del móvil si quedó en la cola) */
    attendanceId: string;
}

/**
 * Con el móvil en la mano no se espera más de esto: si el servidor no contesta,
 * el fichaje va a la cola (con el mismo id, así que no se duplica si llegó).
 */
const LIVE_REQUEST = { timeoutMs: 10_000, maxRetries: 0 };

/** Fallos pasajeros: sin red, sin respuesta a tiempo o servidor caído (502/503/504/429) */
const TRANSIENT_GATEWAY_ERRORS = new Set(['GatewayError:network', 'GatewayError:timeout', 'GatewayError:server', 'TypeError']);

/** ¿No se guardó por un fallo pasajero? (entonces va a la cola) */
export function isOfflineFailure(error: unknown, online: boolean): boolean {
    if (!online) return true;
    const err = error as { name?: unknown; message?: unknown } | null;
    const name = typeof err?.name === 'string' ? err.name : '';
    if (TRANSIENT_GATEWAY_ERRORS.has(name)) return true;
    const msg = typeof err?.message === 'string' ? err.message : '';
    return /failed to fetch|network|load failed|fetch failed|timed out/i.test(msg);
}

const isOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

async function queuedItems(): Promise<QueuedRollCall[]> {
    const { syncService } = await import('./sync.service');
    const queue = await syncService.getQueue();
    const out: QueuedRollCall[] = [];
    for (const item of queue) {
        if (item.type !== 'ATTENDANCE') continue;
        const p = item.payload as AttendancePayload;
        if (!p.action || !p.attendance_id || !p.at) continue;
        out.push({ queueId: item.id, action: p.action, picker_id: p.picker_id, orchard_id: p.orchard_id, attendance_id: p.attendance_id, at: p.at });
    }
    return out;
}

/** ¿Queda algo de esta persona por enviar (su alta o un fichaje)? Lo nuevo va detrás */
async function hasUnsent(pickerId: string): Promise<boolean> {
    const { syncService } = await import('./sync.service');
    const queue = await syncService.getQueue();
    return queue.some(item => orderGroupOf(item) === personGroup(pickerId));
}

async function enqueue(payload: AttendancePayload): Promise<void> {
    const { syncService } = await import('./sync.service');
    await syncService.addToQueue('ATTENDANCE', payload);
}

/** Con red: sin hora del móvil, la pone el servidor */
async function sendLive(action: RollCallAction, payload: Required<Pick<AttendancePayload, 'picker_id' | 'orchard_id' | 'attendance_id'>> & { verifiedBy?: string }): Promise<string> {
    const timing = { pickerId: payload.picker_id, request: LIVE_REQUEST };
    if (action === 'check_in') {
        const res = await attendanceService.checkInPicker(payload.picker_id, payload.orchard_id, payload.verifiedBy, {
            clientId: payload.attendance_id, request: LIVE_REQUEST,
        });
        return res.id;
    }
    if (action === 'check_out') return (await attendanceService.checkOutPicker(payload.attendance_id, timing)).id;
    return (await attendanceService.recordBreak(action, payload.attendance_id, timing)).id;
}

export const rollCallService = {
    /**
     * Registra una acción del pase de lista. `attendanceId`: el tramo (no hace
     * falta en check_in: se genera aquí).
     */
    async record(action: RollCallAction, params: {
        pickerId: string;
        orchardId: string;
        attendanceId?: string;
        recordedBy?: string;
    }): Promise<RollCallResult> {
        const attendanceId = action === 'check_in' ? crypto.randomUUID() : params.attendanceId;
        if (!attendanceId) throw new Error('No shift to update');
        // Hora del móvil (solo cuenta si va a la cola) y la corrección aplicada
        const skew = useHarvestStore.getState().clockSkew || 0;
        const nowMs = Date.now();
        const payload = {
            action,
            picker_id: params.pickerId,
            orchard_id: params.orchardId,
            attendance_id: attendanceId,
            at: correctedNow(skew, nowMs),
            clock_skew_ms: appliedSkew(skew),
            verifiedBy: params.recordedBy,
        };

        const online = isOnline();
        const waiting = online && (await hasUnsent(params.pickerId));
        if (online && !waiting) {
            try {
                return { state: 'saved', attendanceId: await sendLive(action, payload) };
            } catch (e) {
                if (!isOfflineFailure(e, isOnline())) throw e;
                logger.warn(`[RollCall] ${action} not sent (no signal): queued`);
            }
        }
        await enqueue(payload);
        return { state: 'queued', attendanceId };
    },

    /** Lo que sigue en la cola de este móvil (para pintarlo como «pendiente de enviar») */
    listQueued: queuedItems,

    /**
     * ¿Sigue fichada en este huerto? Lo dice el servidor; sin señal o sin respuesta, lo que
     * hay en el móvil. Una salida que espera en la cola ya cuenta.
     */
    async isCheckedIn(pickerId: string, orchardId: string): Promise<boolean> {
        let shifts = attendanceOnPhone(useHarvestStore.getState().crew.filter(p => p.id === pickerId));
        if (isOnline()) {
            try {
                const open = await attendanceRepository.getOpenShiftToday(pickerId, orchardId, todayNZST());
                shifts = open ? [{ ...open, status: 'present' }] : [];
            } catch (e) {
                logger.warn('[RollCall] Could not read the open shift, using what is on the phone:', e);
            }
        }
        const queued = (await queuedItems()).filter(q => q.picker_id === pickerId);
        return applyQueuedRollCall(shifts, queued).some(s => s.orchard_id === orchardId && !s.check_out);
    },

    /** Dadas de alta sin red (para este equipo, si se dice) y aún sin enviar: su fichaje va detrás */
    async listQueuedPeople(teamLeaderId?: string): Promise<Picker[]> {
        const { syncService } = await import('./sync.service');
        return (await syncService.getQueue())
            .filter(i => i.type === 'PICKER' && (!teamLeaderId || i.payload.team_leader_id === teamLeaderId))
            .map(i => personFromPayload(i.payload as PickerPayload));
    },
};

/** Un fichaje tal y como se ve en el pase de lista (con lo que sigue en la cola) */
export type RollCallRecord = AttendanceRecord & { pending?: boolean };

/**
 * Lo que el servidor acaba de guardar, sobre la lista leída antes: hasta releerla (con mala
 * señal, medio minuto) volvía a salir «Entrada» y un segundo toque la pedía otra vez.
 */
export function applySavedRollCall(records: ReadonlyArray<AttendanceRecord>, saved: Omit<QueuedRollCall, 'queueId'>): RollCallRecord[] {
    return applyQueuedRollCall(records, [{ ...saved, queueId: '' }]).map(r => ({ ...r, pending: false }));
}

/**
 * Aplica lo que sigue en la cola sobre los fichajes del servidor, en orden: la
 * pantalla cambia al momento aunque no haya red, marcado «pendiente de enviar».
 */
export function applyQueuedRollCall(records: ReadonlyArray<AttendanceRecord>, queued: ReadonlyArray<QueuedRollCall>): RollCallRecord[] {
    const out: RollCallRecord[] = records.map(r => ({ ...r }));
    for (const q of queued) {
        if (q.action === 'check_in') {
            if (!out.some(r => r.id === q.attendance_id)) {
                out.push({ id: q.attendance_id, picker_id: q.picker_id, orchard_id: q.orchard_id, status: 'present', check_in: q.at, pending: true });
            }
            continue;
        }
        const rec = out.find(r => r.id === q.attendance_id)
            ?? out.filter(r => r.picker_id === q.picker_id && !r.check_out).pop();
        if (!rec) continue;
        rec.pending = true;
        if (q.action === 'check_out') rec.check_out = rec.check_out ?? q.at;
        else if (q.action === 'break_start') {
            rec.break_start = rec.break_start ?? q.at;
            rec.break_end = rec.break_end ?? null;
        } else rec.break_end = rec.break_end ?? q.at;
    }
    return out;
}
