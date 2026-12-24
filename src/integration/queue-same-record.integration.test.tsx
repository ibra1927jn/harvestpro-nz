/**
 * Varios cambios sin señal sobre lo mismo (una solicitud de transporte, un bin): llegan
 * en orden y el segundo no choca con el primero, pero sí con el de otra persona.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { db } from '@/services/db';
import { supabase } from '@/services/supabase';
import { syncService } from '@/services/sync.service';
import { binRepository } from '@/repositories/bin.repository';
import { optimisticLockRepository } from '@/repositories/optimistic-lock.repository';
import { assignVehicleToRequest, cancelTransportRequest, completeTransportRequest } from '@/services/logistics-dept.service';

const REQUEST = '55555555-5555-4555-8555-555555555555';
const BIN = '66666666-6666-4666-8666-666666666666';
const T0 = '2026-12-01T00:00:00.000000+00:00';

/** La fila en el servidor: su updated_at cambia con cada escritura */
let row: Record<string, unknown> & { updated_at: string };
let writes = 0;
const write = (changes: Record<string, unknown>) => {
  row = { ...row, ...changes, updated_at: `2026-12-01T00:0${++writes}:00.000000+00:00` };
  return row;
};
/** Qué le pasa a la siguiente escritura */
let fault: 'before' | 'after' | null = null;

function setOnline(up: boolean) {
  Object.defineProperty(navigator, 'onLine', { value: up, configurable: true });
}
const failed = async () => (await db.dead_letter_queue.toArray()).map(i => (i.payload as { action: string }).action);

beforeEach(async () => {
  await Promise.all([db.sync_queue.clear(), db.dead_letter_queue.clear(), db.sync_meta.clear()]);
  row = { id: REQUEST, status: 'pending', assigned_vehicle: null, updated_at: T0 };
  writes = 0;
  fault = null;
  setOnline(false);
  vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null } as never);
  vi.spyOn(optimisticLockRepository, 'getById').mockImplementation(async () => row as never);
  vi.spyOn(optimisticLockRepository, 'conditionalUpdate').mockImplementation(async (_table, _id, expected, updates) => {
    const now = fault;
    fault = null;
    if (now === 'before') throw new TypeError('Failed to fetch');
    if (row.updated_at !== expected) return { data: null, error: { code: 'PGRST116' } } as never;
    const saved = write(updates);
    if (now === 'after') throw new TypeError('Failed to fetch');
    return { data: saved, error: null } as never;
  });
});
afterEach(() => { vi.restoreAllMocks(); setOnline(true); });

/** Con señal, hasta que no quede nada que enviar */
async function sendAll() {
  setOnline(true);
  for (let i = 0; i < 12 && (await db.sync_queue.count()) > 0; i++) await syncService._doProcessQueue();
}

describe('two changes to the same transport request made without signal', () => {
  it('assign and complete both arrive', async () => {
    await assignVehicleToRequest(REQUEST, 'v1', 'u1', T0);
    await completeTransportRequest(REQUEST, T0);
    await sendAll();
    expect(row).toMatchObject({ status: 'completed', assigned_vehicle: 'v1' });
    expect(await failed()).toEqual([]);
  });

  it('the second one waits when the first does not get through', async () => {
    await assignVehicleToRequest(REQUEST, 'v1', 'u1', T0);
    await completeTransportRequest(REQUEST, T0);
    fault = 'before';
    await sendAll();
    expect(row).toMatchObject({ status: 'completed', assigned_vehicle: 'v1' });
    expect(await failed()).toEqual([]);
  });

  it('a change that was saved but whose answer was lost is not a conflict', async () => {
    await assignVehicleToRequest(REQUEST, 'v1', 'u1', T0);
    await completeTransportRequest(REQUEST, T0);
    fault = 'after';
    await sendAll();
    expect(row).toMatchObject({ status: 'completed', assigned_vehicle: 'v1' });
    expect(await failed()).toEqual([]);
  });

  it('the change somebody else made in between is not overwritten', async () => {
    await assignVehicleToRequest(REQUEST, 'v1', 'u1', T0);
    setOnline(true);
    await syncService._doProcessQueue();
    write({ status: 'cancelled' });
    setOnline(false);
    await completeTransportRequest(REQUEST, T0);
    await sendAll();
    expect(row.status).toBe('cancelled');
    expect(await failed()).toEqual(['complete']);
  });

  it('the first change of somebody else is not overwritten either', async () => {
    write({ status: 'assigned', assigned_vehicle: 'v9' });
    await assignVehicleToRequest(REQUEST, 'v1', 'u1', T0);
    await cancelTransportRequest(REQUEST, T0);
    await sendAll();
    expect(row).toMatchObject({ status: 'assigned', assigned_vehicle: 'v9' });
    expect(await failed()).toEqual(expect.arrayContaining(['assign', 'cancel']));
  });
});

describe('changes to the same bin', () => {
  const status = { action: 'status', bin_id: BIN, status: 'full', filled_at: null } as const;

  it('its status waits for its registration: on a bin that does not exist yet it would be lost', async () => {
    const seen: string[] = [];
    vi.spyOn(binRepository, 'insert').mockImplementation(async () => {
      if (seen.push('register') === 1) throw new TypeError('Failed to fetch');
    });
    vi.spyOn(binRepository, 'updateStatus').mockImplementation(async () => { seen.push('status'); });
    await syncService.addToQueue('BIN', { action: 'register', bin_id: BIN, orchard_id: REQUEST, bin_code: 'TEST-1', status: 'partial', at: T0 });
    await syncService.addToQueue('BIN', { ...status, at: T0 });
    await sendAll();
    expect(seen).toEqual(['register', 'register', 'status']);
  });

  it('a status saved by an older version (without its time) carries the time it was made', async () => {
    const update = vi.spyOn(binRepository, 'updateStatus').mockResolvedValue(undefined);
    await syncService.addToQueue('BIN', status);
    const [{ timestamp }] = await db.sync_queue.toArray();
    await sendAll();
    const at = update.mock.calls[0][3];
    expect(Math.abs(Date.parse(at ?? '') - timestamp)).toBeLessThan(1000);
  });
});
