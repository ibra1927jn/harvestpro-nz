/**
 * Pantalla de Nómina → fichajes: Aprobar y Rechazar (decisión del dueño:
 * payroll_admin aprueba y rechaza). Se simula solo la llamada a la Edge
 * Function; el servicio de nómina es el real.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@/repositories/edge-functions.repository', () => ({
  edgeFunctionsRepository: { invoke },
}));
vi.mock('@/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { payrollService } from '@/services/payroll.service';
import type { WeekTimesheet } from '@/services/payroll.service';
import { TimesheetsTab } from './TimesheetsTab';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { noteSavedCopies } from '@/services/savedCopy';

/** El service worker contestó esta tabla con su copia, sin llegar al servidor */
const servedFromCopy = (table: string) => noteSavedCopies(async () => new Response('[]', { headers: { 'x-hp-stored-at': '1000' } }))(`https://x.supabase.co/rest/v1/${table}`);
const servedByServer = (table: string) => noteSavedCopies(async () => new Response('[]'))(`https://x.supabase.co/rest/v1/${table}`);

function entry(over: Partial<WeekTimesheet>): WeekTimesheet {
  return {
    id: 'att-1',
    picker_id: 'p1',
    picker_name: 'Aroha',
    date: '2026-10-14',
    check_in: '2026-10-13T19:00:00Z',
    check_out: '2026-10-14T03:00:00Z',
    hours_worked: 7.5,
    verified_by: null,
    is_verified: false,
    orchard_id: 'o1',
    updated_at: '2026-10-14T03:00:00.000Z',
    review_issue: 'not_approved',
    ...over,
  };
}

/** La pestaña con la semana del 12 al 18 de octubre y la nómina leída (sin nada que añadir) */
const reload = vi.fn();
const tab = (props: Partial<React.ComponentProps<typeof TimesheetsTab>> = {}) => (
  <TimesheetsTab week={{ start: '2026-10-12', end: '2026-10-18' }} orchardId="o1" orchardOnly payroll={{ status: 'ok', pickers: [], reload }} {...props} />
);

function pendingCard(name: string): HTMLElement {
  const heading = screen.getByRole('heading', { name: 'Pending Approval' });
  const section = heading.closest('div.rounded-3xl') as HTMLElement;
  return within(section).getByText(name).closest('[data-testid^="ts-row-"]') as HTMLElement;
}

describe('TimesheetsTab (Payroll screen)', () => {
  beforeEach(() => {
    invoke.mockReset();
    vi.spyOn(payrollService, 'fetchWeekTimesheets').mockResolvedValue([
      entry({ id: 'att-1', picker_name: 'Aroha' }),
      entry({ id: 'att-2', picker_name: 'Mere' }),
      // Rechazada antes: no está pendiente, sale en "Rejected" con su motivo
      entry({ id: 'att-3', picker_name: 'Tama', is_rejected: true, rejection_reason: 'Check-out missing', review_issue: 'rejected' }),
    ]);
  });

  it('lists only unreviewed timesheets as pending; rejected ones apart with the reason', async () => {
    render(tab());
    expect(await screen.findByText('2 Pending')).toBeDefined();
    expect(within(pendingCard('Aroha')).getByRole('button', { name: /Approve/ })).toBeDefined();
    expect(screen.getByText('Check-out missing')).toBeDefined();
    expect(screen.getByRole('heading', { name: /Rejected/ }).textContent).toContain('(1)');
  });

  it('timesheets from the copy of the service worker are shown as the last ones loaded', async () => {
    await servedFromCopy('daily_attendance');
    render(tab());
    expect(await screen.findByText('2 Pending')).toBeDefined();
    expect(screen.getByTestId('saved-copy')).toBeDefined();
    await servedByServer('daily_attendance');
  });

  it('a company with no orchard yet has nothing to read: it is not a failure', () => {
    useHarvestStore.setState({ loadState: { team: 'ok' } });
    render(tab({ orchardId: undefined }));
    expect(screen.queryByTestId('could-not-load')).toBeNull();
  });

  it('timesheets that cannot be read are not "All timesheets approved"; Retry reads them', async () => {
    vi.spyOn(payrollService, 'fetchWeekTimesheets').mockRejectedValueOnce(new Error('500')).mockResolvedValue([entry({})]);
    render(tab());
    expect(await screen.findByTestId('could-not-load')).toBeDefined();
    expect(screen.queryByText('All timesheets approved')).toBeNull();
    expect(screen.queryByText('0 Pending')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    expect(await screen.findByText('1 Pending')).toBeDefined();
  });

  it('without knowing the orchard yet it does not say everything is approved', () => {
    render(tab({ orchardId: undefined }));
    expect(screen.queryByText('All timesheets approved')).toBeNull();
  });

  it('Reject asks for a reason, sends it to the server and moves the row to Rejected', async () => {
    invoke.mockResolvedValue({ data: { success: true, attendance_id: 'att-1', updated_at: '2026-10-14T04:00:00Z' }, error: null });
    render(tab());
    await screen.findByText('2 Pending');

    fireEvent.click(within(pendingCard('Aroha')).getByRole('button', { name: /Reject/ }));
    // Sin motivo (o con menos de 3 caracteres) no se puede rechazar
    const confirm = within(pendingCard('Aroha')).getByRole('button', { name: 'Reject' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason for rejection'), { target: { value: 'no' } });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    expect(invoke).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Reason for rejection'), { target: { value: '  Break time missing  ' } });
    fireEvent.click(confirm);

    await screen.findByText('Timesheet rejected for Aroha');
    expect(invoke).toHaveBeenCalledWith('approve-timesheet', {
      attendance_id: 'att-1',
      decision: 'reject',
      current_updated_at: '2026-10-14T03:00:00.000Z',
      reason: 'Break time missing',
    });
    expect(screen.getByText('Break time missing')).toBeDefined();
    expect(screen.getByText('1 Pending')).toBeDefined();
    expect(screen.getByRole('heading', { name: /Rejected/ }).textContent).toContain('(2)');
  });

  it('Approve asks the server and moves the row to Approved', async () => {
    invoke.mockResolvedValue({ data: { success: true, attendance_id: 'att-2', updated_at: '2026-10-14T04:00:00Z' }, error: null });
    render(tab());
    await screen.findByText('2 Pending');

    fireEvent.click(within(pendingCard('Mere')).getByRole('button', { name: /Approve/ }));

    await screen.findByText('Timesheet approved for Mere');
    const [fn, body] = invoke.mock.calls[0];
    expect(fn).toBe('approve-timesheet');
    expect(body).toMatchObject({ attendance_id: 'att-2', current_updated_at: '2026-10-14T03:00:00.000Z' });
    expect(body).not.toHaveProperty('decision', 'reject');
    expect(screen.getByText('1 Pending')).toBeDefined();
    expect(screen.getByRole('heading', { name: /Approved/ }).textContent).toContain('(1)');
  });

  it('a closed pay week says so and leaves the timesheet pending', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'PAY_WEEK_CLOSED: the pay week of this timesheet is closed.' } });
    render(tab());
    await screen.findByText('2 Pending');

    fireEvent.click(within(pendingCard('Aroha')).getByRole('button', { name: /Reject/ }));
    fireEvent.change(screen.getByLabelText('Reason for rejection'), { target: { value: 'Wrong hours' } });
    fireEvent.click(within(pendingCard('Aroha')).getByRole('button', { name: 'Reject' }));

    await screen.findByText("This pay week is closed. Reopen it to change Aroha's timesheet");
    await waitFor(() => expect(screen.getByText('2 Pending')).toBeDefined());
  });

  it('a week that payroll is closing right now: says to try again, one by one and in batch', async () => {
    const closing = 'Payroll is closing this pay week. Try again in a minute.';
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    invoke.mockResolvedValueOnce({ data: null, error: { message: 'PAY_WEEK_CLOSING: payroll is closing this pay week right now. (503)' } });
    render(tab());
    await screen.findByText('2 Pending');
    fireEvent.click(within(pendingCard('Aroha')).getByRole('button', { name: /Approve/ }));
    await screen.findByText(closing);

    invoke.mockResolvedValueOnce({ data: { success: true, approved: 1, results: [
      { attendance_id: 'att-2', status: 'approved', updated_at: 'y' },
      { attendance_id: 'att-1', status: 'error', reason: 'PAY_WEEK_CLOSING: payroll is closing this pay week right now.' },
    ] }, error: null });
    fireEvent.click(screen.getByRole('button', { name: /Approve all/ }));
    await screen.findByText(`Timesheets that could not be approved: 1. ${closing}`);
    expect(screen.getByText('1 Pending')).toBeDefined();
    confirmSpy.mockRestore();
  });

  it('hours changed since the list was loaded: says so and shows the new ones, one by one and in batch', async () => {
    const changed = 'Someone changed this timesheet meanwhile. Check it and try again.';
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fetchTimesheets = vi.mocked(payrollService.fetchWeekTimesheets);
    fetchTimesheets.mockClear();
    invoke.mockResolvedValueOnce({ data: null, error: { message: 'Timesheet has been modified since you loaded it. Please refresh and try again.' } });
    render(tab());
    await screen.findByText('2 Pending');
    // Sin recargar, volver a pulsar mandaba siempre la misma versión vieja
    fetchTimesheets.mockResolvedValue([entry({ id: 'att-1', picker_name: 'Aroha', updated_at: 'v2' }), entry({ id: 'att-2', picker_name: 'Mere' })]);
    fireEvent.click(within(pendingCard('Aroha')).getByRole('button', { name: /Approve/ }));
    await screen.findByText(changed);
    await waitFor(() => expect(fetchTimesheets).toHaveBeenCalledTimes(2));

    invoke.mockResolvedValueOnce({ data: { success: true, approved: 1, results: [
      { attendance_id: 'att-2', status: 'approved', updated_at: 'y' },
      { attendance_id: 'att-1', status: 'conflict', reason: 'MODIFIED_SINCE_LOADED' },
    ] }, error: null });
    fireEvent.click(screen.getByRole('button', { name: /Approve all/ }));
    await screen.findByText(`Timesheets that could not be approved: 1. ${changed}`);
    expect((invoke.mock.calls.at(-1)![1] as { items: { current_updated_at: string }[] }).items[0].current_updated_at).toBe('v2');
    await waitFor(() => expect(fetchTimesheets).toHaveBeenCalledTimes(3));
    confirmSpy.mockRestore();
  });

  it('an open shift (no check-out) cannot be approved and says why; Approve all skips it and says so', async () => {
    vi.spyOn(payrollService, 'fetchWeekTimesheets').mockResolvedValue([
      entry({ id: 'att-1', picker_name: 'Aroha' }),
      entry({ id: 'att-2', picker_name: 'Mere' }),
      entry({ id: 'att-4', picker_name: 'Open Ana', check_out: null }),
    ]);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    invoke.mockResolvedValue({
      data: { success: true, approved: 2, results: [
        { attendance_id: 'att-1', status: 'approved', updated_at: 'x' },
        { attendance_id: 'att-2', status: 'approved', updated_at: 'y' },
      ] },
      error: null,
    });
    render(tab());
    await screen.findByText('3 Pending');

    const approveOpen = within(pendingCard('Open Ana')).getByRole('button', { name: /Approve/ }) as HTMLButtonElement;
    expect(approveOpen.disabled).toBe(true);
    expect(within(pendingCard('Open Ana')).getByText(/Open shift \(no check-out yet\)/)).toBeDefined();
    expect(screen.getByText('1 skipped (open, or over 14 h and not corrected)')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Approve all (2)' }));
    await screen.findByText('Timesheets approved: 2 · 1 skipped (open, or over 14 h and not corrected)');
    expect(confirmSpy.mock.calls[0][0]).toContain('1 skipped (open');
    const [, body] = invoke.mock.calls[0];
    expect(body.items.map((i: { attendance_id: string }) => i.attendance_id)).toEqual(['att-1', 'att-2']);
    confirmSpy.mockRestore();
  });

  it('a shift over 14 h not corrected cannot be approved, says why and Approve all skips it', async () => {
    vi.spyOn(payrollService, 'fetchWeekTimesheets').mockResolvedValue([
      entry({ id: 'att-1', picker_name: 'Aroha' }),
      entry({ id: 'att-2', picker_name: 'Mere' }),
      entry({ id: 'att-5', picker_name: 'Long Tui', long_shift: true, requires_review: true, review_issue: 'needs_correction' }),
    ]);
    render(tab());
    await screen.findByText('3 Pending');
    const approveLong = within(pendingCard('Long Tui')).getByRole('button', { name: /Approve/ }) as HTMLButtonElement;
    expect(approveLong.disabled).toBe(true);
    expect(within(pendingCard('Long Tui')).getByTestId('ts-long-shift').textContent).toContain('only 14 h are paid');
    expect(screen.getByRole('button', { name: 'Approve all (2)' })).toBeDefined();
  });

  it('a break without a recorded end is pointed out, and can still be approved', async () => {
    vi.spyOn(payrollService, 'fetchWeekTimesheets').mockResolvedValue([
      entry({ id: 'att-1', picker_name: 'Aroha' }),
      entry({ id: 'att-6', picker_name: 'Rewi', break_unfinished: true, requires_review: true }),
    ]);
    render(tab());
    await screen.findByText('2 Pending');
    expect(within(pendingCard('Rewi')).getByTestId('ts-break-unfinished').textContent).toContain('30 min');
    expect(within(pendingCard('Aroha')).queryByTestId('ts-break-unfinished')).toBeNull();
    expect((within(pendingCard('Rewi')).getByRole('button', { name: /Approve/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('error toasts show an error icon (not the success tick)', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'boom' } });
    render(tab());
    await screen.findByText('2 Pending');
    fireEvent.click(within(pendingCard('Mere')).getByRole('button', { name: /Approve/ }));
    const msg = await screen.findByText('Failed to approve timesheet for Mere');
    expect(msg.parentElement?.textContent).toContain('error');
    expect(msg.parentElement?.textContent).not.toContain('check_circle');
  });

  describe('the whole pay week', () => {
    it('Approve all takes only what the filters show, and "all approved" is the whole week', async () => {
      vi.spyOn(payrollService, 'fetchWeekTimesheets').mockResolvedValue([
        entry({ id: 'a1', picker_name: 'Aroha', date: '2026-10-13' }),
        entry({ id: 'a2', picker_name: 'Mere', date: '2026-10-13' }),
        entry({ id: 'a3', picker_name: 'Aroha', date: '2026-10-14' }),
      ]);
      const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
      invoke.mockResolvedValue({ data: { success: true, approved: 2, results: ['a1', 'a2'].map(attendance_id => ({ attendance_id, status: 'approved' })) }, error: null });
      render(tab());
      await screen.findByText('3 Pending');
      expect(screen.getByRole('option', { name: 'Tue 13 (2)' })).toBeDefined();

      fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-10-13' } });
      expect(screen.getByText('2 Pending')).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Approve all (2)' }));
      await screen.findByText('Timesheets approved: 2');
      expect((invoke.mock.calls[0][1] as { items: { attendance_id: string }[] }).items.map(i => i.attendance_id)).toEqual(['a1', 'a2']);
      // El día elegido está aprobado; la semana no
      expect(screen.queryByText('All timesheets approved')).toBeNull();
      fireEvent.change(screen.getByLabelText('Day'), { target: { value: '' } });
      expect(within(pendingCard('Aroha')).getByText(/Wed, 14 Oct/)).toBeDefined();
      confirmSpy.mockRestore();
    });

    it('120 people: 50 at a time, and finding one by name without accents', async () => {
      vi.spyOn(payrollService, 'fetchWeekTimesheets').mockResolvedValue(
        Array.from({ length: 120 }, (_, i) => entry({ id: `a${i}`, picker_id: `p${i}`, picker_name: i === 7 ? 'José Pérez' : `Picker ${String(i).padStart(3, '0')}` })));
      render(tab());
      await screen.findByText('120 Pending');
      expect(screen.getAllByTestId(/^ts-row-/)).toHaveLength(50);
      fireEvent.click(screen.getByRole('button', { name: 'Show more (50 of 120)' }));
      expect(screen.getAllByTestId(/^ts-row-/)).toHaveLength(100);
      fireEvent.change(screen.getByLabelText('Search by name...'), { target: { value: 'jose perez' } });
      expect(screen.getAllByTestId(/^ts-row-/)).toHaveLength(1);
      expect(screen.getByText('José Pérez')).toBeDefined();
    });

    it('a rejected shift whose hours were right after all can be approved here', async () => {
      vi.spyOn(payrollService, 'fetchWeekTimesheets').mockResolvedValue([
        entry({ id: 'att-3', picker_name: 'Tama', is_rejected: true, rejection_reason: 'Check-out missing', review_issue: 'rejected' }),
      ]);
      invoke.mockResolvedValue({ data: { success: true, attendance_id: 'att-3', updated_at: 'z' }, error: null });
      render(tab());
      const rejected = (await screen.findByText('Tama')).closest('[data-testid^="ts-row-"]') as HTMLElement;
      expect(screen.queryByText('All timesheets approved')).toBeNull();
      expect(within(rejected).queryByRole('button', { name: /Reject/ })).toBeNull();
      fireEvent.click(within(rejected).getByRole('button', { name: /Approve/ }));
      expect(await screen.findByText('All timesheets approved')).toBeDefined();
    });

    it('without the pay calculation nobody knows if a shift is missing: it does not say all is approved', async () => {
      vi.spyOn(payrollService, 'fetchWeekTimesheets').mockResolvedValue([entry({ is_verified: true, review_issue: null })]);
      const failed = { status: 'failed', pickers: [], reload };
      const { rerender } = render(tab({ payroll: failed }));
      fireEvent.click(await screen.findByRole('button', { name: /Retry/ }));
      expect(reload).toHaveBeenCalled();
      expect(screen.queryByText('All timesheets approved')).toBeNull();
      rerender(tab());
      expect(await screen.findByText('All timesheets approved')).toBeDefined();
    });

    it('two quick taps on Approve send one decision', async () => {
      let answer!: (v: unknown) => void;
      invoke.mockReturnValue(new Promise(resolve => { answer = resolve; }));
      render(tab());
      await screen.findByText('2 Pending');
      const button = within(pendingCard('Mere')).getByRole('button', { name: /Approve/ });
      fireEvent.click(button);
      fireEvent.click(button);
      expect(invoke).toHaveBeenCalledTimes(1);
      answer({ data: { success: true, attendance_id: 'att-2', updated_at: 'z' }, error: null });
      expect(await screen.findByText('1 Pending')).toBeDefined();
    });
  });
});
