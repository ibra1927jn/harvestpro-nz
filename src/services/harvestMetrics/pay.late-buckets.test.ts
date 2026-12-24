/**
 * Cubetas escaneadas bastante después de la salida: la nómina no decía nada y,
 * si la salida estaba mal puesta, faltaban horas (y complemento) por pagar.
 */
import { describe, it, expect } from 'vitest';
import { payForRange, type AttendanceRow } from './pay';

const d = '2026-10-13';
const at = (hhmm: string) => new Date(`${d}T${hhmm}:00+13:00`).toISOString();
const shift = (from: string, to: string | null): AttendanceRow => ({ pickerId: 'p1', date: d, orchardId: 'A', checkIn: at(from), checkOut: to && at(to) });
const day = (shifts: AttendanceRow[], scans: string[]) => payForRange({
    attendance: shifts,
    buckets: scans.map(s => ({ pickerId: 'p1', scannedAt: at(s), orchardId: 'A' })),
    pieceRate: 6.5, minWage: 23.95, now: new Date('2026-10-20T00:00:00Z'),
})[0].dayDetails[0];

describe('buckets scanned after the check-out', () => {
    it('more than an hour later: the day is marked, and the buckets are still paid', () => {
        const late = day([shift('07:00', '12:00')], ['08:00', '13:30']);
        expect(late.lateBuckets).toBe(true);
        expect(late).toMatchObject({ buckets: 2, pieceEarnings: 13, hours: 5 });
    });

    it('the last buckets counted within the hour are normal', () => {
        expect(day([shift('07:00', '12:00')], ['08:00', '12:59'])).not.toHaveProperty('lateBuckets');
    });

    it('between two shifts of the day counts too; inside the second one does not', () => {
        const two = [shift('07:00', '10:00'), shift('15:00', '18:00')];
        expect(day(two, ['12:30']).lateBuckets).toBe(true);
        expect(day(two, ['09:00', '16:00'])).not.toHaveProperty('lateBuckets');
    });

    it('a shift without check-out has its own warning', () => {
        expect(day([shift('07:00', null)], ['16:00'])).toMatchObject({ estimated: true });
        expect(day([shift('07:00', null)], ['16:00'])).not.toHaveProperty('lateBuckets');
        expect(day([shift('07:00', '10:00'), shift('11:00', null)], ['16:00'])).not.toHaveProperty('lateBuckets');
    });

    it('before the check-in is not after the check-out', () => {
        expect(day([shift('07:00', '12:00')], ['05:30'])).not.toHaveProperty('lateBuckets');
    });
});
