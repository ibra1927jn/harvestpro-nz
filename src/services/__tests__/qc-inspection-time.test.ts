/**
 * La hora de una inspección es la de cuando se hizo. Sin cobertura a las 3 de la tarde y
 * enviada a la mañana siguiente, salía en las cifras y en el historial del día siguiente.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ calls: [] as [string, ...unknown[]][], rows: [] as unknown[] }));
vi.mock('@/services/supabase', () => {
  const query: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: db.rows, error: null }).then(ok) };
  for (const m of ['select', 'eq', 'gte', 'lte', 'order', 'limit']) query[m] = (...a: unknown[]) => { db.calls.push([m, ...a]); return query; };
  return { supabase: { from: () => query } };
});

import { qcRepository } from '@/repositories/qc.repository';
import { pickerHistoryRepository } from '@/repositories/picker-history.repository';
import { qcService } from '../qc.service';
import { syncService } from '../sync.service';
import { dispatchSyncItem } from '../sync-queue/dispatchItem';
import * as schemas from '../sync.schemas';
import { buildQcAlerts, mergeInspections } from '../qcAlerts';
import type { QueuedSyncItem } from '../sync-queue/types';

const THREE_PM = '2026-12-10T02:00:00.000Z'; // 15:00 en NZ
const inspection = { orchardId: 'o1', pickerId: 'p1', inspectorId: 'i1', grade: 'reject' as const };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(THREE_PM) });
  db.calls = [];
  db.rows = [];
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('when an inspection was made', () => {
  it('goes from the phone to the queue and, the next day, to the server', async () => {
    const insert = vi.spyOn(qcRepository, 'insert').mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } } as never)
      .mockResolvedValue({ data: {}, error: null } as never);
    const queue = vi.spyOn(syncService, 'addToQueue').mockResolvedValue('q');
    await qcService.logInspection(inspection);
    expect(insert.mock.calls[0][0]).toMatchObject({ inspected_at: THREE_PM });

    vi.setSystemTime('2026-12-10T20:00:00Z'); // 9:00 del día siguiente
    await dispatchSyncItem({ type: 'QC_INSPECTION', payload: queue.mock.calls[0][1], timestamp: Date.parse(THREE_PM) } as unknown as QueuedSyncItem, schemas);
    expect(insert.mock.calls[1][0]).toMatchObject({ inspected_at: THREE_PM });
  });

  it('one queued by the previous version of the app uses the time it was queued', async () => {
    const insert = vi.spyOn(qcRepository, 'insert').mockResolvedValue({ data: {}, error: null } as never);
    vi.setSystemTime('2026-12-10T20:00:00Z');
    await dispatchSyncItem({
      type: 'QC_INSPECTION', timestamp: Date.parse(THREE_PM),
      payload: { orchard_id: 'o1', picker_id: 'p1', inspector_id: 'i1', grade: 'B' },
    } as unknown as QueuedSyncItem, schemas);
    expect(Date.parse((insert.mock.calls[0][0] as { inspected_at: string }).inspected_at)).toBe(Date.parse(THREE_PM));
  });

  it('is what the day, the history and the person page ask for', async () => {
    await qcService.getInspections('o1', '2026-12-10');
    await qcService.getPickerInspections('p1');
    db.rows = [{ grade: 'B', inspected_at: THREE_PM, created_at: '2026-12-10T20:00:00Z' }];
    const [row] = await pickerHistoryRepository.getInspectionsSince('p1', '2026-12-01T00:00:00Z');
    expect(row.created_at).toBe(THREE_PM);
    const columns = db.calls.filter(([m]) => ['gte', 'lte', 'order'].includes(m)).map(([, column]) => column);
    expect(new Set(columns)).toEqual(new Set(['inspected_at']));
  });

  it('is the time of the alert, not when it arrived', () => {
    const late = { id: 'late', picker_id: 'p1', grade: 'reject', inspected_at: THREE_PM, created_at: '2026-12-10T20:00:00Z' };
    const newer = { id: 'newer', picker_id: 'p1', grade: 'reject', inspected_at: '2026-12-10T03:00:00Z', created_at: '2026-12-10T03:00:00Z' };
    expect(mergeInspections([late], [newer]).map(i => i.id)).toEqual(['newer', 'late']);
    const alerts = buildQcAlerts({ inspections: [late, newer], crew: [], role: 'manager', userId: 'm1' });
    expect(alerts.map(a => [a.id, a.createdAt])).toEqual([['newer', '2026-12-10T03:00:00Z'], ['late', THREE_PM]]);
  });
});
