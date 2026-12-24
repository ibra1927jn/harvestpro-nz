/**
 * detect-anomalies (el handler real) contra una BD en memoria: la comparación
 * con los compañeros de fila que el manager ve en el escudo antifraude.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeEdgeDb } from './fakeEdgeDb';

const edge = vi.hoisted(() => ({
    handler: null as ((req: Request) => Promise<Response>) | null,
    client: null as unknown,
}));
vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
    serve: (h: (req: Request) => Promise<Response>) => { edge.handler = h; },
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient: () => edge.client }));

const MANAGER = '11111111-1111-4111-8111-111111111111';
const ORCHARD = '22222222-2222-4222-8222-222222222222';

interface Found { type: string; pickerName: string; timestamp: string; detail: string; evidence: Record<string, unknown> }
interface Scan { id: string; picker_id: string; row_number: number; scanned_at: string; pickers: { name: string }; orchard_id: string; deleted_at: null }

/** `buckets` repartidas por igual en 3 horas desde las 08:00 NZ, todas en la fila 3 */
const morning = (who: string, buckets: number): Scan[] => Array.from({ length: buckets }, (_, i) => ({
    id: `${who}-${i}`, picker_id: who, row_number: 3, pickers: { name: who }, orchard_id: ORCHARD, deleted_at: null,
    scanned_at: new Date(Date.parse('2026-04-15T08:00:00+12:00') + (i * 3 * 3_600_000) / (buckets - 1)).toISOString(),
}));

async function peers(scans: Scan[]): Promise<Found[]> {
    edge.client = fakeEdgeDb({
        users: [{ id: MANAGER, role: 'manager', is_active: true, orchard_id: ORCHARD }],
        bucket_records: scans.sort((a, b) => a.scanned_at.localeCompare(b.scanned_at)) as unknown as Record<string, unknown>[],
    }, { id: MANAGER, email: 'm@test.nz' });
    const res = await edge.handler!(new Request('http://edge/detect-anomalies', {
        method: 'POST', headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
        body: JSON.stringify({ orchard_id: ORCHARD }),
    }));
    expect(res.status).toBe(200);
    return ((await res.json()) as { anomalies: Found[] }).anomalies.filter(a => a.type === 'peer_outlier');
}

beforeAll(async () => {
    vi.stubGlobal('Deno', { env: { get: () => 'http://edge' } });
    // Ruta en variable: tsc no sigue los import por URL de Deno
    const path = '../../../supabase/functions/detect-anomalies/index.ts';
    await import(/* @vite-ignore */ path);
});
beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.useFakeTimers({ now: new Date('2026-04-15T14:00:00+12:00'), toFake: ['Date'] });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('detect-anomalies: compared with row mates', () => {
    it('the average is of the others: with oneself in it, 2 or 3 people in a row could never reach 3 times', async () => {
        // 21 en 3 h = 7/h; los compañeros, 6 en 3 h = 2/h
        const [found, ...rest] = await peers([...morning('Fast', 21), ...morning('Ana', 6), ...morning('Ben', 6)]);
        expect(rest).toEqual([]);
        expect(found).toMatchObject({ pickerName: 'Fast', evidence: { pickerRate: 7, rowAverage: 2, multiplier: 3.5 } });
        expect(found.detail).toContain('7.0 buckets/hr while row mates average 2.0/hr');
    });

    it('someone twice as fast is not flagged', async () => {
        expect(await peers([...morning('Fast', 12), ...morning('Ana', 6), ...morning('Ben', 6)])).toEqual([]);
    });

    it('keeps the same time on every check, so a dismissed one does not come back', async () => {
        const scans = [...morning('Fast', 21), ...morning('Ana', 6)];
        const [first] = await peers(scans);
        vi.setSystemTime(new Date('2026-04-15T14:05:00+12:00'));
        const [again] = await peers(scans);
        expect(again.timestamp).toBe(first.timestamp);
        expect(first.timestamp).toBe(new Date('2026-04-15T11:00:00+12:00').toISOString());
    });
});
