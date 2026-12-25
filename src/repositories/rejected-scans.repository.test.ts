import { afterEach, expect, it, vi } from 'vitest';
import { supabase } from '@/services/supabase';
import { rejectedScansRepository } from './rejected-scans.repository';

const row = (id: string, kind: 'rejected' | 'flagged') => ({
    id, kind, reason: 'x', picker_code: 'LOC-1', scanned_at: null, created_at: '2026-12-25T00:00:00Z', pickers: null, users: null,
});
const from = (tables: Record<string, { data: unknown; error: unknown }>) => vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
    const chain: Record<string, unknown> = {
        then: (onF?: (v: unknown) => unknown, onR?: (r: unknown) => unknown) => Promise.resolve(tables[table]).then(onF, onR),
    };
    for (const m of ['select', 'eq', 'gte', 'order', 'limit', 'in', 'range']) chain[m] = vi.fn(() => chain);
    return chain;
}) as never);

afterEach(() => vi.restoreAllMocks());

it('a bucket refused first and saved later (day reopened) is no longer called rejected', async () => {
    from({
        rejected_scans: { data: [row('late', 'rejected'), row('lost', 'rejected'), row('odd', 'flagged')], error: null },
        // Las de hora dudosa también están guardadas: esas se siguen enseñando
        bucket_records: { data: [{ id: 'late' }, { id: 'odd' }], error: null },
    });
    expect((await rejectedScansRepository.listRecent('o1')).map(r => r.id)).toEqual(['lost', 'odd']);
});

// El aviso dice «Counted: Ana»: al volver de corregirla tiene que seguir siendo verdad
it('one with a doubtful time, corrected since: gone if it was taken out of the pay, with its new name if it was moved', async () => {
    from({
        rejected_scans: { data: ['kept', 'out', 'moved'].map(id => ({ ...row(id, 'flagged'), pickers: { name: 'Ana' } })), error: null },
        bucket_records: { data: [
            { id: 'kept', deleted_at: null, pickers: { name: 'Ana' } },
            { id: 'out', deleted_at: '2026-12-25T02:00:00Z', pickers: { name: 'Ana' } },
            { id: 'moved', deleted_at: null, pickers: { name: 'Ben' } },
        ], error: null },
    });
    expect((await rejectedScansRepository.listRecent('o1')).map(r => [r.id, r.pickerName])).toEqual([['kept', 'Ana'], ['moved', 'Ben']]);
});

it('if that cannot be checked, all of them are shown', async () => {
    from({ rejected_scans: { data: [row('late', 'rejected')], error: null }, bucket_records: { data: null, error: { message: '500' } } });
    expect((await rejectedScansRepository.listRecent('o1')).map(r => r.id)).toEqual(['late']);
});
