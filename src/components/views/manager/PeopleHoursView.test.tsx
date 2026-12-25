/**
 * Las horas de todo el huerto en la pantalla del manager. Con el jefe de equipo enfermo, a un
 * corredor, a un jefe, a quien no tiene equipo o a alguien prestado de otro huerto no los podía
 * fichar nadie desde ninguna pantalla, aunque el servidor se lo permite al manager.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attendanceService } from '@/services/attendance.service';
import { rollCallService } from '@/services/rollCall.service';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { todayNZST } from '@/utils/nzst';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'm1', role: 'manager', orchard_id: 'o1' } }) }));
vi.mock('@/hooks/useLeave', () => ({ useLeaveOnDay: () => new Map(), useMyLeaveRequests: () => ({ items: [], failed: false, refetch: vi.fn() }) }));
vi.mock('./TimesheetEditor', () => ({ default: (p: { orchardId: string; initialDate?: string; pickerIds?: string[] }) => <div data-testid="editor">{JSON.stringify(p)}</div> }));

import PeopleHoursView from './PeopleHoursView';

const person = (id: string, name: string, over: object = {}) => ({ id, picker_id: `C-${id}`, name, status: 'active', role: 'picker', orchard_id: 'o1', ...over });
const crew = [
  person('tl1', 'Bea Leader', { role: 'team_leader' }), person('ru1', 'Rob Runner', { role: 'runner' }), person('solo', 'Sam Solo'),
  person('p1', 'Ana Team', { team_leader_id: 'tl1' }), person('p2', 'Zoe Team', { team_leader_id: 'tl1' }),
  person('far', 'Lena Lent', { orchard_id: 'o2', elsewhere: { orchard_id: 'o2', orchard_name: 'North Block' } }),
];
const record = vi.fn();

const open = async (props: { initialDate?: string } = {}) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><PeopleHoursView orchardId="o1" {...props} /></QueryClientProvider>);
  if (!props.initialDate) await screen.findByTestId('roll-solo');
};
const search = (value: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } });

beforeEach(() => {
  vi.spyOn(rollCallService, 'listQueued').mockResolvedValue([]);
  vi.spyOn(rollCallService, 'listQueuedPeople').mockResolvedValue([]);
  // Un servidor que recuerda lo que guarda: tras cada fichaje se vuelve a leer la lista
  const shifts = [{ id: 's1', picker_id: 'p1', orchard_id: 'o1', date: todayNZST(), check_in: new Date(Date.now() - 3_600_000).toISOString(), check_out: null }];
  vi.spyOn(rollCallService, 'record').mockImplementation(record.mockReset().mockImplementation(async (_action: string, r: { pickerId: string }) => {
    const id = `srv-${r.pickerId}`;
    shifts.push({ ...shifts[0], id, picker_id: r.pickerId, check_in: new Date().toISOString() });
    return { state: 'saved', attendanceId: id };
  }));
  vi.spyOn(attendanceService, 'getDailyAttendance').mockImplementation(async () => [...shifts] as never);
  useHarvestStore.setState({ crew, loadState: { team: 'ok' } } as never);
});
afterEach(() => vi.restoreAllMocks());

describe('roll call of the whole orchard', () => {
  it('leaders, runners and people without a team can be checked in, at this orchard', async () => {
    await open();
    for (const [id, name] of [['tl1', 'Bea Leader'], ['ru1', 'Rob Runner'], ['solo', 'Sam Solo']]) {
      fireEvent.click(within(screen.getByTestId(`roll-${id}`)).getByRole('button', { name: `Check in ${name}` }));
      await waitFor(() => expect(record).toHaveBeenCalledWith('check_in', expect.objectContaining({ pickerId: id, orchardId: 'o1' })));
      await waitFor(() => expect(screen.getByTestId(`roll-${id}`)).toHaveTextContent('In:'));
    }
  });

  it('the team of an absent leader is one tap away, with how many are in', async () => {
    await open();
    expect(screen.queryByTestId('roll-p2')).toBeNull();
    const team = screen.getByRole('button', { name: /Team of Bea Leader/ });
    await waitFor(() => expect(team).toHaveTextContent('1 of 2 present'));
    fireEvent.click(team);
    fireEvent.click(within(screen.getByTestId('roll-p2')).getByRole('button', { name: 'Check in Zoe Team' }));
    await waitFor(() => expect(record).toHaveBeenCalledWith('check_in', expect.objectContaining({ pickerId: 'p2', orchardId: 'o1' })));
  });

  it('searching shows only who matches, whatever their team', async () => {
    await open();
    search('team');
    expect(screen.getAllByTestId(/^roll-/).map(e => e.dataset.testid)).toEqual(['roll-p1', 'roll-p2']);
    search('c-ru1');
    expect(screen.getAllByTestId(/^roll-/).map(e => e.dataset.testid)).toEqual(['roll-ru1']);
    search('nobody');
    expect(screen.getByText('No results for "nobody"')).toBeInTheDocument();
  });

  it('somebody lent from another orchard: only by their exact code or full name, and it says where they are', async () => {
    await open();
    search('lena');
    expect(screen.queryByTestId('roll-far')).toBeNull();
    search('c-FAR');
    const card = screen.getByTestId('roll-far');
    expect(card).toHaveTextContent('Working now at North Block');
    fireEvent.click(within(card).getByRole('button', { name: 'Check in Lena Lent' }));
    await waitFor(() => expect(record).toHaveBeenCalledWith('check_in', expect.objectContaining({ pickerId: 'far', orchardId: 'o1' })));
    // Ya fichada aquí, sale en su grupo sin buscarla
    search('');
    await waitFor(() => expect(screen.getByRole('button', { name: /From another orchard/ })).toHaveTextContent('1 of 1 present'));
    expect(within(screen.getByTestId('roll-far')).getByRole('button', { name: 'Check out Lena Lent' })).toBeInTheDocument();
  });

  const checkInButton = (name: string) => screen.queryByRole('button', { name: `Check in ${name}` });

  it('several taps in a row with slow answers: no button comes back before its own answer', async () => {
    const answers = new Map<string, () => void>();
    record.mockImplementation((_action: string, r: { pickerId: string }) => new Promise(done => {
      answers.set(r.pickerId, () => done({ state: 'saved', attendanceId: `srv-${r.pickerId}` }));
    }));
    await open();
    fireEvent.click(checkInButton('Sam Solo')!);
    fireEvent.click(checkInButton('Rob Runner')!);
    await waitFor(() => expect(answers.size).toBe(2));
    expect(checkInButton('Rob Runner')).toBeNull();
    expect(checkInButton('Sam Solo')).toBeNull();
    await act(async () => answers.get('ru1')!());
    expect(checkInButton('Sam Solo')).toBeNull();
  });

  it('kept on the phone without signal: the button does not come back while the phone reads its queue', async () => {
    record.mockResolvedValue({ state: 'queued', attendanceId: 'q1' });
    await open();
    let read = () => {};
    vi.mocked(rollCallService.listQueued).mockClear().mockReturnValue(new Promise(done => {
      read = () => done([{ queueId: 'x', action: 'check_in', picker_id: 'solo', orchard_id: 'o1', attendance_id: 'q1', at: new Date().toISOString() }]);
    }));
    fireEvent.click(checkInButton('Sam Solo')!);
    await waitFor(() => expect(rollCallService.listQueued).toHaveBeenCalled());
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    expect(checkInButton('Sam Solo')).toBeNull();
    await act(async () => read());
    expect(await screen.findByRole('button', { name: 'Check out Sam Solo' })).toBeInTheDocument();
  });

  it('people that could not be read are not an empty orchard', async () => {
    useHarvestStore.setState({ crew: [], loadState: { team: 'failed' } } as never);
    vi.mocked(attendanceService.getDailyAttendance).mockRejectedValue(new Error('500'));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => { render(<QueryClientProvider client={qc}><PeopleHoursView orchardId="o1" /></QueryClientProvider>); });
    expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
  });
});

describe('timesheets of the whole orchard', () => {
  it('any day, without limiting them to a team', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Timesheets' }));
    expect(JSON.parse((await screen.findByTestId('editor')).textContent ?? '')).toEqual({ orchardId: 'o1' });
  });

  it('an alert can open them on the day that has to be fixed', async () => {
    await open({ initialDate: '2026-12-01' });
    expect(JSON.parse((await screen.findByTestId('editor')).textContent ?? '')).toEqual({ orchardId: 'o1', initialDate: '2026-12-01' });
  });
});
