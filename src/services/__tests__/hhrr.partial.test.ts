/**
 * RRHH cuando solo falla PARTE de la lectura: «0 alertas», «0 contratos
 * pendientes», todos «sin contrato» o «sin copia firmada» eran falsos.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const users = vi.hoisted(() => ({ getStaff: vi.fn(), getActiveCount: vi.fn(), getNamesByIds: vi.fn() }));
const contracts = vi.hoisted(() => ({ listOpen: vi.fn(), getByEmployeeIds: vi.fn(), getExpiringSoon: vi.fn(), getExpiredButActive: vi.fn() }));
const docs = vi.hoisted(() => ({ listPersonDocuments: vi.fn(), listExpiringCompany: vi.fn() }));
const leave = vi.hoisted(() => ({ listInRange: vi.fn() }));
const pay = vi.hoisted(() => ({ calculatePayroll: vi.fn() }));
const rates = vi.hoisted(() => ({ loadForPay: vi.fn() }));
const rows = vi.hoisted(() => ({ getHoursSummary: vi.fn(), getBucketCounts: vi.fn() }));
vi.mock('@/repositories/user.repository', () => ({ userRepository2: users }));
vi.mock('@/repositories/contract.repository', () => ({ contractRepository2: contracts }));
vi.mock('@/repositories/hr-documents.repository', () => ({ hrDocumentsRepository: docs, HR_DOCUMENT_TYPE_LABELS: {} }));
vi.mock('@/services/leave.service', async o => ({ ...(await o<object>()), leaveService: leave }));
vi.mock('@/services/payroll.service', () => ({ payrollService: pay }));
vi.mock('@/repositories/piece-rates.repository', () => ({ pieceRatesRepository: rates }));
vi.mock('@/repositories/attendance.repository', () => ({ attendanceRepository: { getHoursSummary: rows.getHoursSummary } }));
vi.mock('@/repositories/store-sync.repository', () => ({ storeSyncRepository: { getBucketCounts: rows.getBucketCounts } }));

import { loadHRDashboard } from '../hhrr.service';

const down = new Error('500');
beforeEach(() => {
    users.getStaff.mockReset().mockResolvedValue([{ id: 'p1', full_name: 'Ana', email: '', role: 'picker', active: true, source: 'staff' }]);
    users.getActiveCount.mockReset().mockResolvedValue(1);
    users.getNamesByIds.mockReset().mockResolvedValue({ p1: 'Ana' });
    const contract = { id: 'c1', employee_id: 'p1', type: 'seasonal', status: 'active', start_date: '2026-01-01', end_date: null, hourly_rate: 30, updated_at: null };
    contracts.listOpen.mockReset().mockResolvedValue([contract]);
    contracts.getByEmployeeIds.mockReset().mockResolvedValue([contract]);
    contracts.getExpiringSoon.mockReset().mockResolvedValue([]);
    contracts.getExpiredButActive.mockReset().mockResolvedValue([]);
    docs.listPersonDocuments.mockReset().mockResolvedValue([]);
    docs.listExpiringCompany.mockReset().mockResolvedValue([]);
    leave.listInRange.mockReset().mockResolvedValue([]);
    pay.calculatePayroll.mockReset().mockResolvedValue({ summary: { total_earnings: 500 }, settings: { min_wage_rate: 23.95 }, picker_breakdown: [] });
    rates.loadForPay.mockReset().mockResolvedValue({ rates: [], orchardFallbacks: {}, companyMinWage: 0 });
    rows.getHoursSummary.mockReset().mockResolvedValue([]);
    rows.getBucketCounts.mockReset().mockResolvedValue([]);
});

describe('loadHRDashboard, part of it not read', () => {
    it('everything read: complete', async () => {
        const d = await loadHRDashboard();
        expect(d).toMatchObject({ incomplete: false, summary: { activeWorkers: 1, pendingContracts: 1, payrollThisWeek: 500, complianceAlerts: 0 } });
        expect(d.employees[0].missing_items).toContain('signed_copy');
    });

    it('contracts: nobody is "without contract"; the whole load fails', async () => {
        contracts.getByEmployeeIds.mockRejectedValue(down);
        await expect(loadHRDashboard()).rejects.toThrow('500');
    });

    it('documents: what is missing in each file is not known', async () => {
        docs.listPersonDocuments.mockRejectedValue(down);
        const d = await loadHRDashboard();
        expect(d.incomplete).toBe(true);
        expect(d.summary.pendingContracts).toBeNull();
        expect(d.employees[0]).toMatchObject({ documents_unread: true, status: 'active' });
        expect(d.employees[0].missing_items).toBeUndefined();
        expect(d.summary.activeWorkers).toBe(1);
    });

    it('leave: incomplete (someone may be away)', async () => {
        leave.listInRange.mockRejectedValue(down);
        expect((await loadHRDashboard()).incomplete).toBe(true);
    });

    it.each([
        ['expiring contracts', () => contracts.getExpiringSoon.mockRejectedValue(down)],
        ['expired contracts', () => contracts.getExpiredButActive.mockRejectedValue(down)],
        ['documents about to expire', () => docs.listExpiringCompany.mockRejectedValue(down)],
    ])('alerts (%s): the count is not 0', async (_what, fail) => {
        fail();
        const d = await loadHRDashboard();
        expect(d.incomplete).toBe(true);
        expect(d.summary.complianceAlerts).toBeNull();
    });

    it('names: the alert is still shown, and the screen says something could not be read', async () => {
        contracts.getExpiredButActive.mockResolvedValue([{ id: 'c1', employee_id: 'p1', type: 'seasonal', end_date: '2026-01-02' }]);
        users.getNamesByIds.mockRejectedValue(down);
        const d = await loadHRDashboard();
        expect(d.alerts).toHaveLength(1);
        expect(d.incomplete).toBe(true);
    });

    it('pay of the week: neither the server nor the rows', async () => {
        pay.calculatePayroll.mockRejectedValue(down);
        rows.getHoursSummary.mockRejectedValue(down);
        const d = await loadHRDashboard();
        expect(d.payroll).toBeNull();
        expect(d.summary.payrollThisWeek).toBeNull();
        expect(d.incomplete).toBe(true);
    });

    it('pay of the week: without the prices no amount is made up', async () => {
        pay.calculatePayroll.mockRejectedValue(down);
        rates.loadForPay.mockRejectedValue(down);
        rows.getBucketCounts.mockResolvedValue([{ picker_id: 'p1', id: 'b', orchard_id: 'o1', variety: null, scanned_at: new Date().toISOString(), quality_grade: null, deleted_at: null }]);
        const d = await loadHRDashboard();
        expect(d.summary.payrollThisWeek).toBeNull();
        expect(d.payroll).toBeNull();
    });
});
