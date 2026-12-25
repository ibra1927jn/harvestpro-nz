/**
 * Las horas en la página del admin. Los avisos decían «pide a un admin que reabra el día» y
 * no había botón en ninguna pantalla; y un turno de quien no vino no lo podía quitar nadie:
 * se pagaba, o la semana no se cerraba.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attendanceService } from '@/services/attendance.service';
import { payrollService } from '@/services/payroll.service';
import { dayClosureRepository, type DayClosureRow } from '@/repositories/day-closure.repository';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { addDaysYMD, todayNZST } from '@/utils/nzst';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'adm', role: 'admin' } }) }));
vi.mock('@/services/audit.service', () => ({ logAudit: vi.fn() }));

import AdminTimesheetsTab from './AdminTimesheetsTab';

const DAY = addDaysYMD(todayNZST(), -3);
const shift = {
  id: 's1', picker_id: 'p1', orchard_id: 'o2', date: DAY, check_in: `${addDaysYMD(DAY, -1)}T18:00:00Z`, check_out: `${DAY}T02:00:00Z`,
  status: 'present', updated_at: '2026-01-01T00:00:00Z', picker: { id: 'p1', name: 'Wrong Name', picker_id: '101' },
};
const closure = (status: DayClosureRow['status']): DayClosureRow => ({ id: 'c1', orchard_id: 'o2', date: DAY, status, closed_by: 'm1', closed_at: null });

const list = vi.fn(), remove = vi.fn(), forDate = vi.fn(), reopen = vi.fn(), close = vi.fn(), calculate = vi.fn(), fetchGlobalData = vi.fn();

/** Abre el día pasado del huerto 2 */
const open = async () => {
  render(<AdminTimesheetsTab orchardId="o2" />);
  fireEvent.change(screen.getByLabelText('Timesheet date'), { target: { value: DAY } });
  await screen.findByText('Wrong Name');
};

beforeEach(() => {
  vi.spyOn(attendanceService, 'getAttendanceByDate').mockImplementation(list.mockReset().mockResolvedValue([shift]));
  vi.spyOn(attendanceService, 'removeShift').mockImplementation(remove.mockReset().mockResolvedValue({ removed: true, buckets: 0 }));
  vi.spyOn(dayClosureRepository, 'getForDate').mockImplementation(forDate.mockReset().mockResolvedValue(null));
  vi.spyOn(dayClosureRepository, 'reopen').mockImplementation(reopen.mockReset().mockResolvedValue(true));
  vi.spyOn(dayClosureRepository, 'close').mockImplementation(close.mockReset().mockResolvedValue(closure('closed')));
  vi.spyOn(payrollService, 'calculatePayroll').mockImplementation(calculate.mockReset().mockResolvedValue({
    picker_breakdown: [], summary: { total_buckets: 3, total_hours: 8, total_piece_rate_earnings: 19.5, total_top_up: 172.1, total_earnings: 191.6 },
    compliance: { workers_total: 1, workers_below_minimum: 1, compliance_rate: 0 },
  }));
  useHarvestStore.setState({ orchard: { id: 'o1' }, currentUser: { id: 'adm', name: 'Admin', role: 'admin' }, dayClosed: false, fetchGlobalData, crew: [] } as never);
});
afterEach(() => vi.restoreAllMocks());

describe('a closed day', () => {
  it('is reopened with a reason, and it reminds to close that same day again', async () => {
    forDate.mockResolvedValue(closure('closed'));
    await open();
    expect(forDate).toHaveBeenLastCalledWith('o2', DAY);
    // Las horas las puede corregir un admin sin reabrir; las cubetas, nadie
    expect(await screen.findByText(/Reopen it to correct its buckets/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Reopen day' }));
    const confirm = screen.getByRole('button', { name: 'Confirm reopen' });
    const reason = screen.getByPlaceholderText(/Why reopen\?/);
    fireEvent.change(reason, { target: { value: ' no ' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(reason, { target: { value: ' two people were missing ' } });
    forDate.mockResolvedValue(closure('open'));
    fireEvent.click(confirm);
    await waitFor(() => expect(reopen).toHaveBeenCalledWith('o2', DAY, 'two people were missing'));
    expect(await screen.findByText(/Close it again/)).toBeInTheDocument();

    // Se cierra ese día de ese huerto, no el de hoy del huerto abierto en la app
    fireEvent.click(screen.getByRole('button', { name: /End & Lock Day/ }));
    await waitFor(() => expect(calculate).toHaveBeenCalledWith('o2', DAY, DAY));
    const yes = await screen.findByRole('button', { name: /Confirm Closure/ });
    await waitFor(() => expect(yes).toBeEnabled(), { timeout: 3000 });
    forDate.mockResolvedValue(closure('closed'));
    await act(async () => { fireEvent.click(yes); });
    expect(close).toHaveBeenCalledWith('o2', DAY, 'adm', expect.objectContaining({ total_buckets: 3 }));
    expect(useHarvestStore.getState().dayClosed).toBe(false);
    expect(fetchGlobalData).not.toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Reopen day' })).toBeInTheDocument();
  });

  it('inside a closed pay week it is not, and it says so', async () => {
    forDate.mockResolvedValue(closure('closed'));
    reopen.mockRejectedValue({ code: 'P0001', message: 'PAY_WEEK_CLOSED: the pay week containing that day is closed. Reopen it first.' });
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Reopen day' }));
    fireEvent.change(screen.getByPlaceholderText(/Why reopen\?/), { target: { value: 'two people were missing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reopen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/pay week/i);
    expect(screen.queryByText(/Close it again/)).toBeNull();
  });

  it('a day nobody closed says nothing', async () => {
    await open();
    expect(screen.queryByRole('button', { name: /Reopen day|End & Lock Day/ })).toBeNull();
  });
});

describe('a shift of somebody who did not come', () => {
  const openRemove = async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: "Edit Wrong Name's timesheet" }));
    fireEvent.click(screen.getByRole('button', { name: 'Did not work: remove shift' }));
    return within(await screen.findByRole('dialog'));
  };

  it('is removed with a reason, and the list is read again', async () => {
    const dialog = await openRemove();
    fireEvent.click(dialog.getByRole('button', { name: 'Did not work: remove shift' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('A correction reason is required');
    expect(remove).not.toHaveBeenCalled();
    fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'checked in by mistake' } });
    list.mockResolvedValue([]);
    fireEvent.click(dialog.getByRole('button', { name: 'Did not work: remove shift' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('s1', 'checked in by mistake', { seenAt: '2026-01-01T00:00:00Z', withBuckets: false }));
    expect((await screen.findAllByText(/Wrong Name: shift removed/)).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByRole('button', { name: "Edit Wrong Name's timesheet" })).toBeNull());
  });

  it('with buckets that day it asks again before removing it', async () => {
    remove.mockResolvedValueOnce({ removed: false, buckets: 12 });
    const dialog = await openRemove();
    fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'checked in by mistake' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Did not work: remove shift' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(/Buckets.*: 12\..*somebody else’s.*Fix buckets/);
    fireEvent.click(dialog.getByRole('button', { name: 'Remove it anyway' }));
    await waitFor(() => expect(remove).toHaveBeenLastCalledWith('s1', 'checked in by mistake', expect.objectContaining({ withBuckets: true })));
  });
});

it('a team leader or a manager does not get the button to remove a shift', async () => {
  const { default: TimesheetEditor } = await import('@/components/views/manager/TimesheetEditor');
  render(<TimesheetEditor orchardId="o2" initialDate={DAY} />);
  fireEvent.click(await screen.findByRole('button', { name: "Edit Wrong Name's timesheet" }));
  expect(screen.queryByRole('button', { name: /remove shift/i })).toBeNull();
});
