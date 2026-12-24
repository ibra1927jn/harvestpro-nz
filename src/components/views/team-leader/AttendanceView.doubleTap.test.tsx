/**
 * Dos toques seguidos en el mismo sitio de la tarjeta: tras «Entrada» sale ahí «Salida», y
 * la persona quedaba fichada y salida en un segundo, sin que se viera.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Shift { id: string; check_in: string; check_out: string | null; break_start?: string | null; break_end?: string | null }
const sent = vi.hoisted(() => [] as string[]);
const server = vi.hoisted(() => ({ delay: 0, fail: '' }));
const start = vi.hoisted(() => ({ shift: null as unknown, left: false }));

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'tl1', orchard_id: 'o1' } }) }));
vi.mock('@/hooks/useLeave', () => ({ useLeaveOnDay: () => new Map(), useMyLeaveRequests: () => ({ items: [], failed: false, refetch: vi.fn() }) }));
vi.mock('@/hooks/useAttendance', () => ({
  useAttendance: () => {
    const [shift, setShift] = React.useState<Shift | null>(start.shift as Shift | null);
    const send = (action: string, next: (now: string) => Partial<Shift>) => async () => {
      sent.push(action);
      await new Promise(r => setTimeout(r, server.delay));
      if (server.fail) throw new Error(server.fail);
      setShift(s => ({ id: 's1', check_in: '', check_out: null, ...s, ...next(new Date().toISOString()) }));
      return { state: 'saved', attendanceId: 's1' };
    };
    const isPresent = !!shift && !shift.check_out;
    return {
      loading: false, processing: null, status: 'ok', queuedCount: 0, clockSkewMinutes: 0, refresh: vi.fn(),
      mergedList: [{ id: 'p1', name: 'Ana', attendanceRecord: shift ?? undefined, isPresent, left: start.left, onBreak: isPresent && !!shift?.break_start && !shift?.break_end }],
      stats: { present: 0, absent: 0, total: 1 },
      checkIn: send('check_in', now => ({ check_in: now, check_out: null })),
      checkOut: send('check_out', now => ({ check_out: now })),
      startBreak: send('break_start', now => ({ break_start: now })),
      endBreak: send('break_end', now => ({ break_end: now })),
    };
  },
}));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import AttendanceView from './AttendanceView';

const wait = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
/** Toca el botón que esté ahora en ese sitio (el de más a la derecha, o el del descanso) */
const tap = async (name: RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
const NOW = Date.parse('2026-12-09T18:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  sent.length = 0;
  Object.assign(server, { delay: 0, fail: '' });
  Object.assign(start, { shift: null, left: false });
  vi.spyOn(window, 'confirm').mockReturnValue(false);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('roll call: a second tap on the same spot', () => {
  it.each([[0, 350], [0, 700], [120, 700], [1500, 1900], [1500, 3200]])('server %i ms, tap %i ms later: only the check-in', async (delay, gap) => {
    server.delay = delay;
    render(<AttendanceView />);
    await tap(/Check in Ana/);
    await wait(gap);
    await tap(/Check (in|out) Ana/);
    await wait(3000);
    expect(sent.filter(a => a !== 'check_in')).toEqual([]);
    expect(window.confirm).not.toHaveBeenCalled();
  });

  it('after End break, the button that takes its place does nothing for a moment', async () => {
    start.shift = { id: 's1', check_in: hoursAgo(4), check_out: null, break_start: hoursAgo(0.5) };
    render(<AttendanceView />);
    await tap(/End break/);
    await wait(700);
    await tap(/Check out Ana/);
    expect(sent).toEqual(['break_end']);
    await wait(2000);
    await tap(/Check out Ana/); // ya a propósito
    expect(sent).toEqual(['break_end', 'check_out']);
  });

  it('checking out minutes after checking in asks first; hours later it does not', async () => {
    start.shift = { id: 's1', check_in: hoursAgo(0.05), check_out: null };
    const { unmount } = render(<AttendanceView />);
    await tap(/Check out Ana/);
    expect(window.confirm).toHaveBeenCalledWith('Ana checked in 3 min ago. Check out now?');
    expect(sent).toEqual([]);
    vi.mocked(window.confirm).mockReturnValue(true);
    await tap(/Check out Ana/);
    expect(sent).toEqual(['check_out']);
    unmount();
    vi.mocked(window.confirm).mockClear();
    start.shift = { id: 's1', check_in: hoursAgo(8), check_out: null };
    render(<AttendanceView />);
    await tap(/Check out Ana/);
    expect(window.confirm).not.toHaveBeenCalled();
    expect(sent).toHaveLength(2);
  });

  it('the card shows the time out', () => {
    start.shift = { id: 's1', check_in: hoursAgo(8), check_out: hoursAgo(0) };
    render(<AttendanceView />);
    expect(screen.getByTestId('roll-p1')).toHaveTextContent('In: 23:00 · Out: 07:00');
  });
});

it('somebody who no longer works here can only be checked out', async () => {
  start.left = true;
  start.shift = { id: 's1', check_in: hoursAgo(3), check_out: null };
  render(<AttendanceView />);
  await tap(/Check out Ana/);
  expect(sent).toEqual(['check_out']);
  await wait(3000);
  expect(screen.queryByRole('button', { name: /Check in Ana/ })).toBeNull();
});

it.each([
  ['SHIFT_NOT_FOUND: this check-in was not found (it may have been deleted).', /^Ana: This check-in no longer exists/],
  ['PERSON_LEFT: this person had already left on that day. Ask HR to bring them back first.', /^Ana: No longer works here/],
])('a server refusal is said in the words of the app: %s', async (fail, words) => {
  server.fail = fail;
  start.shift = { id: 's1', check_in: hoursAgo(3), check_out: null };
  render(<AttendanceView />);
  await tap(/Check out Ana/);
  await wait(10);
  expect(screen.getByText(words)).toBeInTheDocument();
  expect(screen.queryByText(/[A-Z]+_[A-Z]+/)).toBeNull();
});
