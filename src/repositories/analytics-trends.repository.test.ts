/**
 * analytics-trends.repository — aggregate queries for trend charts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { supabase } from '@/services/supabase';
import { analyticsTrendsRepository } from './analytics-trends.repository';

const copies = vi.hoisted(() => ({ next: [] as (number | null)[] }));
vi.mock('@/services/savedCopy', async importOriginal => ({
    ...(await importOriginal<typeof import('@/services/savedCopy')>()), savedCopyAt: () => copies.next.shift() ?? null,
}));

function mockChain(result: { data?: unknown; error?: unknown }) {
    const chain: Record<string, unknown> = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        gte: vi.fn(() => chain),
        lte: vi.fn(() => chain),
        order: vi.fn(() => chain), is: vi.fn(() => chain), range: vi.fn(() => chain),
        then: (onF?: (v: unknown) => unknown, onR?: (r: unknown) => unknown) =>
            Promise.resolve(result).then(onF, onR),
    };
    return chain;
}

beforeEach(() => vi.restoreAllMocks());

describe('analyticsTrendsRepository.getBucketsByRowInRange', () => {
    it('devuelve records cuando OK', async () => {
        vi.spyOn(supabase, 'from').mockReturnValue(
            mockChain({ data: [{ row_number: 1, picker_id: 'p1', scanned_at: '2026-04-18T09:00:00Z' }], error: null }) as never,
        );
        const res = await analyticsTrendsRepository.getBucketsByRowInRange('o1', '2026-04-01', '2026-04-18');
        expect(res).toHaveLength(1);
    });

    it('[] cuando data null', async () => {
        vi.spyOn(supabase, 'from').mockReturnValue(mockChain({ data: null, error: null }) as never);
        expect(await analyticsTrendsRepository.getBucketsByRowInRange('o1', '2026-04-01', '2026-04-18')).toEqual([]);
    });

    it('throws cuando error', async () => {
        vi.spyOn(supabase, 'from').mockReturnValue(mockChain({ data: null, error: { message: 'rls' } }) as never);
        await expect(analyticsTrendsRepository.getBucketsByRowInRange('o1', '2026-04-01', '2026-04-18')).rejects.toBeTruthy();
    });
});

describe('analyticsTrendsRepository.getPayInputs', () => {
    const page = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `r${from + i}` }));

    it('dice de cuándo es la copia más vieja aunque la última página la conteste el servidor', async () => {
        const answers = { daily_attendance: [page(1)], bucket_records: [page(1000), page(1000, 1000), page(5, 2000)] };
        vi.spyOn(supabase, 'from').mockImplementation(((table: keyof typeof answers) =>
            mockChain({ data: answers[table].shift(), error: null })) as never);
        // Fichajes y, a la vez, la primera página de cubetas; luego las otras dos
        copies.next = [null, 5000, 3000, null];
        const rows = await analyticsTrendsRepository.getPayInputs('o1', '2026-04-10', '2026-04-18');
        expect(rows).toMatchObject({ copyAt: 3000 });
        expect(rows.buckets).toHaveLength(2005);
    });

    it('todo del servidor: sin copia; al pedir cambios trae también lo borrado', async () => {
        const asked: ReturnType<typeof mockChain>[] = [];
        vi.spyOn(supabase, 'from').mockImplementation((() => {
            asked.push(mockChain({ data: [], error: null }));
            return asked[asked.length - 1];
        }) as never);
        expect(await analyticsTrendsRepository.getPayInputs('o1', '2026-04-10', '2026-04-18')).toEqual({ attendance: [], buckets: [] });
        for (const q of asked.splice(0)) {
            expect(q.is).toHaveBeenCalledWith('deleted_at', null);
            expect(q.select).toHaveBeenCalledWith(expect.not.stringContaining('deleted_at'));
        }
        await analyticsTrendsRepository.getPayInputs('o1', '2026-04-10', '2026-04-18', '2026-04-18T01:00:00.000Z');
        for (const q of asked) {
            expect(q.gte).toHaveBeenCalledWith('updated_at', '2026-04-18T01:00:00.000Z');
            expect(q.is).not.toHaveBeenCalled();
            expect(q.select).toHaveBeenCalledWith(expect.stringContaining('deleted_at'));
        }
        expect(asked).toHaveLength(2);
    });
});

describe('analyticsTrendsRepository.getDayClosures', () => {
    it('ordena por date ASC', async () => {
        const chain = mockChain({ data: [{ date: '2026-04-18' }], error: null });
        vi.spyOn(supabase, 'from').mockReturnValue(chain as never);
        await analyticsTrendsRepository.getDayClosures('o1', '2026-04-01', '2026-04-18');
        expect((chain.order as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith('date');
    });

    it('devuelve [] cuando data null', async () => {
        vi.spyOn(supabase, 'from').mockReturnValue(mockChain({ data: null, error: null }) as never);
        expect(await analyticsTrendsRepository.getDayClosures('o1', 's', 'e')).toEqual([]);
    });
});

describe('analyticsTrendsRepository.getAttendanceDates', () => {
    it('devuelve attendance rows', async () => {
        vi.spyOn(supabase, 'from').mockReturnValue(
            mockChain({ data: [{ date: '2026-04-18', picker_id: 'p1' }], error: null }) as never,
        );
        const res = await analyticsTrendsRepository.getAttendanceDates('o1', '2026-04-01', '2026-04-18');
        expect(res).toHaveLength(1);
    });

    it('throws en error', async () => {
        vi.spyOn(supabase, 'from').mockReturnValue(
            mockChain({ data: null, error: { message: 'rls denied' } }) as never,
        );
        await expect(analyticsTrendsRepository.getAttendanceDates('o1', 's', 'e')).rejects.toBeTruthy();
    });
});
