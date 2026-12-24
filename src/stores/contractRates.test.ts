/**
 * El pago de hoy del manager con la tarifa del contrato de cada persona (como
 * nómina), y qué pasa cuando los contratos no se pueden leer.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/services/supabase', () => ({ supabase: {} }));
vi.mock('@/repositories/pay-rates.repository', async importOriginal => ({ ...(await importOriginal<typeof import('@/repositories/pay-rates.repository')>()), getContractRates: read }));

import { useHarvestStore } from './useHarvestStore';
import { loadContractRates } from './contractRates';
import { harvestDay } from '@/test/harvestDay';
import { CHRISTMAS_DAY, ORDINARY_WORKDAY, setClock } from '@/test/fixedClock';

const row = (employee_id: string, hourly_rate: number) => ({ employee_id, hourly_rate, start_date: '2026-01-01', end_date: null, status: 'active' });

describe('contract rates of the crew', () => {
  beforeEach(() => {
    vi.useRealTimers();
    read.mockReset();
    useHarvestStore.setState({ crew: [], bucketRecords: [], buckets: [], contractRates: undefined, contractsStatus: undefined });
  });

  it('keeps every contract of each person', async () => {
    read.mockResolvedValue([row('p1', 26), row('p2', 25), row('p1', 31)]);
    await loadContractRates();
    const s = useHarvestStore.getState();
    expect(s.contractsStatus).toBe('ok');
    expect(s.contractRates?.get('p1')?.map(c => c.hourly_rate)).toEqual([26, 31]);
    expect(s.contractRates?.get('p2')).toHaveLength(1);
  });

  it('says so when they cannot be read', async () => {
    read.mockRejectedValue(new Error('offline'));
    await loadContractRates();
    expect(useHarvestStore.getState()).toMatchObject({ contractsStatus: 'failed', contractRates: undefined });
  });

  it('starts as not read yet, and trying again after a failure does not go back to that (the week would be asked for each time)', async () => {
    expect(useHarvestStore.getInitialState().contractsStatus).toBe('loading');
    read.mockRejectedValue(new Error('offline'));
    await loadContractRates();
    const again = loadContractRates();
    expect(useHarvestStore.getState().contractsStatus).toBe('failed');
    await again;
  });

  it('a later read that fails keeps the ones already read', async () => {
    read.mockResolvedValueOnce([row('p1', 26)]).mockRejectedValueOnce(new Error('offline'));
    await loadContractRates();
    await loadContractRates();
    const s = useHarvestStore.getState();
    expect(s.contractsStatus).toBe('ok');
    expect(s.contractRates?.size).toBe(1);
  });

  it('reading the same contracts again keeps the map (the week is not asked for again)', async () => {
    read.mockResolvedValueOnce([row('p1', 26)]).mockResolvedValueOnce([row('p1', 26)]).mockResolvedValueOnce([row('p1', 27)]);
    await loadContractRates();
    const first = useHarvestStore.getState().contractRates;
    await loadContractRates();
    expect(useHarvestStore.getState().contractRates).toBe(first);
    await loadContractRates();
    expect(useHarvestStore.getState().contractRates?.get('p1')?.[0].hourly_rate).toBe(27);
  });

  it.each([['a normal day', ORDINARY_WORKDAY, false], ['Christmas Day', CHRISTMAS_DAY, true]])(
    'the pay of today in the store is the independent calculation, premium and contracts included: %s', (_name, now, holiday) => {
      const day = harvestDay(now, { holiday });
      setClock(now);
      useHarvestStore.setState({ crew: day.crew, bucketRecords: day.bucketRecords, buckets: [], settings: day.settings, contractRates: day.contractRates, orchard: { id: 'o1' } });
      useHarvestStore.getState().recalculateIntelligence();
      const s = useHarvestStore.getState();
      vi.useRealTimers();
      expect(s.stats.totalBuckets).toBe(day.expected.buckets);
      expect(s.stats.payEstimate).toBe(day.expected.total / 100);
      expect(s.payroll).toEqual({ totalPiece: day.expected.piece / 100, totalMinimum: day.expected.topUp / 100, finalTotal: day.expected.total / 100 });
      expect(s.presentCount).toBe(day.expected.working);
    });
});
