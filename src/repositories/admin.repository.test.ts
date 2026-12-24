/**
 * admin.repository — cifras por huerto con datos reales. Antes todos los huertos
 * salían con 0 pickers, 0 cubetas y 100 % de cumplimiento inventados.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
    tables: {} as Record<string, Row[]>,
    failing: new Set<string>(),
    rpc: vi.fn(),
}));

/** Servidor de mentira con filtros reales y el tope de 1000 filas de PostgREST */
vi.mock('@/services/supabase', () => {
    const from = (table: string) => {
        let rows = [...(h.tables[table] ?? [])];
        let range: [number, number] | null = null;
        const api = {
            select: () => api,
            order: () => api,
            eq: (c: string, v: unknown) => { rows = rows.filter(r => r[c] === v); return api; },
            in: (c: string, v: unknown[]) => { rows = rows.filter(r => v.includes(r[c])); return api; },
            is: (c: string, v: unknown) => { rows = rows.filter(r => (r[c] ?? null) === v); return api; },
            not: (c: string, _op: string, v: unknown) => { rows = rows.filter(r => (r[c] ?? null) !== v); return api; },
            gte: (c: string, v: string) => { rows = rows.filter(r => String(r[c]) >= v); return api; },
            lt: (c: string, v: string) => { rows = rows.filter(r => String(r[c]) < v); return api; },
            range: (a: number, b: number) => { range = [a, b]; return api; },
            then: (ok: (v: { data: Row[] | null; error: unknown }) => unknown) => Promise.resolve(
                h.failing.has(table)
                    ? { data: null, error: { message: 'server error' } }
                    : { data: rows.slice(range?.[0] ?? 0, (range?.[1] ?? 999) + 1).slice(0, 1000), error: null },
            ).then(ok),
        };
        return api;
    };
    return { supabase: { from, rpc: h.rpc } };
});

import { adminRepository } from './admin.repository';
import { nzMidnight } from '@/utils/nzst';

describe('adminRepository figures', () => {
    beforeEach(() => {
        h.failing.clear();
        h.tables = {
            orchards: [
                { id: 'o1', name: 'North', total_rows: 40, deleted_at: null },
                { id: 'o2', name: 'Gone', total_rows: 10, deleted_at: '2026-01-01' },
            ],
        };
        h.rpc.mockReset();
    });

    it('lists only orchards in use and invents no figure', async () => {
        expect(await adminRepository.getAllOrchards()).toEqual([{ id: 'o1', name: 'North', total_rows: 40, checked_in_today: null, buckets_today: null }]);
    });

    it('today per orchard: people (not shifts) checked in and buckets without rejects', async () => {
        h.tables.daily_attendance = [
            { id: '1', orchard_id: 'o1', picker_id: 'a', date: '2026-12-25', check_in: 'x', deleted_at: null },
            { id: '2', orchard_id: 'o1', picker_id: 'a', date: '2026-12-25', check_in: 'y', deleted_at: null }, // segundo tramo
            { id: '3', orchard_id: 'o1', picker_id: 'b', date: '2026-12-25', check_in: 'x', deleted_at: null },
            { id: '4', orchard_id: 'o1', picker_id: 'c', date: '2026-12-25', check_in: null, deleted_at: null }, // ausente
            { id: '5', orchard_id: 'o1', picker_id: 'd', date: '2026-12-25', check_in: 'x', deleted_at: '2026-12-25' },
            { id: '6', orchard_id: 'o1', picker_id: 'e', date: '2026-12-24', check_in: 'x', deleted_at: null },
        ];
        h.rpc.mockImplementation(async (_fn: string, args: { p_orchard_id: string }) => ({
            data: args.p_orchard_id === 'o1'
                ? [{ day: '2026-12-25', quality_grade: 'A', buckets: 1500 }, { day: '2026-12-25', quality_grade: null, buckets: 20 }, { day: '2026-12-25', quality_grade: 'reject', buckets: 7 }]
                : [],
            error: null,
        }));
        const today = await adminRepository.getOrchardsToday(['o1', 'o3'], '2026-12-25');
        expect(today.get('o1')).toEqual({ checked_in_today: 2, buckets_today: 1520 });
        expect(today.get('o3')).toEqual({ checked_in_today: 0, buckets_today: 0 });
        expect(h.rpc).toHaveBeenCalledWith('bucket_daily_grades', { p_orchard_id: 'o1', p_since: nzMidnight('2026-12-25') });
    });

    it('today fails instead of saying zero', async () => {
        h.rpc.mockResolvedValue({ data: null, error: { message: 'down' } });
        await expect(adminRepository.getOrchardsToday(['o1'], '2026-12-25')).rejects.toBeTruthy();
    });

    it('days not closed: worked days without a closed row, past the 1000-row page', async () => {
        const many = Array.from({ length: 1200 }, (_, i) => ({ id: `a${String(i).padStart(5, '0')}`, orchard_id: 'o1', picker_id: `p${i}`, date: '2026-12-20', check_in: 'x', deleted_at: null }));
        h.tables.daily_attendance = [
            ...many,
            { id: 'z1', orchard_id: 'o1', picker_id: 'a', date: '2026-12-21', check_in: 'x', deleted_at: null },
            { id: 'z2', orchard_id: 'o1', picker_id: 'a', date: '2026-12-22', check_in: 'x', deleted_at: null },
            { id: 'z3', orchard_id: 'o2', picker_id: 'a', date: '2026-12-22', check_in: 'x', deleted_at: null },
            { id: 'z4', orchard_id: 'o1', picker_id: 'a', date: '2026-12-25', check_in: 'x', deleted_at: null }, // hoy: aún no toca
        ];
        h.tables.day_closures = [
            { orchard_id: 'o1', date: '2026-12-20', status: 'closed', deleted_at: null },
            { orchard_id: 'o1', date: '2026-12-21', status: 'open', deleted_at: null }, // reabierto
            { orchard_id: 'o2', date: '2026-12-22', status: 'closed', deleted_at: null },
        ];
        const open = await adminRepository.getDaysNotClosed('2026-12-18', '2026-12-25');
        expect(open.get('o1')).toEqual(['2026-12-21', '2026-12-22']);
        expect(open.get('o2')).toBeUndefined();
        h.failing.add('day_closures');
        await expect(adminRepository.getDaysNotClosed('2026-12-18', '2026-12-25')).rejects.toBeTruthy();
    });
});
