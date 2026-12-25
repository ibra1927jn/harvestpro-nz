/**
 * Historial de un picker: cada cuenta solo lee los precios de su huerto
 * (migración 20261027050000). Un día con cubetas de otro huerto no se paga con
 * un precio inventado: el importe queda sin calcular (null) y no cuenta para el
 * aviso de complemento crónico. Quien lee todos los precios (RRHH, nómina,
 * admin) ve el importe.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

const repo = vi.hoisted(() => ({
    getPickerById: vi.fn(),
    getUserName: vi.fn(),
    getAttendanceSince: vi.fn(),
    getBucketRecordsSince: vi.fn(),
    getInspectionsSince: vi.fn(),
    getDaySetupsSince: vi.fn(),
    getDaysElsewhere: vi.fn(),
    getContracts: vi.fn(),
}));
vi.mock('@/repositories/picker-history.repository', () => ({ pickerHistoryRepository: repo }));
const rates = vi.hoisted(() => ({ loadForPay: vi.fn() }));
vi.mock('@/repositories/piece-rates.repository', () => ({ pieceRatesRepository: rates }));
vi.mock('@/repositories/pay-rates.repository', () => ({ loadOrchardNames: vi.fn().mockResolvedValue({ A: 'Alpha', B: 'Beta' }) }));

import { pickerHistoryService } from '../picker-history.service';

const t = (date: string, hhmm: string) => `${date}T${hhmm}:00+13:00`;
const D1 = '2026-10-12'; // solo huerto A
const D2 = '2026-10-13'; // A por la mañana, B por la tarde

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T00:00:00Z'));
    for (const fn of Object.values(repo)) fn.mockReset();
    repo.getPickerById.mockResolvedValue({ id: 'p1', picker_id: 'P-1', name: 'Ana', team_leader_id: null, status: 'active', created_at: '2026-01-01' });
    repo.getAttendanceSince.mockResolvedValue([
        { date: D1, orchard_id: 'A', check_in: t(D1, '07:00'), check_out: t(D1, '11:00') },
        { date: D2, orchard_id: 'A', check_in: t(D2, '07:00'), check_out: t(D2, '11:00') },
        { date: D2, orchard_id: 'B', check_in: t(D2, '12:00'), check_out: t(D2, '15:00') },
    ]);
    repo.getBucketRecordsSince.mockResolvedValue([
        ...Array.from({ length: 10 }, () => ({ scanned_at: t(D1, '08:00'), orchard_id: 'A', variety: null, quality_grade: 'A' })),
        ...Array.from({ length: 10 }, () => ({ scanned_at: t(D2, '08:00'), orchard_id: 'A', variety: null, quality_grade: 'A' })),
        ...Array.from({ length: 10 }, () => ({ scanned_at: t(D2, '13:00'), orchard_id: 'B', variety: null, quality_grade: 'A' })),
    ]);
    repo.getInspectionsSince.mockResolvedValue([]);
    repo.getDaySetupsSince.mockResolvedValue([]);
    repo.getDaysElsewhere.mockResolvedValue(new Set());
    repo.getContracts.mockResolvedValue([]);
});
afterEach(() => { vi.useRealTimers(); });

describe('picker history with prices of the own orchard only', () => {
    it('a day with buckets of an orchard whose price is not readable shows no amount', async () => {
        // Team leader / manager de A: solo el precio de A
        rates.loadForPay.mockResolvedValue({
            rates: [{ orchardId: 'A', variety: null, effectiveDate: '2026-10-01', pieceRate: 10 }],
            orchardFallbacks: { A: 10 },
            companyMinWage: () => 0,
        });
        const h = await pickerHistoryService.getPickerHistory('p1', 'A', 14);
        const day = (d: string) => h!.dailyRecords.find(r => r.date === d);
        // 4 h × 23.95 = 95.80 > 10 × 10: el día de A sale con su complemento
        expect(day(D1)).toMatchObject({ buckets: 10, earnings: 100 });
        expect(day(D2)?.buckets).toBe(20);
        expect(day(D2)?.earnings).toBeNull();
        expect(day(D2)?.topUp).toBeUndefined();
    });

    it('with every orchard\'s price (HR, payroll, admin) the day is paid in full', async () => {
        rates.loadForPay.mockResolvedValue({
            rates: [
                { orchardId: 'A', variety: null, effectiveDate: '2026-10-01', pieceRate: 10 },
                { orchardId: 'B', variety: null, effectiveDate: '2026-10-01', pieceRate: 12 },
            ],
            orchardFallbacks: { A: 10, B: 12 },
            companyMinWage: () => 0,
        });
        const h = await pickerHistoryService.getPickerHistory('p1', 'A', 14);
        expect(h!.dailyRecords.find(r => r.date === D2)?.earnings).toBe(220); // 10 × 10 + 10 × 12
    });

    // Antes: con un precio de reserva de 6,50 $ se enseñaba un importe inventado como si fuera el pago
    it('if the prices cannot be loaded the pay is not worked out with a made-up one', async () => {
        const unread = [{ hours: 4, buckets: 10, earnings: null, payUnread: true }, { hours: 7.5, buckets: 20, earnings: null, payUnread: true }];
        rates.loadForPay.mockRejectedValue(new Error('offline'));
        expect((await pickerHistoryService.getPickerHistory('p1', 'A', 14))!.dailyRecords.map(r => ({ ...r }))).toMatchObject([unread[0], { earnings: null, payUnread: true }]);
        // Los ajustes (mínimo de la empresa) sin leer: igual
        rates.loadForPay.mockResolvedValue({ rates: [{ orchardId: 'A', variety: null, effectiveDate: '2026-10-01', pieceRate: 10 }], orchardFallbacks: {}, companyMinWage: () => 0, settingsUnread: true });
        expect((await pickerHistoryService.getPickerHistory('p1', 'A', 14))!.dailyRecords[0]).toMatchObject(unread[0]);
    });

    it('a night shift is one day, the one it started, as in payroll', async () => {
        rates.loadForPay.mockResolvedValue({ rates: [], orchardFallbacks: { A: 6.5 }, companyMinWage: () => 0 });
        repo.getAttendanceSince.mockResolvedValue([{ date: D1, orchard_id: 'A', check_in: t(D1, '18:00'), check_out: t(D2, '02:00') }]);
        repo.getBucketRecordsSince.mockResolvedValue([
            ...Array.from({ length: 10 }, () => ({ scanned_at: t(D1, '19:00'), orchard_id: 'A', variety: 'Lapins', quality_grade: 'A' })),
            ...Array.from({ length: 30 }, () => ({ scanned_at: t(D2, '01:00'), orchard_id: 'A', variety: 'Lapins', quality_grade: 'A' })),
        ]);
        const h = await pickerHistoryService.getPickerHistory('p1', 'A', 14);
        // 40 × 6.50 = 260 > 8 × 23.95. Antes: 10 cubetas con complemento el 12 y 30 sin horas el 13
        expect(h!.dailyRecords).toMatchObject([{ date: D1, buckets: 40, hours: 8, earnings: 260, topUp: 0, variety: 'Lapins' }]);
    });

    it('a row without a variety is not a variety called «Unknown»', async () => {
        rates.loadForPay.mockResolvedValue({ rates: [], orchardFallbacks: { A: 6.5 }, companyMinWage: () => 0 });
        repo.getAttendanceSince.mockResolvedValue([D1, D2].map(d => ({ date: d, orchard_id: 'A', check_in: t(d, '07:00'), check_out: t(d, '15:00') })));
        repo.getBucketRecordsSince.mockResolvedValue([
            { scanned_at: t(D1, '08:00'), orchard_id: 'A', variety: 'Unknown', quality_grade: 'A' },
            { scanned_at: t(D2, '08:00'), orchard_id: 'A', variety: 'Unknown', quality_grade: 'A' },
            { scanned_at: t(D2, '09:00'), orchard_id: 'A', variety: 'Lapins', quality_grade: 'A' },
        ]);
        const h = await pickerHistoryService.getPickerHistory('p1', 'A', 14);
        expect(h!.dailyRecords.map(r => r.variety)).toEqual([null, 'Lapins']);
    });

    it('two shifts on the same day do not restart the count of days without rest', async () => {
        rates.loadForPay.mockResolvedValue({ rates: [], orchardFallbacks: { A: 6.5 }, companyMinWage: () => 0 });
        const dates = Array.from({ length: 11 }, (_, i) => `2026-10-${String(i + 3).padStart(2, '0')}`);
        repo.getAttendanceSince.mockResolvedValue(dates.flatMap(d => [
            { date: d, orchard_id: 'A', status: 'present', check_in: t(d, '07:00'), check_out: t(d, '10:00') },
            { date: d, orchard_id: 'A', status: 'present', check_in: t(d, '12:00'), check_out: t(d, '15:00') },
        ]));
        const h = await pickerHistoryService.getPickerHistory('p1', 'A', 14);
        expect(h!.riskBadges.find(b => b.type === 'fatigue')?.facts).toEqual({ n: 11 });
    });

    it('a history that could not be read is a failure, not «no history»', async () => {
        for (const read of [repo.getPickerById, repo.getAttendanceSince, repo.getBucketRecordsSince, repo.getInspectionsSince]) {
            read.mockRejectedValueOnce(new Error('offline'));
            await expect(pickerHistoryService.getPickerHistory('p1', 'A', 14)).rejects.toThrow('offline');
        }
    });
});

// Migración 20261027070000: el manager de A no lee el tramo ni las cubetas de B.
// picker_days_elsewhere le dice qué días fueron partidos: horas y cubetas de aquí,
// pago «—» (el complemento es del día entero; está en Nómina).
describe('picker history when the other orchard\'s rows are not readable (manager)', () => {
    beforeEach(() => {
        repo.getAttendanceSince.mockResolvedValue([
            { date: D1, orchard_id: 'A', check_in: t(D1, '07:00'), check_out: t(D1, '11:00') },
            { date: D2, orchard_id: 'A', check_in: t(D2, '07:00'), check_out: t(D2, '11:00') },
        ]);
        repo.getBucketRecordsSince.mockResolvedValue([
            ...Array.from({ length: 10 }, () => ({ scanned_at: t(D1, '08:00'), orchard_id: 'A', variety: null, quality_grade: 'A' })),
            ...Array.from({ length: 10 }, () => ({ scanned_at: t(D2, '08:00'), orchard_id: 'A', variety: null, quality_grade: 'A' })),
        ]);
        rates.loadForPay.mockResolvedValue({
            rates: [{ orchardId: 'A', variety: null, effectiveDate: '2026-10-01', pieceRate: 10 }],
            orchardFallbacks: { A: 10 },
            companyMinWage: () => 0,
        });
    });

    it('a day partly in another orchard keeps this orchard\'s hours and buckets, with no amount', async () => {
        repo.getDaysElsewhere.mockResolvedValue(new Set([D2]));
        const h = await pickerHistoryService.getPickerHistory('p1', 'A', 14);
        const day = (d: string) => h!.dailyRecords.find(r => r.date === d);
        expect(repo.getDaysElsewhere).toHaveBeenCalledWith('p1', expect.any(String));
        expect(day(D2)).toMatchObject({ buckets: 10, hours: 4, earnings: null, partElsewhere: true });
        expect(day(D2)?.topUp).toBeUndefined();
        // Un día entero aquí sigue con su importe
        expect(day(D1)).toMatchObject({ earnings: 100 });
        expect(day(D1)?.partElsewhere).toBeUndefined();
    });

    it('whoever reads the other orchard\'s rows (HR, payroll, admin) gets the whole day priced', async () => {
        repo.getDaysElsewhere.mockResolvedValue(new Set([D2]));
        repo.getAttendanceSince.mockResolvedValue([
            { date: D2, orchard_id: 'A', check_in: t(D2, '07:00'), check_out: t(D2, '11:00') },
            { date: D2, orchard_id: 'B', check_in: t(D2, '12:00'), check_out: t(D2, '15:00') },
        ]);
        rates.loadForPay.mockResolvedValue({
            rates: [
                { orchardId: 'A', variety: null, effectiveDate: '2026-10-01', pieceRate: 10 },
                { orchardId: 'B', variety: null, effectiveDate: '2026-10-01', pieceRate: 12 },
            ],
            orchardFallbacks: { A: 10, B: 12 },
            companyMinWage: () => 0,
        });
        const h = await pickerHistoryService.getPickerHistory('p1', 'A', 14);
        const d2 = h!.dailyRecords.find(r => r.date === D2);
        expect(typeof d2?.earnings).toBe('number');
        expect(d2?.partElsewhere).toBeUndefined();
    });

    it('if the days elsewhere cannot be loaded the history still loads', async () => {
        repo.getDaysElsewhere.mockRejectedValue(new Error('offline'));
        const h = await pickerHistoryService.getPickerHistory('p1', 'A', 14);
        expect(h!.dailyRecords.find(r => r.date === D2)?.earnings).toBe(100);
    });
});

// money-8: el historial enseñaba 191.60 $ de un día que nómina paga a 240 $
describe('picker history uses the same minimum as payroll', () => {
    const contract = { hourly_rate: 30, start_date: '2026-01-01', end_date: null, status: 'active', updated_at: '2026-01-01T00:00:00Z' };
    const eightHours = (d: string) => ({ date: d, orchard_id: 'A', check_in: t(d, '07:00'), check_out: t(d, '15:00') });
    const pay = async () => (await pickerHistoryService.getPickerHistory('p1', 'A', 14))!.dailyRecords.map(r => r.earnings);

    beforeEach(() => {
        repo.getAttendanceSince.mockResolvedValue([eightHours(D1), eightHours(D2)]);
        repo.getBucketRecordsSince.mockResolvedValue([]);
        rates.loadForPay.mockResolvedValue({ rates: [], orchardFallbacks: { A: 6.5 }, companyMinWage: () => 0 });
    });

    it('contract rate, only on the days the contract covers (also once terminated)', async () => {
        expect(await pay()).toEqual([191.6, 191.6]);
        repo.getContracts.mockResolvedValue([contract]);
        expect(await pay()).toEqual([240, 240]);
        expect(repo.getContracts).toHaveBeenCalledWith('p1');
        repo.getContracts.mockResolvedValue([{ ...contract, start_date: D2 }]);
        expect(await pay()).toEqual([191.6, 240]);
        repo.getContracts.mockResolvedValue([{ ...contract, status: 'terminated', end_date: D1, updated_at: t(D1, '16:30') }]);
        expect(await pay()).toEqual([240, 191.6]);
    });

    it('company minimum above the legal one', async () => {
        rates.loadForPay.mockResolvedValue({ rates: [], orchardFallbacks: { A: 6.5 }, companyMinWage: () => 25 });
        expect(await pay()).toEqual([200, 200]);
    });

    it('day_setups does not set the minimum (payroll does not read it)', async () => {
        repo.getDaySetupsSince.mockResolvedValue([{ date: D1, variety: null, piece_rate: 6.5, min_wage_rate: 40 }]);
        expect(await pay()).toEqual([191.6, 191.6]);
    });

    // Sin señal los contratos no se leen (el service worker no los guarda) y el resto sí:
    // con el mínimo legal se enseñaba un pago más bajo que el de nómina sin avisar
    it('if the contracts cannot be read the history still loads, but with no pay instead of a lower one', async () => {
        repo.getContracts.mockRejectedValue(new Error('offline'));
        const h = (await pickerHistoryService.getPickerHistory('p1', 'A', 14))!;
        expect(h.dailyRecords).toMatchObject([
            { hours: 8, earnings: null, payUnread: true },
            { hours: 8, earnings: null, payUnread: true },
        ]);
        expect(h.dailyRecords.every(r => r.topUp === undefined)).toBe(true);
    });
});
