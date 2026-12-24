/**
 * El pase de lista del huerto entero (manager). Con el jefe de equipo de baja, sin equipo, o
 * siendo jefe o corredor, nadie tenía un botón para fichar a esa persona, aunque el servidor
 * se lo permite al manager. Y tras fichar, el botón no vuelve hasta que se relee la lista.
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

const live = vi.hoisted(() => ({ refresh: () => {}, enabled: false as boolean | undefined }));
vi.mock('./useAttendanceLiveRefresh', () => ({
  useAttendanceLiveRefresh: (refresh: () => void, opts: { enabled?: boolean }) => { live.refresh = refresh; live.enabled = opts.enabled; },
}));

const person = (id: string, over: object = {}) => ({ id, picker_id: id.toUpperCase(), name: `Name ${id}`, status: 'active', role: 'picker', orchard_id: 'o1', ...over });
const crew = [
  person('m1'), // el propio manager, si estuviera en la plantilla: nadie se ficha a sí mismo
  person('tl1', { role: 'team_leader' }), person('ru1', { role: 'runner' }),
  person('p1', { team_leader_id: 'tl1' }), person('p2'),
  person('far1', { orchard_id: 'o2' }), person('far2', { orchard_id: 'o2' }),
];
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const shift = (picker_id: string, over: object = {}) => ({ id: `s-${picker_id}`, picker_id, orchard_id: 'o1', date: todayNZST(), check_in: minutesAgo(5), check_out: null, ...over });
const daily = vi.fn();
const teamList = vi.fn();

const open = (opts?: { wholeOrchard?: boolean }) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useAttendance({ id: 'm1', orchard_id: 'o1' } as never, opts), {
    wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
};
const ids = (list: { id: string }[]) => list.map(p => p.id).sort();

beforeEach(() => {
  vi.spyOn(rollCallService, 'listQueued').mockResolvedValue([]);
  vi.spyOn(rollCallService, 'listQueuedPeople').mockResolvedValue([]);
  vi.spyOn(pickerCrudRepository, 'query').mockImplementation(teamList.mockReset().mockResolvedValue([]));
  vi.spyOn(attendanceService, 'getDailyAttendance').mockImplementation(daily.mockReset().mockResolvedValue([]));
  useHarvestStore.setState({ crew, loadState: { team: 'ok' }, lastSyncAt: null } as never);
});
afterEach(() => vi.restoreAllMocks());

describe('the roll call of the whole orchard', () => {
  it('has everybody of the orchard, with or without a team, leaders and runners too', async () => {
    const { result } = open({ wholeOrchard: true });
    await waitFor(() => expect(result.current.status).toBe('ok'));
    expect(ids(result.current.mergedList)).toEqual(['p1', 'p2', 'ru1', 'tl1']);
    expect(result.current.stats).toEqual({ present: 0, absent: 4, total: 4 });
    // La lista de personas ya está en el móvil: no se pide la de un equipo
    expect(teamList).not.toHaveBeenCalled();
  });

  it('and whoever has a shift here today: lent from another orchard, or gone since', async () => {
    daily.mockResolvedValue([shift('far1'), { ...shift('gone'), picker: { name: 'Gone Today', role: 'picker', team_leader_id: null } }]);
    const { result } = open({ wholeOrchard: true });
    await waitFor(() => expect(result.current.stats.present).toBe(2));
    expect(ids(result.current.mergedList)).toEqual(['far1', 'gone', 'p1', 'p2', 'ru1', 'tl1']);
    expect(result.current.mergedList.find(p => p.id === 'far1')).toMatchObject({ isPresent: true, left: false });
    // Ya no trabaja aquí: solo se le puede fichar la salida
    expect(result.current.mergedList.find(p => p.id === 'gone')).toMatchObject({ name: 'Gone Today', isPresent: true, left: true });
  });

  it('somebody lent is checked in at this orchard, also without signal', async () => {
    const queue = { queueId: 'q1', action: 'check_in' as const, picker_id: 'far2', orchard_id: 'o1', attendance_id: 'local-1', at: new Date().toISOString() };
    const record = vi.spyOn(rollCallService, 'record').mockImplementation(async () => {
      vi.mocked(rollCallService.listQueued).mockResolvedValue([queue]);
      return { state: 'queued', attendanceId: 'local-1' };
    });
    const { result } = open({ wholeOrchard: true });
    await waitFor(() => expect(result.current.status).toBe('ok'));
    await act(async () => { await result.current.checkIn('far2'); });
    expect(record).toHaveBeenCalledWith('check_in', expect.objectContaining({ pickerId: 'far2', orchardId: 'o1' }));
    await waitFor(() => expect(result.current.mergedList.find(p => p.id === 'far2')).toMatchObject({ isPresent: true, pending: true }));
  });

  // A la vez están fichando los jefes de equipo: sin releer, el manager veía «no ha fichado»
  it('what the team leaders clock in meanwhile shows up, without reading the people again', async () => {
    const { result } = open({ wholeOrchard: true });
    await waitFor(() => expect(result.current.status).toBe('ok'));
    expect(live.enabled).toBe(true);
    daily.mockResolvedValue([shift('p1')]);
    act(() => live.refresh());
    await waitFor(() => expect(result.current.stats.present).toBe(1));
    expect(teamList).not.toHaveBeenCalled();
  });

  it('people added without signal are there, whatever their team', async () => {
    vi.mocked(rollCallService.listQueuedPeople).mockResolvedValue([person('new1', { team_leader_id: 'tl1' })] as never);
    const { result } = open({ wholeOrchard: true });
    await waitFor(() => expect(ids(result.current.mergedList)).toContain('new1'));
    expect(rollCallService.listQueuedPeople).toHaveBeenCalledWith(undefined);
  });

  it('a list of people that could not be read is not an empty orchard', async () => {
    useHarvestStore.setState({ crew: [], loadState: { team: 'failed' } } as never);
    const { result } = open({ wholeOrchard: true });
    await waitFor(() => expect(result.current.status).toBe('failed'));
  });
});

describe('after a check-in is answered', () => {
  it.each([[true], [false]])('the card changes at once, before the list is read again (whole orchard: %s)', async wholeOrchard => {
    teamList.mockResolvedValue([person('p1', { id: '11111111-1111-4111-8111-111111111111', team_leader_id: 'm1' })]);
    const id = wholeOrchard ? 'p1' : '11111111-1111-4111-8111-111111111111';
    vi.spyOn(rollCallService, 'record').mockResolvedValue({ state: 'saved', attendanceId: 'srv-1' });
    const { result } = open({ wholeOrchard });
    await waitFor(() => expect(result.current.status).toBe('ok'));
    // Con mala señal, releer la lista puede tardar medio minuto (o no llegar)
    daily.mockImplementation(() => new Promise(() => undefined));
    await act(async () => { await result.current.checkIn(id); });
    await waitFor(() => expect(result.current.mergedList.find(p => p.id === id)).toMatchObject({ isPresent: true, attendanceRecord: { id: 'srv-1' } }));
    // Guardado en el servidor: no está «esperando señal»
    expect(result.current.mergedList.find(p => p.id === id)?.pending).toBe(false);
    await act(async () => { await result.current.checkOut('srv-1'); });
    await waitFor(() => expect(result.current.mergedList.find(p => p.id === id)?.isPresent).toBe(false));
  });
});
