import { describe, it, expect } from 'vitest';
import { buildWeekBreakdown, summarizeBreakdown } from './useWeeklyReport';

const t = (date: string, hhmm: string) => `${date}T${hhmm}:00+13:00`;

describe('buildWeekBreakdown', () => {
    it('complemento por día y totales coherentes', () => {
        const attendance = ['2026-10-05', '2026-10-06'].map(date => ({
            picker_id: 'p1', date, check_in: t(date, '07:00'), check_out: t(date, '17:00'), break_start: t(date, '12:00'),
        }));
        const buckets = [
            ...Array.from({ length: 80 }, () => ({ picker_id: 'p1', scanned_at: t('2026-10-05', '10:00') })),
            ...Array.from({ length: 10 }, () => ({ picker_id: 'p1', scanned_at: t('2026-10-06', '10:00') })),
            { picker_id: 'p1', scanned_at: t('2026-10-06', '11:00'), quality_grade: 'reject' },
        ];
        const rows = buildWeekBreakdown({
            attendance, buckets, crew: [{ id: 'p1', name: 'Ana' }], pieceRate: 6.5, minWage: 23.5,
        });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            picker_name: 'Ana', buckets: 90, hours_worked: 19,
            piece_rate_earnings: 585, top_up_required: 162.53, total_earnings: 747.53,
            is_below_minimum: true,
        });
        expect(summarizeBreakdown(rows)).toEqual({
            paidBuckets: 90, totalHours: 19, totalEarnings: 747.53, costPerBin: 8.31, avgBPA: 4.7,
        });
    });

    it('un turno de noche se paga entero el día en que empezó, y solo cuentan los días pedidos', () => {
        const attendance = [
            { picker_id: 'p1', date: '2026-10-04', check_in: t('2026-10-04', '18:00'), check_out: t('2026-10-05', '02:00') },
            { picker_id: 'p1', date: '2026-10-06', check_in: t('2026-10-06', '18:00'), check_out: t('2026-10-07', '02:00') },
        ];
        const buckets = [
            // Domingo: semana anterior, aunque la cubeta se escaneó el lunes a la 1
            ...Array.from({ length: 5 }, () => ({ picker_id: 'p1', scanned_at: t('2026-10-05', '01:00') })),
            ...Array.from({ length: 20 }, () => ({ picker_id: 'p1', scanned_at: t('2026-10-06', '22:00') })),
            ...Array.from({ length: 20 }, () => ({ picker_id: 'p1', scanned_at: t('2026-10-07', '01:00') })),
        ];
        const [row] = buildWeekBreakdown({
            attendance, buckets, crew: [{ id: 'p1', name: 'Ana' }], pieceRate: 6.5, minWage: 23.95,
            range: { from: '2026-10-05', to: '2026-10-06' },
        });
        // 40 × 6.50 = 260 > 8 × 23.95: sin complemento
        expect(row).toMatchObject({ buckets: 40, hours_worked: 8, piece_rate_earnings: 260, top_up_required: 0, total_earnings: 260, is_below_minimum: false });
        expect(row.days?.map(d => d.date)).toEqual(['2026-10-06']);
    });

    it('la tarifa del contrato de ese día es su mínimo, como en nómina', () => {
        const [row] = buildWeekBreakdown({
            attendance: [{ picker_id: 'p1', date: '2026-10-05', check_in: t('2026-10-05', '08:00'), check_out: t('2026-10-05', '16:00') }],
            buckets: [], crew: [{ id: 'p1', name: 'Ana' }], pieceRate: 6.5, minWage: 23.95,
            contracts: new Map([['p1', [{ hourly_rate: 30, start_date: '2026-01-01', end_date: null, status: 'active' }]]]),
        });
        expect(row).toMatchObject({ top_up_required: 240, total_earnings: 240 });
    });

    it('cada cubeta al precio de su día: subir el precio el martes no cambia el lunes', () => {
        const buckets = [
            ...Array.from({ length: 10 }, () => ({ picker_id: 'p1', orchard_id: 'o1', variety: 'Braeburn', scanned_at: t('2026-10-05', '10:00') })),
            ...Array.from({ length: 10 }, () => ({ picker_id: 'p1', orchard_id: 'o1', variety: 'Braeburn', scanned_at: t('2026-10-06', '10:00') })),
        ];
        const rows = buildWeekBreakdown({
            attendance: [], buckets, crew: [{ id: 'p1', name: 'Ana' }], pieceRate: 9, minWage: 23.95,
            dailyRates: [
                { orchardId: 'o1', variety: null, effectiveDate: '2026-09-01', pieceRate: 6.5 },
                { orchardId: 'o1', variety: 'Braeburn', effectiveDate: '2026-10-06', pieceRate: 8 },
            ],
        });
        expect(rows[0].piece_rate_earnings).toBe(145); // lunes 10 × 6.50 (general) + martes 10 × 8 (Braeburn)
    });
});
