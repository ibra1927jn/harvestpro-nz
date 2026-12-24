import { describe, expect, it } from 'vitest';
import type { BucketRecord } from '@/types';
import { bucketsByRow, bucketsPerHour, bucketsToTons, tonsToBuckets } from './buckets';

const NOW = new Date('2026-12-16T00:00:00Z');
const at = (minAgo: number, over: Partial<BucketRecord> = {}) => ({
    id: `${minAgo}`, picker_id: 'p', quality_grade: 'A', scanned_at: new Date(NOW.getTime() - minAgo * 60_000).toISOString(), ...over,
}) as BucketRecord;
const every = (from: number, to: number, step: number, over?: Partial<BucketRecord>) => {
    const out: BucketRecord[] = [];
    for (let m = from; m > to; m -= step) out.push(at(m, over));
    return out;
};

describe('bucketsPerHour — pace of the last 2 hours', () => {
    it('steady 60 per hour for the whole morning', () => {
        expect(bucketsPerHour(every(300, 0, 1), NOW)).toBe(60);
    });

    it('at the start of the day divides by the time worked, not by 2 hours', () => {
        expect(bucketsPerHour(every(45, 0, 1), NOW)).toBe(60); // antes 23
    });

    it('just started: half an hour as a minimum, so 5 buckets do not project hundreds', () => {
        expect(bucketsPerHour(every(5, 0, 1), NOW)).toBe(10);
    });

    it('rejects and deleted do not count', () => {
        expect(bucketsPerHour([...every(300, 0, 2), ...every(300, 0, 2, { quality_grade: 'reject' }), ...every(300, 0, 2, { deleted_at: 'x' })], NOW)).toBe(30);
    });

    it('buckets picked offline this morning and uploaded now are not the pace of now', () => {
        const late = every(400, 340, 1, { created_at: NOW.toISOString() });
        expect(bucketsPerHour(late, NOW)).toBe(0);
    });

    it('nobody has scanned yet', () => {
        expect(bucketsPerHour([], NOW)).toBe(0);
    });
});

describe('tons and rows', () => {
    it('one bucket weighs the same in both directions', () => {
        expect(bucketsToTons(1600)).toBe(40);
        expect(tonsToBuckets(40)).toBe(1600);
        expect(tonsToBuckets(bucketsToTons(137))).toBe(137);
    });

    it('counts by row and leaves out buckets without a row', () => {
        const rows = bucketsByRow([at(1, { row_number: 3 }), at(2, { row_number: 3 }), at(3, { row_number: 3, quality_grade: 'reject' }), at(4)]);
        expect([...rows]).toEqual([[3, 2]]);
    });
});
