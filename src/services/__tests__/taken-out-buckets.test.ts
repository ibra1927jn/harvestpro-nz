/**
 * Una cubeta quitada de la paga (deleted_at) no cuenta tampoco en la trazabilidad del bin
 * ni en el libro de la persona; en su exportación de datos personales sale, pero marcada.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};

/** PostgREST de juguete: aplica eq / is y devuelve las filas */
function query(table: string) {
    let rows = [...(tables[table] ?? [])];
    const chain: Record<string, unknown> = {};
    const same = () => chain;
    Object.assign(chain, {
        select: same, order: same, limit: same, in: same, gte: same, lte: same,
        eq: (col: string, v: unknown) => { rows = rows.filter(r => r[col] === v); return chain; },
        is: (col: string, v: unknown) => { rows = rows.filter(r => (r[col] ?? null) === v); return chain; },
        range: (from: number, to: number) => Promise.resolve({ data: rows.slice(from, to + 1), error: null }),
        maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
        single: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
        insert: () => Promise.resolve({ data: null, error: null }),
        then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: rows, error: null, count: rows.length }).then(ok),
    });
    return chain;
}
vi.mock('@/services/supabase', () => ({ supabase: { from: (t: string) => query(t) } }));

import { mpiExportService } from '@/services/mpi-export.service';
import { bucketLedgerRepository } from '@/repositories/bucket-ledger.repository';
import { dataExportService } from '@/services/data-export.service';

const bucket = (id: string, over: Row = {}): Row => ({
    id, picker_id: 'p1', orchard_id: 'o1', bin_id: 'bin1', scanned_at: '2026-12-01T20:00:00Z', quality_grade: 'A',
    row_number: 3, deleted_at: null, pickers: { id: 'p1', full_name: 'Ana' }, orchards: { id: 'o1', name: 'One' }, ...over,
});

beforeEach(() => {
    tables.bucket_records = [
        bucket('b1'),
        bucket('b2', { deleted_at: '2026-12-02T01:00:00Z', picker_id: 'p1', row_number: 9 }),
    ];
    tables.users = [{ id: 'p1', email: 'ana@example.test', role: 'runner', full_name: 'Ana', created_at: '2026-01-01', privacy_consent_at: null }];
});

describe('buckets taken out of the pay', () => {
    it('are not part of the trace of their bin', async () => {
        const trace = await mpiExportService.generateBinTrace('bin1', 'o1');
        expect(trace?.row_numbers).toEqual([3]);
    });

    it('a bin with nothing else has no trace', async () => {
        tables.bucket_records = [bucket('b2', { deleted_at: '2026-12-02T01:00:00Z' })];
        expect(await mpiExportService.generateBinTrace('bin1', 'o1')).toBeNull();
    });

    it('are not in the ledger of the person', async () => {
        const rows = (await bucketLedgerRepository.getPickerHistory('p1')) as { id: string }[];
        expect(rows.map(r => r.id)).toEqual(['b1']);
    });

    it('are in the personal data export, marked', async () => {
        const data = await dataExportService.exportUserData('p1');
        expect(data.bucketScans.map(b => [b.id, b.taken_out_of_pay_at])).toEqual([['b1', null], ['b2', '2026-12-02T01:00:00Z']]);
    });
});
