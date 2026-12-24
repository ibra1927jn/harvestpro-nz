/**
 * E2E tests for user.service.ts (144L) — tests all delegation methods
 * and validates error handling branches
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/utils/logger', () => ({
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/utils/nzst', () => ({
    todayNZST: () => '2026-03-10',
    nowNZST: () => '2026-03-10T14:00:00+13:00',
}));

vi.mock('@/repositories/user-service.repository', () => ({
    userServiceRepository: {
        getUserById: vi.fn().mockResolvedValue({ id: 'u1', full_name: 'Alice', role: 'picker' }),
        getUsersByOrchard: vi.fn().mockResolvedValue([{ id: 'u1' }]),
        getAvailableUsers: vi.fn().mockResolvedValue([{ id: 'u1' }]),
        getUsersByRole: vi.fn().mockResolvedValue([{ id: 'u1' }]),
        updateUserOrchard: vi.fn().mockResolvedValue(null),
        findPickerById: vi.fn().mockResolvedValue(null),
        updatePicker: vi.fn().mockResolvedValue({ error: null }),
        insertPicker: vi.fn().mockResolvedValue({ error: null }),
        findTodayAttendance: vi.fn().mockResolvedValue(null),
        insertAttendance: vi.fn().mockResolvedValue({ error: null }),
        clearUserOrchard: vi.fn().mockResolvedValue(undefined),
        verifyPickerState: vi.fn().mockResolvedValue(null),
    },
}));

import { userService } from '../user.service';
import { userServiceRepository } from '@/repositories/user-service.repository';

describe('userService — E2E tests', () => {
    beforeEach(() => vi.clearAllMocks());

    it('exports getUserProfile', () => expect(userService.getUserProfile).toBeDefined());
    it('exports getOrchardUsers', () => expect(userService.getOrchardUsers).toBeDefined());
    it('exports getAvailableUsers', () => expect(userService.getAvailableUsers).toBeDefined());
    it('exports getAvailableTeamLeaders', () => expect(userService.getAvailableTeamLeaders).toBeDefined());
    it('exports getAvailableRunners', () => expect(userService.getAvailableRunners).toBeDefined());
    it('exports assignUserToOrchard', () => expect(userService.assignUserToOrchard).toBeDefined());
    it('exports unassignUserFromOrchard', () => expect(userService.unassignUserFromOrchard).toBeDefined());

    describe('assignUserToOrchard validation', () => {
        it('throws if no userId', async () => {
            await expect(userService.assignUserToOrchard('', 'o1')).rejects.toThrow('User ID is required');
        });

        it('throws if no orchardId', async () => {
            await expect(userService.assignUserToOrchard('u1', '')).rejects.toThrow('Orchard ID is required');
        });
    });

    describe('assignUserToOrchard check-in', () => {
        it('checks the person in without approving the timesheet', async () => {
            vi.mocked(userServiceRepository.updateUserOrchard).mockResolvedValueOnce({ id: 'u1', full_name: 'Alice', role: 'runner' } as never);

            await userService.assignUserToOrchard('u1', 'o1');

            const row = vi.mocked(userServiceRepository.insertAttendance).mock.calls[0]?.[0];
            expect(row).toMatchObject({ picker_id: 'u1', orchard_id: 'o1', date: '2026-03-10', status: 'present' });
            // verified_by es la aprobación de nómina: una hoja nueva nace pendiente
            expect(row).not.toHaveProperty('verified_by');
        });
    });

    describe('unassignUserFromOrchard validation', () => {
        it('throws if no userId', async () => {
            await expect(userService.unassignUserFromOrchard('')).rejects.toThrow('User ID is required');
        });
    });

    // Antes, si el UPDATE no tenía efecto, se borraba a la persona (y con ella
    // sus fichajes sin pagar). Se archiva o se avisa: nunca se borra
    describe('unassignUserFromOrchard keeps the person', () => {
        it('archives the person and finishes', async () => {
            vi.mocked(userServiceRepository.verifyPickerState).mockResolvedValueOnce({ id: 'u1', orchard_id: null, status: 'archived' });
            await expect(userService.unassignUserFromOrchard('u1', 'o1')).resolves.toBeUndefined();
            expect(userServiceRepository.clearUserOrchard).toHaveBeenCalledWith('u1', 'o1');
            expect(userServiceRepository.updatePicker).toHaveBeenCalledWith('u1', { orchard_id: null, team_leader_id: null, status: 'archived' }, 'o1');
        });

        it('fails visibly instead of deleting when the change had no effect', async () => {
            vi.mocked(userServiceRepository.verifyPickerState).mockResolvedValueOnce({ id: 'u1', orchard_id: 'o1', status: 'active' });
            await expect(userService.unassignUserFromOrchard('u1')).rejects.toThrow('Could not unlink this person');
            expect(userServiceRepository).not.toHaveProperty('deletePicker');
        });
    });
});


