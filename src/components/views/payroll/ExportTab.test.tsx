/**
 * ExportTab — exporta la semana de pago con las cifras del cálculo único.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import type { PickerBreakdown } from '@/services/payroll.service';

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));
vi.mock('@/config/analytics', () => ({ analytics: { trackPayrollExport: vi.fn() } }));
vi.mock('@/stores/useHarvestStore', () => ({
    useHarvestStore: (selector: (s: unknown) => unknown) =>
        selector({ crew: [{ id: 'p1', picker_id: 'EMP001' }, { id: 'p2', picker_id: 'EMP002' }] }),
}));

import { ExportTab } from './PayrollTabs';
import { exportService } from '@/services/export.service';
import { payrollExportsRepository } from '@/repositories/payroll-exports.repository';
import { payrollRepository } from '@/repositories/payroll.repository';

const WEEK = { start: '2026-10-05', end: '2026-10-11', closesOn: '2026-10-12' };
const row = (o: Partial<PickerBreakdown>): PickerBreakdown => ({
    picker_id: 'p1', picker_name: 'Ana', buckets: 10, hours_worked: 7.5, piece_rate_earnings: 65,
    hourly_rate: 8.67, minimum_required: 179.63, top_up_required: 114.63, total_earnings: 179.63,
    is_below_minimum: true, ...o,
});

describe('ExportTab', () => {
    beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

    it('muestra la semana y el total a pagar', () => {
        render(<ExportTab pickers={[row({}), row({ picker_id: 'p2', picker_name: 'Bea', total_earnings: 200 })]} week={WEEK} />);
        expect(screen.getByText(/5 Oct → 11 Oct 2026/)).toBeTruthy();
        expect(screen.getByText('$379.63')).toBeTruthy();
    });

    it('avisa de pickers con horas estimadas', () => {
        render(<ExportTab pickers={[row({ estimated_days: 1 })]} week={WEEK} />);
        expect(screen.getByTestId('export-estimated-warning').textContent).toContain('Ana');
    });

    it('al pulsar Xero descarga el fichero con el código de empleado y lo apunta en el historial', () => {
        const download = vi.spyOn(exportService, 'downloadFile').mockImplementation(() => {});
        const log = vi.spyOn(payrollExportsRepository, 'log').mockResolvedValue({} as never);
        render(<ExportTab pickers={[row({})]} week={WEEK} />);
        fireEvent.click(screen.getByText('Xero'));
        const [content, filename] = download.mock.calls[0];
        expect(filename).toBe('xero-payroll-2026-10-05_to_2026-10-11-DRAFT.csv');
        expect(content).toContain('EMP001,Ana,Minimum Wage Top-Up,7.50');
        // Historial en el servidor (payroll_exports), con la semana exportada
        expect(log).toHaveBeenCalledWith({
            week_start: '2026-10-05', week_end: '2026-10-11', format: 'xero',
            filename: 'xero-payroll-2026-10-05_to_2026-10-11-DRAFT.csv', record_count: 1, total_earnings: 179.63, week_status: 'draft',
        });
        expect(screen.getByRole('status').textContent).toContain('xero-payroll');
    });

    // money-4: la cuadrilla del store solo trae gente activa
    const BEA = '22222222-2222-4222-8222-222222222222';
    const xeroButton = () => screen.getByText('Xero').closest('button') as HTMLButtonElement;

    it('busca el código de quien ya no está activo (archivado antes de exportar)', async () => {
        const download = vi.spyOn(exportService, 'downloadFile').mockImplementation(() => {});
        vi.spyOn(payrollExportsRepository, 'log').mockResolvedValue({} as never);
        const codes = vi.spyOn(payrollRepository, 'fetchPickerCodes').mockResolvedValue({ [BEA]: 'EMP-777' });
        render(<ExportTab pickers={[row({}), row({ picker_id: BEA, picker_name: 'Bea' })]} week={WEEK} />);
        // Sin los códigos todavía no se puede exportar
        expect(xeroButton().disabled).toBe(true);
        await waitFor(() => expect(xeroButton().disabled).toBe(false));
        expect(codes).toHaveBeenCalledTimes(1);
        expect(codes).toHaveBeenCalledWith([BEA]);
        expect(screen.queryByTestId('export-no-code-warning')).toBeNull();
        fireEvent.click(xeroButton());
        const [content] = download.mock.calls[0];
        expect(content).toContain('EMP-777,Bea');
        expect(content).toContain('EMP001,Ana');
        expect(content).not.toContain(BEA);
    });

    it.each([
        ['no existe', () => Promise.resolve({})],
        ['no se puede leer', () => Promise.reject(new Error('offline'))],
    ])('si el código %s, avisa con el nombre y no pone el id interno', async (_case, load) => {
        const download = vi.spyOn(exportService, 'downloadFile').mockImplementation(() => {});
        vi.spyOn(payrollExportsRepository, 'log').mockResolvedValue({} as never);
        vi.spyOn(payrollRepository, 'fetchPickerCodes').mockImplementation(load);
        render(<ExportTab pickers={[row({}), row({ picker_id: BEA, picker_name: 'Bea' })]} week={WEEK} />);
        const warning = await screen.findByTestId('export-no-code-warning');
        expect(warning.textContent).toContain('Bea');
        expect(warning.textContent).not.toContain('Ana');
        fireEvent.click(xeroButton());
        expect(download.mock.calls[0][0]).toContain('NO EMPLOYEE CODE (Bea)');
        expect(download.mock.calls[0][0]).not.toContain(BEA);
    });

    it('con toda la gente en la cuadrilla no pide nada más', () => {
        const codes = vi.spyOn(payrollRepository, 'fetchPickerCodes').mockResolvedValue({});
        render(<ExportTab pickers={[row({})]} week={WEEK} />);
        expect(codes).not.toHaveBeenCalled();
        expect(xeroButton().disabled).toBe(false);
    });

    it('sin datos los botones están desactivados', () => {
        render(<ExportTab pickers={[]} week={WEEK} />);
        expect((screen.getByText('CSV').closest('button') as HTMLButtonElement).disabled).toBe(true);
    });
});
