/**
 * api-v1 (el handler real): en /payroll el dinero sale redondeado a céntimos con la misma
 * regla que la nómina, también el total; ni /payroll ni /harvest cuentan las quitadas.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { fakeEdgeDb, type EdgeRow } from './fakeEdgeDb';

const edge = vi.hoisted(() => ({ handler: null as ((req: Request) => Promise<Response>) | null, client: null as unknown }));
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient: () => edge.client }));

const KEY = 'hpnz_test';

beforeAll(async () => {
    vi.stubGlobal('Deno', { env: { get: () => 'http://edge' }, serve: (h: (req: Request) => Promise<Response>) => { edge.handler = h; } });
    const path = '../../../supabase/functions/api-v1/index.ts';
    await import(/* @vite-ignore */ path);
});

async function get(route: string, bucket_records: EdgeRow[]) {
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(KEY))), b => b.toString(16).padStart(2, '0')).join('');
    const db = fakeEdgeDb({
        api_keys: [{ id: 'k1', key_hash: hash, is_active: true, orchard_id: 'o1', scopes: ['payroll:read'], expires_at: null, request_count: 0, last_used_at: null }],
        orchards: [{ id: 'o1' }],
        harvest_settings: [{ orchard_id: 'o1', piece_rate: 1.1 }],
        bucket_records,
    }, { id: 'u1', email: 'a@test.nz' });
    edge.client = { ...db, rpc: async () => ({ data: [], error: null }) };
    return edge.handler!(new Request(`http://edge/api-v1/orchards/o1/${route}`, { headers: { Authorization: `Bearer ${KEY}` } }));
}
const bucket = (picker_id: string, deleted_at: string | null = null): EdgeRow =>
    ({ picker_id, orchard_id: 'o1', variety: null, scanned_at: new Date().toISOString(), quality_grade: 'A', deleted_at });

describe('api-v1 payroll', () => {
    it('totals are cents, not 0.30000000000000004', async () => {
        const res = await get('payroll', [bucket('p1'), bucket('p2'), bucket('p2')]);
        expect(res.status).toBe(200);
        expect(await res.json()).toMatchObject({ total_buckets: 3, total_gross: 3.3, pickers: [{ gross_pay: 1.1 }, { gross_pay: 2.2 }] });
    });

    it.each(['payroll', 'harvest'])('/%s does not count a bucket taken out of the pay', async route => {
        const res = await get(route, [bucket('p1'), bucket('p1', new Date().toISOString())]);
        expect(await res.json()).toMatchObject({ total_buckets: 1 });
    });
});
