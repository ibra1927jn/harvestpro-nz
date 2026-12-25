/**
 * admin.service — HR/Admin wrapper sobre adminRepository (read) + edge
 * function manage-admin (write).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { adminRepository } from '@/repositories/admin.repository';
import { edgeFunctionsRepository } from '@/repositories/edge-functions.repository';
import { logger } from '@/utils/logger';
import { todayNZST } from '@/utils/nzst';
import { attendanceRepository } from '@/repositories/attendance.repository';
import * as hhrr from '@/services/hhrr.service';
import { payrollService, type PayrollResult } from '@/services/payroll.service';
import { adminService } from './admin.service';

beforeEach(() => vi.restoreAllMocks());

describe('adminService.getComplianceFacts', () => {
    // flex-9: contaba y sumaba los jornales de quien cobra por horas como complemento al mínimo
    it('the top-up amount is of the same people it counts, without the wages of who is paid by the hour', async () => {
        vi.spyOn(payrollService, 'calculatePayroll').mockResolvedValue({
            summary: { total_top_up: 420 }, compliance: { workers_below_minimum: 1, workers_total: 2, compliance_rate: 50 },
            picker_breakdown: [
                { picker_id: 'tl', hourly: true, top_up_required: 300, days: [{ hours: 10, pieceEarnings: 0, topUp: 300, isPublicHoliday: false }] },
                { picker_id: 'p1', hourly: false, top_up_required: 120, days: [{ hours: 8, pieceEarnings: 71.6, topUp: 120, isPublicHoliday: false }] },
            ],
        } as unknown as PayrollResult);
        vi.spyOn(hhrr, 'listDocumentsToRenew').mockResolvedValue([]);
        vi.spyOn(attendanceRepository, 'getUnclosedPastShifts').mockResolvedValue([]);
        vi.spyOn(adminRepository, 'getDaysNotClosed').mockResolvedValue([]);
        expect((await adminService.getComplianceFacts()).pay).toEqual({ toppedUp: 1, people: 2, topUp: 120 });
    });
});

describe('adminService.getAllOrchards', () => {
    const north = { id: 'o1', name: 'Farm A', total_rows: 50, checked_in_today: null, buckets_today: null };

    it('huertos con las cifras de hoy', async () => {
        vi.spyOn(adminRepository, 'getAllOrchards').mockResolvedValue([north]);
        const today = vi.spyOn(adminRepository, 'getOrchardsToday').mockResolvedValue(new Map([['o1', { checked_in_today: 12, buckets_today: 340 }]]));
        expect(await adminService.getAllOrchards()).toEqual([{ ...north, checked_in_today: 12, buckets_today: 340 }]);
        expect(today).toHaveBeenCalledWith(['o1'], todayNZST());
    });

    it('sin las cifras de hoy: los huertos salen con null, no con 0', async () => {
        vi.spyOn(adminRepository, 'getAllOrchards').mockResolvedValue([north]);
        vi.spyOn(adminRepository, 'getOrchardsToday').mockRejectedValue(new Error('down'));
        vi.spyOn(logger, 'warn').mockImplementation(() => {});
        expect(await adminService.getAllOrchards()).toEqual([north]);
    });

    // Antes devolvía []: la pantalla decía «no hay huertos» cuando no se podían leer
    it('un fallo de lectura se propaga', async () => {
        vi.spyOn(adminRepository, 'getAllOrchards').mockRejectedValue(new Error('down'));
        await expect(adminService.getAllOrchards()).rejects.toThrow('down');
    });
});

describe('adminService.getAllUsers', () => {
    it('pasa filters al repo', async () => {
        const spy = vi.spyOn(adminRepository, 'getAllUsers').mockResolvedValue([]);
        await adminService.getAllUsers({ role: 'picker' });
        expect(spy).toHaveBeenCalledWith({ role: 'picker' });
    });

    it('un fallo de lectura se propaga', async () => {
        vi.spyOn(adminRepository, 'getAllUsers').mockRejectedValue(new Error('rls'));
        await expect(adminService.getAllUsers()).rejects.toThrow('rls');
    });
});

describe('adminService.updateUserRole', () => {
    it('invoca edge function manage-admin con action update_role', async () => {
        const spy = vi
            .spyOn(edgeFunctionsRepository, 'invoke')
            .mockResolvedValue({ data: null, error: null });
        const res = await adminService.updateUserRole('u1', 'admin');
        expect(spy).toHaveBeenCalledWith('manage-admin', {
            action: 'update_role',
            user_id: 'u1',
            new_role: 'admin',
        });
        expect(res).toBeNull();
    });

    it('el motivo cuando edge function devuelve error', async () => {
        vi.spyOn(edgeFunctionsRepository, 'invoke').mockResolvedValue({
            data: null,
            error: { message: 'forbidden' },
        });
        vi.spyOn(logger, 'error').mockImplementation(() => {});
        expect(await adminService.updateUserRole('u1', 'admin')).toBe('forbidden');
    });

    it('el motivo cuando invoke throws', async () => {
        vi.spyOn(edgeFunctionsRepository, 'invoke').mockRejectedValue(new Error('net'));
        vi.spyOn(logger, 'error').mockImplementation(() => {});
        expect(await adminService.updateUserRole('u1', 'admin')).toBe('net');
    });
});

describe('adminService.deactivateUser / reactivateUser', () => {
    it('deactivate → action deactivate', async () => {
        const spy = vi
            .spyOn(edgeFunctionsRepository, 'invoke')
            .mockResolvedValue({ data: null, error: null });
        expect(await adminService.deactivateUser('u1')).toBeNull();
        expect(spy).toHaveBeenCalledWith('manage-admin', { action: 'deactivate', user_id: 'u1' });
    });

    it('reactivate → action reactivate', async () => {
        const spy = vi
            .spyOn(edgeFunctionsRepository, 'invoke')
            .mockResolvedValue({ data: null, error: null });
        expect(await adminService.reactivateUser('u1')).toBeNull();
        expect(spy).toHaveBeenCalledWith('manage-admin', { action: 'reactivate', user_id: 'u1' });
    });

    it('deactivate: el motivo en error', async () => {
        vi.spyOn(edgeFunctionsRepository, 'invoke').mockResolvedValue({
            data: null,
            error: { message: 'x' },
        });
        vi.spyOn(logger, 'error').mockImplementation(() => {});
        expect(await adminService.deactivateUser('u1')).toBe('x');
    });

    it('reactivate: el motivo en error', async () => {
        vi.spyOn(edgeFunctionsRepository, 'invoke').mockResolvedValue({
            data: null,
            error: { message: 'x' },
        });
        vi.spyOn(logger, 'error').mockImplementation(() => {});
        expect(await adminService.reactivateUser('u1')).toBe('x');
    });
});

describe('adminService.resetTwoFactor', () => {
    it.each([[1, 'done'], [2, 'done'], [0, 'none']] as const)('%s factors removed → %s', async (factors_removed, expected) => {
        const spy = vi.spyOn(edgeFunctionsRepository, 'invoke').mockResolvedValue({ data: { success: true, factors_removed }, error: null });
        expect(await adminService.resetTwoFactor('u1')).toBe(expected);
        expect(spy).toHaveBeenCalledWith('manage-admin', { action: 'reset_2fa', user_id: 'u1' });
    });

    it('failed when the server refuses or there is no signal', async () => {
        vi.spyOn(logger, 'error').mockImplementation(() => {});
        const spy = vi.spyOn(edgeFunctionsRepository, 'invoke').mockResolvedValue({ data: null, error: { message: 'x' } });
        expect(await adminService.resetTwoFactor('u1')).toBe('failed');
        spy.mockRejectedValue(new Error('net'));
        expect(await adminService.resetTwoFactor('u1')).toBe('failed');
    });
});
