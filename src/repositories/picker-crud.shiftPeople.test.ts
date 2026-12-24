import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '@/services/supabase';
import { pickerCrudRepository } from './picker-crud.repository';

type Call = [string, ...unknown[]];
/** Cliente que apunta lo que se le pide y devuelve siempre las mismas filas */
function fake(rows: unknown[]) {
    const calls: Call[] = [];
    const chain: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'is', 'or', 'ilike', 'order', 'limit', 'range']) {
        chain[m] = vi.fn((...args: unknown[]) => { calls.push([m, ...args]); return chain; });
    }
    chain.then = (ok: (v: unknown) => unknown, ko?: (r: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok, ko);
    vi.spyOn(supabase, 'from').mockReturnValue(chain as never);
    return calls;
}

beforeEach(() => vi.restoreAllMocks());

describe('people a shift can be added to', () => {
    it('the staff of the orchard and whoever left since that day, with no more than their name, code, role and team', async () => {
        const calls = fake([{ id: 'p1' }]);
        await pickerCrudRepository.listForShift('o1', '2026-12-09');
        expect(calls).toContainEqual(['select', 'id, name, picker_id, role, team_leader_id, orchard_id, status, archived_at']);
        // Desvincular a alguien le quita el huerto: aquel día trabajó aquí
        expect(calls).toContainEqual(['or', 'orchard_id.eq.o1,orchard_id.is.null']);
        // Desde la medianoche de Nueva Zelanda: quien se fue ese mismo día por la mañana también trabajó
        expect(calls).toContainEqual(['or', 'status.eq.active,archived_at.gte."2026-12-09T00:00:00+13:00"']);
        expect(calls).toContainEqual(['is', 'deleted_at', null]);
    });
});
