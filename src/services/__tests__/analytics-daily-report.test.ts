/**
 * CSV diario del panel: horas del fichaje (descanso no pagado) y complemento
 * del cálculo único; cubetas de los escaneos, no del contador de la ficha.
 */
import { describe, it, expect } from 'vitest';
import { analyticsService } from '../analytics.service';
import type { Picker, BucketRecord } from '@/types';
import { CHRISTMAS_DAY, ORDINARY_WORKDAY, setClock, useFixedClock } from '@/test/fixedClock';

// Día laborable fijo: en un festivo el complemento va a 1,5x
const today = '2026-04-15';
const nowMs = Date.parse(ORDINARY_WORKDAY);

describe('analyticsService.generateDailyReport', () => {
    useFixedClock();

    it('usa horas del fichaje y el complemento del día', () => {
        const crew = [{
            id: 'p1', picker_id: 'EMP001', name: 'Ana', role: 'picker', status: 'active',
            // 8 h fichadas, descanso anotado → 7.5 h pagables; contador viejo de la ficha a 99 (se ignora)
            check_in: new Date(nowMs - 8 * 3_600_000).toISOString(),
            check_out: new Date(nowMs).toISOString(),
            break_start: new Date(nowMs - 4 * 3_600_000).toISOString(),
            total_buckets_today: 99, hours: 0, avatar: 'A', current_row: 1, safety_verified: true, qcStatus: [],
        }] as unknown as Picker[];
        const buckets = Array.from({ length: 10 }, (_, i) => ({
            id: `b${i}`, picker_id: 'p1', bin_id: '', timestamp: new Date(nowMs - 60_000).toISOString(),
            scanned_at: new Date(nowMs - 60_000).toISOString(), quality_grade: 'A',
        })) as BucketRecord[];

        const csv = analyticsService.generateDailyReport(crew, buckets, { piece_rate: 6.5, min_wage_rate: 23.95 }, [], {
            generated_at: today, last_sync: today, pending_queue_count: 0, orchard_name: 'Test', is_offline_data: false,
        });
        const line = csv.split('\n').find(l => l.startsWith('Ana,'))!;
        const cols = line.split(',');
        expect(cols[2]).toBe('10');          // cubetas escaneadas
        expect(cols[3]).toBe('7.5');         // horas pagables
        expect(cols[4]).toBe('timesheet');
        expect(cols[8]).toBe('114.63');      // 7.5 × 23.95 − 65
        expect(cols[9]).toBe('179.63');      // total
        expect(csv).toContain('$179.63 total earnings');
    });

    it('la tarifa del contrato es su mínimo, y el resumen no habla de «cumplimiento»', () => {
        const crew = [{
            id: 'p1', picker_id: 'EMP001', name: 'Ana', role: 'picker', status: 'active',
            check_in: new Date(nowMs - 8 * 3_600_000).toISOString(), check_out: new Date(nowMs).toISOString(),
        }] as unknown as Picker[];
        const contracts = new Map([['p1', [{ hourly_rate: 30, start_date: '2026-01-01', end_date: null, status: 'active' }]]]);
        const csv = analyticsService.generateDailyReport(crew, [], { piece_rate: 6.5, min_wage_rate: 23.95 }, [], {
            generated_at: today, last_sync: today, pending_queue_count: 0, orchard_name: 'Test', is_offline_data: false,
        }, contracts);
        const cols = csv.split('\n').find(l => l.startsWith('Ana,'))!.split(',');
        expect([cols[7], cols[8], cols[9]]).toEqual(['240.00', '240.00', '240.00']);
        expect(csv).toContain('# SUMMARY: 1 picker, 0 buckets, $240.00 total earnings');
        expect(csv).toContain('# TOP-UP: 1 picker needed a top-up to the minimum wage');
        expect(csv).not.toContain('COMPLIANCE');
    });

    it('un festivo, las columnas suman el total', () => {
        setClock(CHRISTMAS_DAY);
        const now = Date.parse(CHRISTMAS_DAY);
        const crew = [{
            id: 'p1', picker_id: 'EMP001', name: 'Ana', role: 'picker', status: 'active',
            check_in: new Date(now - 4 * 3_600_000).toISOString(), check_out: new Date(now).toISOString(),
        }] as unknown as Picker[];
        const buckets = Array.from({ length: 30 }, (_, i) => ({ id: `b${i}`, picker_id: 'p1', scanned_at: new Date(now - 60_000).toISOString(), quality_grade: 'A' })) as unknown as BucketRecord[];
        const csv = analyticsService.generateDailyReport(crew, buckets, { piece_rate: 6.5, min_wage_rate: 23.95 }, [], {
            generated_at: today, last_sync: today, pending_queue_count: 0, orchard_name: 'Test', is_offline_data: false,
        });
        const [header, line] = csv.split('\n').filter(l => l.startsWith('Name,') || l.startsWith('Ana,')).map(l => l.split(','));
        const value = (name: string) => line[header.indexOf(name)];
        // 30 × 6.50 = 195 + la mitad = 292.50; mínimo 4 h × 23.95 × 1.5 = 143.70
        expect([value('Piece Earnings ($)'), value('Holiday Premium ($)'), value('Top-Up ($)'), value('Total Pay ($)'), value('Min Wage ($)'), value('Status')])
            .toEqual(['195.00', '97.50', '0.00', '292.50', '143.70', 'SAFE']);
    });

    it.each([
        [5, 9, ['252.00', '0.00', '252.00', 'SAFE']],
        [9, 5, ['140.00', '51.60', '191.60', 'BELOW_MINIMUM']],
    ])('paga cada cubeta al precio de su variedad (general %d, Lapins %d)', (general, lapins, expected) => {
        const crew = [{
            id: 'p1', picker_id: 'EMP001', name: 'Ana', role: 'picker', status: 'active',
            check_in: new Date(nowMs - 8 * 3_600_000).toISOString(), check_out: new Date(nowMs).toISOString(),
        }] as unknown as Picker[];
        const buckets = Array.from({ length: 28 }, (_, i) => ({
            id: `b${i}`, picker_id: 'p1', orchard_id: 'o1', variety: 'Lapins', scanned_at: new Date(nowMs - 60_000).toISOString(), quality_grade: 'A',
        })) as unknown as BucketRecord[];
        const csv = analyticsService.generateDailyReport(crew, buckets, {
            piece_rate: general, min_wage_rate: 23.95,
            piece_rates: [{ orchardId: 'o1', variety: 'Lapins', effectiveDate: today, pieceRate: lapins }],
        }, [], { generated_at: today, last_sync: today, pending_queue_count: 0, orchard_name: 'Test', is_offline_data: false });
        const cols = csv.split('\n').find(l => l.startsWith('Ana,'))!.split(',');
        expect([cols[6], cols[8], cols[9], cols[10]]).toEqual(expected);
    });
});
