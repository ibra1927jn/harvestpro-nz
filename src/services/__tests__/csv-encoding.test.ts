/**
 * CSV que la gente abre con doble clic: sin la marca UTF-8 (EF BB BF) Excel para
 * Windows enseña «MÄhina» por Māhina. Se miran los bytes: leer el Blob como texto
 * quita la marca. Xero y PaySauce se suben tal cual y no la llevan.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportService } from '../export.service';
import { analyticsService } from '../analytics.service';
import { exportCSV } from '@/utils/weeklyReportExport';

vi.mock('@/config/analytics', () => ({ analytics: { trackPayrollExport: vi.fn() } }));

let files: Blob[] = [];
beforeEach(() => {
    files = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => { files.push(b); return 'blob:x'; }, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const bytes = () => new Promise<number[]>(resolve => {
    const r = new FileReader();
    r.onload = () => resolve([...new Uint8Array(r.result as ArrayBuffer)]);
    r.readAsArrayBuffer(files[0]);
});
const MARK = [0xef, 0xbb, 0xbf];
const person = {
    picker_id: 'p1', picker_name: 'Māhina Núñez', buckets: 10, hours_worked: 5, piece_rate_earnings: 65, hourly_rate: 13,
    minimum_required: 119.75, top_up_required: 54.75, total_earnings: 119.75, is_below_minimum: true,
};
const payroll = () => exportService.preparePayrollData([person], { start: '2026-10-05', end: '2026-10-11' }, () => 'EMP001');

describe('encoding of the CSV files', () => {
    it('the payroll CSV for Excel starts with the UTF-8 mark, once', async () => {
        exportService.exportPayroll('csv', payroll());
        const b = await bytes();
        expect(b.slice(0, 3)).toEqual(MARK);
        expect(b.slice(3, 6)).not.toEqual(MARK);
        expect(new TextDecoder().decode(new Uint8Array(b))).toContain('Māhina Núñez');
    });

    it.each(['xero', 'paysauce'] as const)('the %s file does not', async format => {
        exportService.exportPayroll(format, payroll());
        expect((await bytes()).slice(0, 3)).not.toEqual(MARK);
    });

    it('the weekly report and the daily report', async () => {
        exportCSV({ pickers: [person], crew: [] } as unknown as Parameters<typeof exportCSV>[0]);
        expect((await bytes()).slice(0, 3)).toEqual(MARK);
        files = [];
        analyticsService.downloadCSV('Name\nMāhina', 'x.csv');
        expect((await bytes()).slice(0, 3)).toEqual(MARK);
    });
});
