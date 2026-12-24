/**
 * Quién sale en el pase de lista: los que ya no trabajan aquí no, salvo que tengan un turno
 * de hoy (alguien tiene que poder ficharles la salida). Y con la red colgada no espera sin fin.
 */
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAttendance } from './useAttendance';
import { pickerCrudRepository } from '@/repositories/picker-crud.repository';
import { attendanceService } from '@/services/attendance.service';
import { rollCallService } from '@/services/rollCall.service';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { todayNZST } from '@/utils/nzst';
import type { Picker } from '@/types';

const row = (n: number, status: string) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, picker_id: `B${n}`, name: `${status} ${n}`, status, team_leader_id: 'tl1', orchard_id: null, role: 'picker',
});
const people = [row(1, 'active'), row(2, 'inactive'), row(3, 'suspended'), row(4, 'inactive'), row(5, 'suspended'), row(6, 'archived')];
const shift = (n: number, out: string | null) => ({ id: `s${n}`, picker_id: people[n - 1].id, orchard_id: 'o1', date: todayNZST(), check_in: new Date(Date.now() - 60_000).toISOString(), check_out: out });

const open = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useAttendance({ id: 'tl1', orchard_id: 'o1' } as never), {
    wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
};

beforeEach(() => {
  vi.spyOn(rollCallService, 'listQueued').mockResolvedValue([]);
  vi.spyOn(rollCallService, 'listQueuedPeople').mockResolvedValue([]);
  vi.spyOn(pickerCrudRepository, 'query').mockResolvedValue(people as never);
  vi.spyOn(attendanceService, 'getDailyAttendance').mockResolvedValue([shift(4, null), shift(5, new Date().toISOString())] as never);
  useHarvestStore.setState({ crew: [], loadState: undefined, lastSyncAt: null } as never);
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

const EXPECTED = [
  { name: 'active 1', isPresent: false, left: false },
  { name: 'inactive 4', isPresent: true, left: true },
  { name: 'suspended 5', isPresent: false, left: true },
];

describe('people who no longer work here', () => {
  it('are not in the roll call, unless they have a shift today', async () => {
    const { result } = open();
    await waitFor(() => expect(result.current.status).toBe('ok'));
    expect(result.current.mergedList).toMatchObject(EXPECTED);
    // Quien ya no trabaja aquí no falta: solo cuenta como ausente la persona activa
    expect(result.current.stats).toEqual({ present: 1, absent: 1, total: 3 });
  });

  it('the same with what is on the phone', async () => {
    vi.mocked(pickerCrudRepository.query).mockRejectedValue(new Error('offline'));
    vi.mocked(attendanceService.getDailyAttendance).mockRejectedValue(new Error('offline'));
    const crew = people.map((p, i) => ({ ...p, shifts: i === 3 ? [shift(4, null)] : i === 4 ? [shift(5, new Date().toISOString())] : [] }));
    useHarvestStore.setState({ crew: crew as unknown as Picker[] });
    const { result } = open();
    await waitFor(() => expect(result.current.status).toBe('stale'));
    expect(result.current.mergedList).toMatchObject(EXPECTED);
  });
});

describe('the network hangs', () => {
  const never = () => new Promise<never>(() => undefined);
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(pickerCrudRepository.query).mockImplementation(never);
    vi.mocked(attendanceService.getDailyAttendance).mockImplementation(never);
  });

  it('after a few seconds it shows the people on the phone as a saved copy, not a spinner', async () => {
    useHarvestStore.setState({ crew: [people[0]] as unknown as Picker[] });
    const { result } = open();
    expect(result.current).toMatchObject({ loading: true, status: 'loading' });
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(result.current).toMatchObject({ loading: false, status: 'stale' });
    expect(result.current.mergedList).toHaveLength(1);
  });

  it('with nobody on the phone it says it could not be loaded, with a retry', async () => {
    const { result } = open();
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(result.current).toMatchObject({ loading: false, status: 'failed' });
  });
});
