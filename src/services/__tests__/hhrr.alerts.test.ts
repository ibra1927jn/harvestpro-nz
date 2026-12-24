/**
 * Alertas de RRHH en la segunda temporada: de quien ya se fue no avisa ninguna, un
 * visado renovado calla al viejo, y los días se cuentan en días de NZ.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const users = vi.hoisted(() => ({ getStaff: vi.fn(), getActiveCount: vi.fn(), getNamesByIds: vi.fn() }));
const contracts = vi.hoisted(() => ({ listOpen: vi.fn(), getByEmployeeIds: vi.fn(), getExpiringSoon: vi.fn(), getExpiredButActive: vi.fn() }));
const docs = vi.hoisted(() => ({ listPersonDocuments: vi.fn() }));
const pay = vi.hoisted(() => ({ calculatePayroll: vi.fn() }));
vi.mock('@/repositories/user.repository', () => ({ userRepository2: users }));
vi.mock('@/repositories/contract.repository', () => ({ contractRepository2: contracts }));
vi.mock('@/repositories/hr-documents.repository', () => ({
    hrDocumentsRepository: docs,
    HR_DOCUMENT_TYPE_LABELS: { work_visa: 'Work Visa', employment_agreement: 'Employment Agreement', other: 'Other' },
}));
vi.mock('@/services/leave.service', async o => ({ ...(await o<object>()), leaveService: { listInRange: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/services/payroll.service', () => ({ payrollService: pay }));

import { loadHRDashboard } from '../hhrr.service';

const person = (id: string, over: Record<string, unknown> = {}) =>
    ({ id, full_name: `Name ${id}`, email: '', role: 'picker', active: true, source: 'staff', code: `P-${id}`, ...over });
const contract = (id: string, employee_id: string, end_date: string | null) =>
    ({ id, employee_id, type: 'seasonal', status: 'active', start_date: '2025-10-01', end_date, hourly_rate: 30, updated_at: null });
const doc = (id: string, picker_id: string, document_type: string, expires_at: string | null, over: Record<string, unknown> = {}) =>
    ({ id, picker_id, user_id: null, document_type, expires_at, contract_id: null, storage_path: id, uploaded_at: '2025-10-01T00:00:00Z', ...over });

/** Lo que hay en la base; las consultas filtran como las de verdad */
function company(staff: object[], cs: ReturnType<typeof contract>[], ds: ReturnType<typeof doc>[]) {
    users.getStaff.mockResolvedValue(staff);
    users.getNamesByIds.mockImplementation(async (ids: string[]) => Object.fromEntries(ids.map(id => [id, `Name ${id}`])));
    contracts.getByEmployeeIds.mockResolvedValue(cs);
    contracts.listOpen.mockResolvedValue(cs);
    contracts.getExpiringSoon.mockImplementation(async (_o: unknown, from: string, to: string) => cs.filter(c => c.end_date && c.end_date >= from && c.end_date <= to));
    contracts.getExpiredButActive.mockImplementation(async () => cs.filter(c => c.end_date && c.end_date < '2026-12-25'));
    docs.listPersonDocuments.mockResolvedValue(ds);
}

const messages = async () => (await loadHRDashboard()).alerts.map(a => `${a.employee_name}: ${a.message}`);

beforeEach(() => {
    // 25-dic-2026, 09:00 en NZ
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T20:00:00Z') });
    users.getActiveCount.mockResolvedValue(1);
    pay.calculatePayroll.mockResolvedValue({ summary: { total_earnings: 0 }, settings: { min_wage_rate: 23.95 }, picker_breakdown: [] });
});
afterEach(() => { vi.useRealTimers(); });

describe('HR alerts after a season ends', () => {
    it('nothing about someone who left, nor about a visa already renewed', async () => {
        company(
            [person('left', { active: false }), person('back')],
            [contract('c-left', 'left', '2026-02-28'), contract('c-back', 'back', '2027-08-31')],
            [
                doc('d1', 'left', 'employment_agreement', '2026-02-28', { contract_id: 'c-left' }),
                doc('d2', 'left', 'work_visa', '2026-05-31'),
                doc('d3', 'back', 'work_visa', '2026-10-31'),
                doc('d4', 'back', 'work_visa', '2027-10-31'),
            ]
        );
        const d = await loadHRDashboard();
        expect(d.alerts).toEqual([]);
        expect(d.summary.complianceAlerts).toBe(0);
        // El contrato abierto de quien se fue tampoco es un «contrato pendiente»; el de quien volvió, sí (sin copia)
        expect(d.summary.pendingContracts).toBe(1);
    });

    it('a returning person whose contract ended is pending, with the contract missing', async () => {
        company([person('back')], [contract('c1', 'back', '2026-02-28')], []);
        const d = await loadHRDashboard();
        expect(d.employees[0]).toMatchObject({ status: 'pending', contract_id: 'c1' });
        expect(d.employees[0].missing_items).toContain('contract');
        expect(d.employees[0].missing_items).not.toContain('signed_copy');
        expect(d.alerts.map(a => a.id)).toEqual(['expired-c1']);
    });

    it('an agreement of an earlier contract says nothing; the one of the contract in force does', async () => {
        const old = doc('d1', 'p', 'employment_agreement', '2026-02-28', { contract_id: 'c-old' });
        company([person('p')], [contract('c2', 'p', '2027-08-31')], [old]);
        expect(await messages()).toEqual([]);
        // Renovado sin PDF nuevo: la copia guardada ya no lo cubre
        company([person('p')], [contract('c2', 'p', '2027-08-31')], [{ ...old, contract_id: 'c2' }]);
        expect(await messages()).toEqual([expect.stringContaining('Employment Agreement expired 300 days ago')]);
    });

    it('a visa uploaded later without a date counts; an older one without a date does not', async () => {
        const dated = doc('d1', 'p', 'work_visa', '2026-12-30');
        const open = [contract('c', 'p', null)];
        company([person('p')], open, [dated, doc('d2', 'p', 'work_visa', null, { uploaded_at: '2026-06-01T00:00:00Z' })]);
        expect(await messages()).toEqual([]);
        company([person('p')], open, [dated, doc('d2', 'p', 'work_visa', null, { uploaded_at: '2024-06-01T00:00:00Z' })]);
        expect(await messages()).toEqual([expect.stringContaining('Work Visa expires in 5 days')]);
    });

    it('«Other» documents are different papers: one does not silence another', async () => {
        company([person('p')], [contract('c', 'p', null)], [doc('d1', 'p', 'other', '2026-12-20'), doc('d2', 'p', 'other', '2028-01-01')]);
        expect(await messages()).toEqual([expect.stringContaining('Other expired 5 days ago')]);
    });

    it('two people with the same name: the alert carries the sticker code', async () => {
        company([person('p', { full_name: 'Priya Kumar', code: 'P101020' })], [contract('c', 'p', '2027-01-05')], []);
        expect((await loadHRDashboard()).alerts[0].employee_name).toBe('Priya Kumar (P101020)');
    });
});

describe('days left of a contract', () => {
    it.each([
        ['2027-01-31T09:00:00+13:00', '2027-01-31', 'ends today', 'critical'],
        ['2027-01-31T15:00:00+13:00', '2027-01-31', 'ends today', 'critical'],
        ['2027-01-31T15:00:00+13:00', '2027-02-01', 'ends tomorrow', 'critical'],
        ['2027-01-31T15:00:00+13:00', '2027-02-07', 'expires in 7 days', 'high'],
    ])('at %s, ending on %s: %s', async (now, end, text, severity) => {
        vi.setSystemTime(new Date(now));
        company([person('p')], [contract('c', 'p', end)], []);
        const [alert] = (await loadHRDashboard()).alerts;
        expect(alert.message).toBe(`seasonal contract ${text} (${end})`);
        expect(alert.severity).toBe(severity);
    });
});
