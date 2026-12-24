/**
 * AdminComplianceTab — cada cifra sale de datos reales. Antes: «98 % NZ Employment
 * Act, all wages above minimum», «95 de 97 verificados» y «100 %» escritos en el código.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import type { PayrollResult } from '@/services/payroll/payroll.types';

vi.mock('@/services/payroll.service', () => ({ payrollService: { calculatePayroll: vi.fn() } }));
vi.mock('@/repositories/hr-documents.repository', () => ({ hrDocumentsRepository: { listExpiringCompany: vi.fn() } }));
vi.mock('@/repositories/attendance.repository', () => ({ attendanceRepository: { getUnclosedPastShifts: vi.fn() } }));
vi.mock('@/repositories/admin.repository', () => ({ adminRepository: { getDaysNotClosed: vi.fn() } }));
vi.mock('@/repositories/edge-functions.repository', () => ({ edgeFunctionsRepository: { invoke: vi.fn() } }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import AdminComplianceTab from './AdminComplianceTab';
import { payrollService } from '@/services/payroll.service';
import { hrDocumentsRepository, type HRDocumentRow } from '@/repositories/hr-documents.repository';
import { attendanceRepository } from '@/repositories/attendance.repository';
import { adminRepository } from '@/repositories/admin.repository';
import { addDaysYMD, todayNZST } from '@/utils/nzst';
import { payWeekOf } from '@/services/harvestMetrics/pay';

const orchards = [
    { id: 'o1', name: 'North Block', total_rows: 40, checked_in_today: 3, buckets_today: 10 },
    { id: 'o2', name: 'South Block', total_rows: 20, checked_in_today: 0, buckets_today: 0 },
];

const payroll = (): PayrollResult => ({
    orchard_id: 'company',
    date_range: { start: '2026-12-21', end: '2026-12-24' },
    summary: { total_buckets: 900, total_hours: 300, total_piece_rate_earnings: 5000, total_top_up: 312.5, total_earnings: 5312.5, total_estimated_days: 55 },
    compliance: { workers_below_minimum: 4, workers_total: 61, compliance_rate: 93.44 },
    picker_breakdown: [],
    settings: { bucket_rate: 6.5, min_wage_rate: 23.95 },
});
const doc = (id: string, expires_at: string) => ({ id, expires_at }) as HRDocumentRow;

describe('AdminComplianceTab', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        const today = todayNZST();
        vi.mocked(payrollService.calculatePayroll).mockResolvedValue(payroll());
        vi.mocked(hrDocumentsRepository.listExpiringCompany).mockResolvedValue([
            doc('a', addDaysYMD(today, -3)), doc('b', addDaysYMD(today, -1)), doc('c', today), doc('d', addDaysYMD(today, 9)),
        ]);
        // Los 55 «días estimados» de la nómina son sobre todo gente que sigue trabajando hoy
        const shift = { pickerId: 'p', pickerName: 'x', orchardName: '', date: '2026-12-22', checkIn: null, long: false };
        vi.mocked(attendanceRepository.getUnclosedPastShifts).mockResolvedValue([{ id: 's1', ...shift }, { id: 's2', ...shift }]);
        vi.mocked(adminRepository.getDaysNotClosed).mockResolvedValue(new Map([['o1', ['2026-12-22', '2026-12-23']]]));
    });

    it('shows people topped up, expired documents and days not closed from real data', async () => {
        render(<AdminComplianceTab orchards={orchards} />);
        await waitFor(() => expect(screen.getByTestId('compliance-topped-up').textContent).toContain('4'));
        expect(screen.getByTestId('compliance-topped-up').textContent).toMatch(/61/);
        expect(screen.getByTestId('compliance-topped-up').textContent).toMatch(/\$312\.50/);
        // Caduca hoy = aún vale hoy: no está caducado
        expect(screen.getByTestId('compliance-documents').textContent).toMatch(/^2\D/);
        expect(screen.getByTestId('compliance-documents').textContent).toMatch(/2 more/);
        expect(screen.getByTestId('compliance-shifts').textContent).toMatch(/^2\D/);
        expect(screen.getByTestId('days-not-closed-o1').textContent).toBe('2');
        expect(screen.getByTestId('days-not-closed-o2').textContent).toBe('0');
        // Toda la empresa, semana de pago en curso
        const week = payWeekOf(todayNZST());
        expect(payrollService.calculatePayroll).toHaveBeenCalledWith(undefined, week.start, week.end);
    });

    it('never claims legal compliance nor shows a percentage', async () => {
        const { container } = render(<AdminComplianceTab orchards={orchards} />);
        await waitFor(() => expect(screen.getByTestId('compliance-topped-up').textContent).toContain('4'));
        expect(container.textContent).not.toMatch(/%|Employment Act|above minimum|verified|All actions logged/);
    });

    it('a figure that could not be read is a dash with retry, not a zero', async () => {
        vi.mocked(payrollService.calculatePayroll).mockRejectedValueOnce(new Error('500'));
        vi.mocked(adminRepository.getDaysNotClosed).mockRejectedValueOnce(new Error('500'));
        render(<AdminComplianceTab orchards={orchards} />);
        expect(await screen.findByRole('alert')).toBeTruthy();
        expect(screen.getByTestId('compliance-topped-up').textContent).toMatch(/^—/);
        expect(screen.getByTestId('days-not-closed-o1').textContent).toBe('—');
        expect(screen.getByTestId('compliance-documents').textContent).toMatch(/^2\D/);

        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        await waitFor(() => expect(screen.getByTestId('compliance-topped-up').textContent).toContain('4'));
        expect(screen.queryByRole('alert')).toBeNull();
    });
});
