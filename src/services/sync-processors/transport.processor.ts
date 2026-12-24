import { db } from '../db';
import { withOptimisticLock } from '../optimistic-lock.service';
import { nowNZST } from '@/utils/nzst';
import type { TransportPayload } from './types';
import { transportRequestRepo } from '@/repositories/index';
import { SyncRejectedError } from '../sync-queue/rejectedError';

/**
 * Process transport request sync items — create, assign, or complete.
 * Supports optimistic locking on assign/complete when updated_at is available.
 */
export async function processTransport(payload: TransportPayload, expectedUpdatedAt?: string): Promise<void> {
    if (payload.action === 'create') {
        const { error } = await transportRequestRepo.create({
            ...(payload.id ? { id: payload.id } : {}),
            orchard_id: payload.orchard_id!,
            requested_by: payload.requested_by!,
            requester_name: payload.requester_name || 'Unknown',
            zone: payload.zone!,
            bins_count: payload.bins_count || 1,
            priority: (payload.priority || 'normal') as 'normal' | 'high' | 'urgent',
            notes: payload.notes || null,
        });
        // Ya creada en un intento anterior cuya respuesta no llegó
        if (error && payload.id && /duplicate key|23505/i.test(error)) return;
        // Sin esto el fallo se perdía y la cola lo daba por subido
        if (error) throw new Error(`Transport request not saved: ${error}`);
    } else if (payload.action === 'assign' && payload.requestId) {
        const updates = {
            assigned_vehicle: payload.vehicleId,
            assigned_by: payload.assignedBy,
            status: 'assigned' as const,
        };
        await updateRequest(payload.requestId, updates, expectedUpdatedAt);
    } else if ((payload.action === 'complete' || payload.action === 'cancel') && payload.requestId) {
        // Cancelar no es completar: queda como cancelado y sin hora de fin
        const updates = payload.action === 'cancel'
            ? { status: 'cancelled' as const }
            : { status: 'completed' as const, completed_at: nowNZST() };
        await updateRequest(payload.requestId, updates, expectedUpdatedAt);
    } else {
        // Sin decir qué solicitud no se puede aplicar: a fallidos, no darlo por subido
        throw new SyncRejectedError('Transport item without request');
    }
}

/** Ya está como se pedía: el envío anterior llegó y se perdió la respuesta */
function isAlreadyDone(row: Record<string, unknown>, updates: Record<string, unknown>): boolean {
    return row.status === updates.status
        && (updates.assigned_vehicle === undefined || row.assigned_vehicle === updates.assigned_vehicle);
}

/** Actualiza una solicitud: con bloqueo optimista si se conoce su updated_at */
async function updateRequest(
    requestId: string,
    updates: Record<string, unknown>,
    expectedUpdatedAt?: string,
): Promise<void> {
    if (expectedUpdatedAt) {
        // El cambio anterior de este móvil ya cambió la versión: no es un choque con otra persona
        const ownKey = `transport:${requestId}`;
        const [seen, left] = String((await db.sync_meta.get(ownKey))?.value ?? '').split('|');
        const result = await withOptimisticLock({
            table: 'transport_requests',
            recordId: requestId,
            expectedUpdatedAt: seen === expectedUpdatedAt ? left : expectedUpdatedAt,
            updates,
            isDone: row => isAlreadyDone(row, updates),
        });
        if (!result.success) throw new Error(`Optimistic lock conflict on transport ${requestId}`);
        const row = result.data;
        if (row?.updated_at) await db.sync_meta.put({ id: ownKey, value: `${expectedUpdatedAt}|${String(row.updated_at)}` });
    } else {
        const { error } = await transportRequestRepo.update(requestId, updates);
        if (error) throw new Error(`Transport ${requestId} not updated: ${error}`);
    }
}
