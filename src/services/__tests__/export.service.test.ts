/**
 * Export service — la exportación de nómina usa las cifras del cálculo único
 * (desglose de calculate-payroll / buildWeekBreakdown) sin recalcular nada.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { exportService } from '../export.service';
import { generatePaySauceCSV, generateXeroCSV } from '../export-payroll-formats.service';
import { buildWeekBreakdown } from '@/hooks/useWeeklyReport';
import type { PickerBreakdown } from '../payroll.service';

vi.mock('@/config/analytics', () => ({ analytics: { trackPayrollExport: vi.fn() } }));

const WEEK = { start: '2026-10-05', end: '2026-10-11' };
const t = (date: string, hhmm: string) => `${date}T${hhmm}:00+13:00`;

function row(overrides: Partial<PickerBreakdown>): PickerBreakdown {
    return {
        picker_id: 'p1', picker_name: 'Ana', buckets: 0, hours_worked: 0,
        piece_rate_earnings: 0, hourly_rate: 0, minimum_required: 0,
        top_up_required: 0, total_earnings: 0, is_below_minimum: false,
        ...overrides,
    };
}

describe('exportService.preparePayrollData', () => {
    it('exporta exactamente las cifras del cálculo único de la semana', () => {
        // Ana: lunes 80 cubetas en 9.5 h (sin complemento); martes 10 cubetas en 9.5 h
        const breakdown = buildWeekBreakdown({
            attendance: ['2026-10-05', '2026-10-06'].map(date => ({
                picker_id: 'p1', date, check_in: t(date, '07:00'), check_out: t(date, '17:00'), break_start: t(date, '12:00'),
            })),
            buckets: [
                ...Array.from({ length: 80 }, () => ({ picker_id: 'p1', scanned_at: t('2026-10-05', '10:00') })),
                ...Array.from({ length: 10 }, () => ({ picker_id: 'p1', scanned_at: t('2026-10-06', '10:00') })),
            ],
            crew: [{ id: 'p1', name: 'Ana' }],
            pieceRate: 6.5,
            minWage: 23.95,
        });

        const data = exportService.preparePayrollData(breakdown, WEEK, () => 'EMP001');
        expect(data.crew[0]).toMatchObject({
            employeeId: 'EMP001', name: 'Ana', buckets: 90, hours: 19,
            pieceEarnings: 585, minimumTopUp: 162.53, totalEarnings: 747.53, status: 'topped_up',
        });
        expect(data.summary.grandTotal).toBe(747.53);
        expect(data.date).toBe('2026-10-05_to_2026-10-11');
    });

    it('marca a quien tiene días con horas estimadas', () => {
        const data = exportService.preparePayrollData(
            [row({ picker_id: 'p1', picker_name: 'Ana', estimated_days: 2, hours_worked: 7.5, total_earnings: 179.63 }),
             row({ picker_id: 'p2', picker_name: 'Bea', hours_worked: 8, total_earnings: 191.6 })],
            WEEK,
        );
        expect(data.crew.find(p => p.name === 'Ana')?.status).toBe('check_timesheet');
        expect(data.summary.pickersWithEstimatedDays).toBe(1);
        expect(data.summary.grandTotal).toBe(371.23);
    });

    // money-4: antes salía el UUID interno, que ningún programa de nómina reconoce
    it('usa el código de empleado; si no lo hay lo dice, y nunca pone el id interno', () => {
        const uuid = '22222222-2222-4222-8222-222222222222';
        expect(exportService.preparePayrollData([row({ picker_id: uuid })], WEEK, () => 'EMP-9').crew[0]).toMatchObject({ employeeId: 'EMP-9' });
        const data = exportService.preparePayrollData([row({ picker_id: uuid, picker_name: 'Bea', hours_worked: 1, top_up_required: 23.95, total_earnings: 23.95 })], WEEK, () => undefined);
        expect(data.crew[0]).toMatchObject({ employeeId: 'NO EMPLOYEE CODE (Bea)', missingCode: true });
        for (const file of [exportService.generateCSV(data), generateXeroCSV(data), generatePaySauceCSV(data)]) {
            expect(file).toContain('NO EMPLOYEE CODE (Bea)');
            expect(file).not.toContain(uuid);
        }
    });
});

describe('exportService.generateCSV', () => {
    it('incluye la semana, los días estimados y protege contra fórmulas', () => {
        const data = exportService.preparePayrollData(
            [row({ picker_name: '=HYPERLINK("x")', hours_worked: 8, total_earnings: 191.6, estimated_days: 1 })],
            WEEK,
        );
        const csv = exportService.generateCSV(data);
        expect(csv.split('\n')[0]).toBe('Payroll Report - week 2026-10-05 to 2026-10-11');
        expect(csv).toContain('Estimated Days');
        expect(csv).not.toMatch(/(^|,)=HYPERLINK/m);
    });
});

describe('exportService.exportPayroll', () => {
    beforeEach(() => vi.restoreAllMocks());

    it.each([
        ['csv', 'payroll-2026-10-05_to_2026-10-11-DRAFT.csv'],
        ['xero', 'xero-payroll-2026-10-05_to_2026-10-11-DRAFT.csv'],
        ['paysauce', 'paysauce-payroll-2026-10-05_to_2026-10-11-DRAFT.csv'],
        ['pdf', 'payroll-report-2026-10-05_to_2026-10-11-DRAFT.html'],
    ] as const)('%s descarga %s y devuelve totales para el historial', (format, filename) => {
        const download = vi.spyOn(exportService, 'downloadFile').mockImplementation(() => {});
        const data = exportService.preparePayrollData([row({ hours_worked: 8, total_earnings: 191.6, top_up_required: 191.6 })], WEEK);
        const result = exportService.exportPayroll(format, data);
        expect(download).toHaveBeenCalledWith(expect.any(String), filename, expect.any(String));
        expect(result).toEqual({ filename, recordCount: 1, totalEarnings: 191.6 });
    });

    it('Xero lleva línea de cubetas y línea de complemento con las horas de la semana', () => {
        const data = exportService.preparePayrollData(
            [row({ buckets: 10, hours_worked: 7.5, piece_rate_earnings: 65, top_up_required: 114.63, total_earnings: 179.63 })],
            WEEK, () => 'EMP001',
        );
        const xero = exportService.generateXeroCSV(data);
        expect(xero).toContain('EMP001,Ana,Piece Rate Earnings,10,6.50,65.00');
        expect(xero).toContain('EMP001,Ana,Minimum Wage Top-Up,7.50');
        expect(xero).toContain('114.63');
    });
});

describe('exportService — semana cerrada y detalle', () => {
    const picker = {
        picker_id: 'p1', picker_name: 'Ana', buckets: 8, hours_worked: 8, piece_rate_earnings: 56.5,
        hourly_rate: 7, minimum_required: 191.6, top_up_required: 135.1, total_earnings: 191.6, is_below_minimum: true,
        days: [{
            date: '2026-10-05', hours: 8, breakMinutes: 30, travelMinutes: 30, buckets: 8,
            bucketsByVariety: { 'Royal Gala': 5, Braeburn: 3 },
            pieceLines: [
                { variety: 'Braeburn', rate: 8, buckets: 3, earnings: 24 },
                { variety: 'Royal Gala', rate: 6.5, buckets: 5, earnings: 32.5 },
            ],
            byOrchard: [
                { orchardId: 'A', hours: 4, buckets: 5, pieceEarnings: 32.5, topUp: 67.55, total: 100.05 },
                { orchardId: 'B', hours: 4, buckets: 3, pieceEarnings: 24, topUp: 67.55, total: 91.55 },
            ],
            segments: [
                { orchardId: 'A', checkIn: '2026-10-04T18:00:00Z', checkOut: '2026-10-04T22:00:00Z', open: false, breakStart: null, grossHours: 4, travelHours: 0.25 },
                { orchardId: 'B', checkIn: '2026-10-04T22:30:00Z', checkOut: '2026-10-05T02:30:00Z', open: false, breakStart: null, grossHours: 4, travelHours: 0.25 },
            ],
            pieceEarnings: 56.5, topUp: 135.1, total: 191.6, belowMinimum: true, estimated: false, isPublicHoliday: false,
        }],
    };
    const names = (id: string | null) => ({ A: 'Orchard A', B: 'Orchard B' } as Record<string, string>)[id ?? ''] ?? '—';

    it('semana cerrada = FINAL, sin "-DRAFT" en el nombre', () => {
        const data = exportService.preparePayrollData([picker], { start: '2026-10-05', end: '2026-10-11' }, () => 'EMP1', { closedAt: '2026-10-12T01:00:00Z', orchardName: names });
        expect(data.status).toBe('final');
        expect(exportService.generateCSV(data).split('\n')[1]).toContain('FINAL');
    });

    it('CSV con detalle por día y coste por huerto', () => {
        const data = exportService.preparePayrollData([picker], { start: '2026-10-05', end: '2026-10-11' }, () => 'EMP1', { orchardName: names });
        const csv = exportService.generateCSV(data);
        expect(csv).toContain('DRAFT');
        expect(csv).toContain('DAILY DETAIL');
        expect(csv).toContain('Orchard A + Orchard B');
        expect(csv).toContain('07:00-11:00 / 11:30-15:30');
        expect(csv).toContain('COST BY ORCHARD');
        expect(data.byOrchard?.map(o => o.total)).toEqual([100.05, 91.55]);
    });

    it('Xero: una línea por variedad con su precio + complemento', () => {
        const data = exportService.preparePayrollData([picker], { start: '2026-10-05', end: '2026-10-11' }, () => 'EMP1', { orchardName: names });
        const xero = exportService.generateXeroCSV(data).split('\n');
        expect(xero).toContain('EMP1,Ana,Piece Rate - Braeburn,3,8.00,24.00');
        expect(xero).toContain('EMP1,Ana,Piece Rate - Royal Gala,5,6.50,32.50');
        expect(xero.some(l => l.startsWith('EMP1,Ana,Minimum Wage Top-Up,8.00,') && l.endsWith(',135.10'))).toBe(true);
    });
});

describe('exportService — festivo', () => {
    it('Xero y PaySauce llevan la línea del plus de festivo y suman el total', () => {
        const p = {
            picker_id: 'p1', picker_name: 'Ana', buckets: 40, hours_worked: 8, piece_rate_earnings: 300, holiday_premium: 150,
            hourly_rate: 37.5, minimum_required: 287.4, top_up_required: 0, total_earnings: 450, is_below_minimum: false,
        };
        const data = exportService.preparePayrollData([p], { start: '2026-10-26', end: '2026-11-01' }, () => 'EMP1');
        const xero = exportService.generateXeroCSV(data).split('\n');
        expect(xero).toContain('EMP1,Ana,Public Holiday Premium,1,150.00,150.00');
        const sum = (csv: string) => csv.split('\n').slice(1).reduce((s, l) => s + Number(l.split(',').pop()), 0);
        expect(sum(exportService.generateXeroCSV(data))).toBeCloseTo(450, 2);
        expect(sum(exportService.generatePaySauceCSV(data))).toBeCloseTo(450, 2);
    });
});

// flex-9: el jornal de un team leader a 30 $/h salía como «Minimum Wage Top-Up» en el fichero de nómina
describe('exportService — quien cobra por horas', () => {
    const shift = (picker_id: string, date: string) => ({ picker_id, date, check_in: t(date, '07:00'), check_out: t(date, '15:30'), break_start: t(date, '12:00') });
    /** Semana del Día del Trabajo (lunes 26-10-2026) */
    const LABOUR_WEEK = { start: '2026-10-26', end: '2026-11-01' };
    const breakdown = buildWeekBreakdown({
        attendance: [
            shift('tl', '2026-10-26'), shift('tl', '2026-10-27'), shift('tl', '2026-10-28'),
            shift('p1', '2026-10-27'),
        ],
        // El team leader llenó 4 cubetas el miércoles; quien recoge no tiene ninguna escaneada
        buckets: Array.from({ length: 4 }, () => ({ picker_id: 'tl', scanned_at: t('2026-10-28', '10:00') })),
        crew: [{ id: 'tl', name: 'Tama', role: 'team_leader' }, { id: 'p1', name: 'Ana', role: 'picker' }],
        pieceRate: 6.5,
        minWage: 23.95,
        contracts: new Map([['tl', [{ hourly_rate: 30, status: 'active', start_date: '2026-10-01', end_date: null }]]]),
    });
    const data = exportService.preparePayrollData(breakdown, LABOUR_WEEK, id => id.toUpperCase());
    const lines = (csv: string) => csv.split('\n').slice(1);
    const total = (csv: string, id: string) => lines(csv).filter(l => l.startsWith(`${id},`)).reduce((s, l) => s + Number(l.split(',').pop()), 0);

    it('Xero: ordinary hours at their rate, the extra half of the public holiday apart, and the lines add up', () => {
        const xero = generateXeroCSV(data);
        expect(lines(xero)).toEqual([
            'P1,Ana,Minimum Wage Top-Up,8.00,23.9500,191.60',
            'TL,Tama,Piece Rate Earnings,4,6.50,26.00',
            // Lunes festivo y martes: 16 h a 30 $, más la media parte del festivo
            'TL,Tama,Ordinary Hours,16.00,30.0000,480.00',
            'TL,Tama,Public Holiday Premium,1,120.00,120.00',
            // El día que recogió: sus cubetas y lo que falta hasta su tarifa
            'TL,Tama,Minimum Wage Top-Up,8.00,26.7500,214.00',
        ]);
        expect(total(xero, 'TL')).toBeCloseTo(data.crew.find(p => p.id === 'tl')!.totalEarnings, 2);
    });

    it('PaySauce: the same lines with its own pay types', () => {
        const file = generatePaySauceCSV(data);
        expect(lines(file)).toEqual([
            'P1,MIN_WAGE_TOPUP,Minimum wage top-up (8.00h),8.00,23.9500,191.60',
            'TL,PIECE,Harvest buckets (24.00h worked),4,6.50,26.00',
            'TL,ORDINARY,Ordinary hours (16.00h),16.00,30.0000,480.00',
            'TL,PUBLIC_HOLIDAY,Public holiday premium (time and a half),1,120.00,120.00',
            'TL,MIN_WAGE_TOPUP,Minimum wage top-up (8.00h),8.00,26.7500,214.00',
        ]);
        expect(total(file, 'TL')).toBeCloseTo(840, 2);
    });

    it('CSV and PDF: the column says what it holds, the state says who is hourly, and the summary keeps both apart', () => {
        expect(data.crew.map(p => [p.id, p.status])).toEqual([['p1', 'topped_up'], ['tl', 'hourly']]);
        const csv = exportService.generateCSV(data);
        expect(csv).toContain('Top-Up / Hourly Pay (NZD)');
        expect(csv).not.toContain('Minimum Top-Up (NZD)');
        expect(csv).toMatch(/Total Minimum Top-Up,+405\.60/);
        expect(csv).toMatch(/Total Hourly Pay,+600\.00/);
        const pdf = exportService.generatePDFContent(data);
        expect(pdf).toMatch(/Hourly Pay<\/div>\s*<div class="summary-value">\$600\.00/);
        expect(data.summary.grandTotal).toBe(1031.6);
    });
});

describe('exportService.generateCSV — CSV injection guard keeps columns intact', () => {
    it('a name starting with "=" and containing a comma stays in one quoted cell', async () => {
        const { default: Papa } = await import('papaparse');
        const csv = exportService.generateCSV({
            date: 'w',
            crew: [{ id: '1', name: '=SUM(A1,A2)', employeeId: '-7', buckets: 1, hours: 1, pieceEarnings: 6.5, minimumTopUp: 17.45, totalEarnings: 23.95, status: 'ok' }],
            summary: { totalBuckets: 1, totalHours: 1, totalPieceEarnings: 6.5, totalMinimumTopUp: 17.45, grandTotal: 23.95, averageBucketsPerHour: 1 },
        });
        const row = Papa.parse<string[]>(csv).data.find(r => r[0] === "'-7");
        expect(row?.slice(0, 3)).toEqual(["'-7", "'=SUM(A1,A2)", '1']);
        expect(row).toHaveLength(10);
    });
});
