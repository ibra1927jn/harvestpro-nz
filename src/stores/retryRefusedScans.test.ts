/**
 * Cubetas rechazadas porque el día estaba cerrado: un admin lo reabre y tienen que poder
 * enviarse otra vez. Antes se quedaban en el móvil para siempre, sin contar para el pago.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/services/db';
import { offlineService } from '@/services/offline.service';
import { OTHER_ORCHARD } from '@/services/sync-queue/failureReasons';
import { useHarvestStore } from './useHarvestStore';

const scan = (id: string) => ({
    id, picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A' as const, timestamp: '2026-12-25T14:10:00+13:00', scanned_by: 'r1',
});
const inMemory = (id: string) => useHarvestStore.getState().buckets.find(b => b.id === id);

beforeEach(async () => {
    await db.bucket_queue.clear();
    useHarvestStore.setState({ buckets: [] });
});

describe('sending refused buckets again', () => {
    it('they are pending again, in memory and on the phone, also after reopening the app', async () => {
        for (const id of ['now', 'before']) await offlineService.queueBucket(scan(id));
        await offlineService.markAsFailed('now', 'INSERT_BLOCKED: Day 2026-12-25 is closed');
        await offlineService.markAsFailed('before', 'INSERT_BLOCKED: Day 2026-12-25 is closed');
        // «before» es de antes de reabrir la app: solo está en la base del móvil
        useHarvestStore.setState({ buckets: [{ ...scan('now'), synced: false, failed: true, failure_reason: 'INSERT_BLOCKED' }] } as never);

        await useHarvestStore.getState().retryRefused();

        expect(await offlineService.getPendingCount()).toBe(2);
        expect(await offlineService.getErrorItems()).toEqual([]);
        for (const id of ['now', 'before']) {
            expect(inMemory(id)).toMatchObject({ synced: false });
            expect(inMemory(id)?.failed).toBeFalsy();
        }
        expect(useHarvestStore.getState().buckets).toHaveLength(2);
    });

    it('those of the orchard the person had before stay: this account can never send them', async () => {
        await offlineService.queueBucket(scan('far'));
        await offlineService.markAsFailed('far', OTHER_ORCHARD);
        await useHarvestStore.getState().retryRefused();
        expect((await offlineService.getErrorItems()).map(b => b.id)).toEqual(['far']);
        expect(inMemory('far')).toBeUndefined();
    });
});
