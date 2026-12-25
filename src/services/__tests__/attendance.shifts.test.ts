/**
 * Añadir un turno que falta y quitar uno que no existió: lo que la app manda a
 * manage-attendance (undo-3, undo-8). Las reglas están en el servidor
 * (src/test/edge/manage-attendance.shifts.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { queryClient, queryKeys } from '@/config/queryClient';
import { edgeFunctionsRepository } from '@/repositories/edge-functions.repository';
import { attendanceService } from '../attendance.service';

const invoke = vi.spyOn(edgeFunctionsRepository, 'invoke');
const answer = (data: unknown) => invoke.mockResolvedValue({ data, error: null });
const SHIFT = {
    clientId: '11111111-1111-4111-8111-111111111111', pickerId: 'p1', orchardId: 'o1',
    check_in: '2026-12-08T18:00:00.000Z', check_out: '2026-12-09T02:00:00.000Z',
};

beforeEach(() => { invoke.mockReset(); });

describe('addShift', () => {
    it('sends the person, the times and the reason with the id of the form', async () => {
        answer({ success: true, id: SHIFT.clientId, already_added: false, hours_worked: 7.5 });
        const saved = await attendanceService.addShift({ ...SHIFT, break_start: '2026-12-08T23:00:00.000Z', break_minutes: 30 }, 'Missed in the roll call');
        expect(invoke).toHaveBeenCalledWith('manage-attendance', {
            action: 'add_shift', client_id: SHIFT.clientId, picker_id: 'p1', orchard_id: 'o1',
            check_in: SHIFT.check_in, check_out: SHIFT.check_out,
            break_start: '2026-12-08T23:00:00.000Z', break_minutes: 30, reason: 'Missed in the roll call',
        });
        expect(saved).toMatchObject({ id: SHIFT.clientId, already_added: false, hours_worked: 7.5 });
    });

    it('without a break sends no break at all', async () => {
        answer({ success: true, id: SHIFT.clientId, already_added: false, hours_worked: 8 });
        await attendanceService.addShift(SHIFT, 'Missed in the roll call');
        expect(invoke.mock.calls[0][1]).not.toHaveProperty('break_start');
        expect(invoke.mock.calls[0][1]).not.toHaveProperty('break_minutes');
    });

    it('the refusal of the server reaches the screen', async () => {
        invoke.mockRejectedValue(new Error('SHIFT_OVERLAP: this person already has a shift at that time'));
        await expect(attendanceService.addShift(SHIFT, 'Missed in the roll call')).rejects.toThrow('SHIFT_OVERLAP');
    });
});

describe('removeShift', () => {
    it('sends the shift, the version seen and the reason', async () => {
        answer({ success: true, attendance_id: 'a1' });
        expect(await attendanceService.removeShift('a1', 'Wrong name tapped', { seenAt: '2026-12-09T03:00:00Z' })).toEqual({ removed: true, buckets: 0 });
        expect(invoke).toHaveBeenCalledWith('manage-attendance', {
            action: 'remove_shift', attendance_id: 'a1', reason: 'Wrong name tapped', current_updated_at: '2026-12-09T03:00:00Z',
        });
    });

    it('that person has buckets that day: nothing removed, and says how many', async () => {
        answer({ success: false, reason: 'HAS_BUCKETS', buckets: 12, attendance_id: 'a1' });
        expect(await attendanceService.removeShift('a1', 'Wrong name tapped')).toEqual({ removed: false, buckets: 12 });
        answer({ success: true, attendance_id: 'a1' });
        await attendanceService.removeShift('a1', 'Wrong name tapped', { withBuckets: true });
        expect(invoke.mock.calls[1][1]).toMatchObject({ with_buckets: true });
    });
});

// Cada pantalla que corrige turnos pasa por aquí: el manager, el team leader y el admin
describe('the figures of the week kept in the memory of this phone (payInputs.ts)', () => {
    const WEEK = [...queryKeys.attendance.payInputs('o1'), '2026-12-03', '2026-12-09'];
    const areOld = () => queryClient.getQueryState(WEEK)?.isInvalidated;
    beforeEach(() => { queryClient.clear(); queryClient.setQueryData(WEEK, {}); });

    it.each<[string, unknown, () => Promise<unknown>]>([
        ['a shift corrected', { success: true }, () => attendanceService.correctAttendance('a1', { check_out: SHIFT.check_out }, 'Left at two', 'm1')],
        ['several corrected at once', { success: true, total: 1, succeeded: 1, failed: 0, results: [{ index: 0, attendance_id: SHIFT.clientId, success: true }] },
            () => attendanceService.correctAttendanceBatch([{ attendance_id: SHIFT.clientId, check_out: SHIFT.check_out }], 'Left at two', 'm1')],
        ['a shift added', { success: true, id: SHIFT.clientId, already_added: false, hours_worked: 8 }, () => attendanceService.addShift(SHIFT, 'Missed')],
        ['a shift removed', { success: true, attendance_id: 'a1' }, () => attendanceService.removeShift('a1', 'Wrong name tapped')],
    ])('%s: they are read again', async (_what, data, change) => {
        answer(data);
        await change();
        expect(areOld()).toBe(true);
    });

    it('refused by the server: nothing changed, they stay', async () => {
        invoke.mockRejectedValue(new Error('PAY_WEEK_CLOSED'));
        await expect(attendanceService.addShift(SHIFT, 'Missed')).rejects.toThrow('PAY_WEEK_CLOSED');
        expect(areOld()).toBe(false);
    });
});
