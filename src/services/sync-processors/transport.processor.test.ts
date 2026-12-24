/**
 * transport.processor.test.ts — Unit tests
 *
 * Uses vi.spyOn on actual services for processTransport.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { transportRequestRepo } from '@/repositories/index';

import { processTransport } from './transport.processor';

describe('processTransport', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    describe('create action', () => {
        it('creates transport request via repository', async () => {
            const createSpy = vi.spyOn(transportRequestRepo, 'create')
                .mockResolvedValue({ data: null, error: null } as never);

            await processTransport({
                action: 'create',
                orchard_id: 'o-1',
                requested_by: 'user-1',
                requester_name: 'John',
                zone: 'Zone A',
                bins_count: 5,
                priority: 'high',
                notes: 'Urgent pickup',
            });

            expect(createSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    orchard_id: 'o-1',
                    zone: 'Zone A',
                    bins_count: 5,
                    priority: 'high',
                })
            );
        });

        it('defaults requester_name to "Unknown"', async () => {
            const createSpy = vi.spyOn(transportRequestRepo, 'create')
                .mockResolvedValue({ data: null, error: null } as never);

            await processTransport({
                action: 'create',
                orchard_id: 'o-1',
                requested_by: 'user-1',
                zone: 'Zone B',
            });

            expect(createSpy).toHaveBeenCalledWith(
                expect.objectContaining({ requester_name: 'Unknown' })
            );
        });

        it('keeps what was asked, and with nothing said asks for one bin at normal priority', async () => {
            const createSpy = vi.spyOn(transportRequestRepo, 'create')
                .mockResolvedValue({ data: null, error: null } as never);

            await processTransport({ action: 'create', orchard_id: 'o-1', requested_by: 'u-1', zone: 'B', notes: 'By the gate' });
            await processTransport({ action: 'create', orchard_id: 'o-1', requested_by: 'u-1', zone: 'B' });

            expect(createSpy.mock.calls[0][0]).toMatchObject({ notes: 'By the gate', bins_count: 1, priority: 'normal' });
            expect(createSpy.mock.calls[1][0]).toMatchObject({ notes: null });
        });
    });

    it('a change without its request is refused, not lost in silence', async () => {
        const updateSpy = vi.spyOn(transportRequestRepo, 'update').mockResolvedValue({ data: null, error: null } as never);
        for (const action of ['assign', 'complete', 'cancel'] as const) {
            await expect(processTransport({ action })).rejects.toMatchObject({ name: 'SyncRejectedError' });
        }
        expect(updateSpy).not.toHaveBeenCalled();
    });

    describe('two changes of the same request queued from the same phone', () => {
        const lock = async (updated_at: string) => vi.spyOn(await import('../optimistic-lock.service'), 'withOptimisticLock')
            .mockResolvedValue({ success: true, data: { updated_at } } as never);

        it('the second one goes against the version the first one left', async () => {
            const spy = await lock('2026-03-04T10:05:00Z');
            await processTransport({ action: 'assign', requestId: 'chain-1', vehicleId: 'v-1', assignedBy: 'm' }, '2026-03-04T10:00:00Z');
            await processTransport({ action: 'complete', requestId: 'chain-1' }, '2026-03-04T10:00:00Z');
            expect(spy.mock.calls.map(c => c[0].expectedUpdatedAt)).toEqual(['2026-03-04T10:00:00Z', '2026-03-04T10:05:00Z']);
        });

        it('a version read later is used as it is', async () => {
            const spy = await lock('2026-03-04T10:05:00Z');
            await processTransport({ action: 'assign', requestId: 'chain-2', vehicleId: 'v-1', assignedBy: 'm' }, '2026-03-04T10:00:00Z');
            await processTransport({ action: 'complete', requestId: 'chain-2' }, '2026-03-04T10:09:00Z');
            expect(spy.mock.calls[1][0].expectedUpdatedAt).toBe('2026-03-04T10:09:00Z');
        });
    });

    describe('already as asked (second click, or the first answer was lost)', () => {
        const serverHas = async (row: Record<string, unknown>) => {
            const { optimisticLockRepository } = await import('@/repositories/optimistic-lock.repository');
            vi.spyOn(optimisticLockRepository, 'conditionalUpdate').mockResolvedValue({ data: null, error: { code: 'PGRST116' } } as never);
            vi.spyOn(optimisticLockRepository, 'getById').mockResolvedValue({ id: 'r', updated_at: '2026-03-04T10:00:01Z', ...row } as never);
            return vi.spyOn((await import('../conflict.service')).conflictService, 'detect');
        };

        it('completing or assigning again is done, and no conflict is recorded', async () => {
            let detect = await serverHas({ status: 'completed' });
            await processTransport({ action: 'complete', requestId: 'again-1' }, '2026-03-04T10:00:00Z');
            expect(detect).not.toHaveBeenCalled();
            detect = await serverHas({ status: 'assigned', assigned_vehicle: 'v-1' });
            await processTransport({ action: 'assign', requestId: 'again-2', vehicleId: 'v-1', assignedBy: 'm' }, '2026-03-04T10:00:00Z');
            expect(detect).not.toHaveBeenCalled();
        });

        it('another vehicle, or cancelled meanwhile, is still a conflict', async () => {
            const detect = await serverHas({ status: 'assigned', assigned_vehicle: 'v-2' });
            await expect(processTransport({ action: 'assign', requestId: 'again-3', vehicleId: 'v-1', assignedBy: 'm' }, '2026-03-04T10:00:00Z')).rejects.toThrow(/conflict/);
            expect(detect).toHaveBeenCalledTimes(1);
        });
    });

    describe('assign action', () => {
        it('uses optimistic lock when expectedUpdatedAt present', async () => {
            const lockSpy = vi.spyOn(
                await import('../optimistic-lock.service'),
                'withOptimisticLock'
            ).mockResolvedValue({ success: true } as never);

            await processTransport(
                {
                    action: 'assign',
                    requestId: 'req-1',
                    vehicleId: 'v-1',
                    assignedBy: 'mgr-1',
                },
                '2026-03-04T10:00:00Z'
            );

            expect(lockSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    table: 'transport_requests',
                    recordId: 'req-1',
                    updates: expect.objectContaining({
                        assigned_vehicle: 'v-1',
                        status: 'assigned',
                    }),
                })
            );
        });

        it('uses repository when no expectedUpdatedAt', async () => {
            const updateSpy = vi.spyOn(transportRequestRepo, 'update')
                .mockResolvedValue({ data: null, error: null } as never);

            await processTransport({
                action: 'assign',
                requestId: 'req-2',
                vehicleId: 'v-2',
                assignedBy: 'mgr-2',
            });

            expect(updateSpy).toHaveBeenCalledWith('req-2', expect.objectContaining({
                assigned_vehicle: 'v-2',
                status: 'assigned',
            }));
        });

        it('throws on optimistic lock conflict', async () => {
            vi.spyOn(
                await import('../optimistic-lock.service'),
                'withOptimisticLock'
            ).mockResolvedValue({ success: false } as never);

            await expect(
                processTransport(
                    { action: 'assign', requestId: 'req-3', vehicleId: 'v-3', assignedBy: 'mgr-3' },
                    '2026-03-04T10:00:00Z'
                )
            ).rejects.toThrow('Optimistic lock conflict');
        });
    });

    describe('complete action', () => {
        it('uses optimistic lock with completed_at timestamp', async () => {
            const lockSpy = vi.spyOn(
                await import('../optimistic-lock.service'),
                'withOptimisticLock'
            ).mockResolvedValue({ success: true } as never);

            await processTransport(
                { action: 'complete', requestId: 'req-4' },
                '2026-03-04T11:00:00Z'
            );

            expect(lockSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    table: 'transport_requests',
                    recordId: 'req-4',
                    updates: expect.objectContaining({
                        status: 'completed',
                    }),
                })
            );
        });

        it('uses repository when no expectedUpdatedAt', async () => {
            const updateSpy = vi.spyOn(transportRequestRepo, 'update')
                .mockResolvedValue({ data: null, error: null } as never);

            await processTransport({ action: 'complete', requestId: 'req-5' });

            expect(updateSpy).toHaveBeenCalledWith('req-5', expect.objectContaining({
                status: 'completed',
            }));
        });
    });

    describe('cancel action', () => {
        it('marks the request cancelled (not completed) and sets no end time', async () => {
            const updateSpy = vi.spyOn(transportRequestRepo, 'update')
                .mockResolvedValue({ data: null, error: null } as never);

            await processTransport({ action: 'cancel', requestId: 'req-6' });

            expect(updateSpy).toHaveBeenCalledWith('req-6', { status: 'cancelled' });
        });
    });

    describe('failed writes', () => {
        it('throws when the create fails so the queue retries it', async () => {
            vi.spyOn(transportRequestRepo, 'create')
                .mockResolvedValue({ data: null, error: 'invalid input syntax for type uuid' } as never);

            await expect(processTransport({
                action: 'create', orchard_id: 'o1', requested_by: 'u1', zone: 'Row 3',
            })).rejects.toThrow(/not saved/);
        });

        it('throws when an update fails', async () => {
            vi.spyOn(transportRequestRepo, 'update')
                .mockResolvedValue({ data: null, error: 'permission denied' } as never);

            await expect(processTransport({ action: 'assign', requestId: 'r1', vehicleId: 'v1', assignedBy: 'u1' }))
                .rejects.toThrow(/not updated/);
        });
    });
});
