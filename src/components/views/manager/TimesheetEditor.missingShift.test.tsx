/**
 * Un turno que nadie fichó no se podía añadir desde ninguna pantalla, y con cubetas ese
 * día no dejaba cerrar la semana de pago de toda la empresa (undo-3). Y un motivo de
 * menos de 5 letras acababa en «Request failed. Check parameters and try again.».
 */
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const api = vi.hoisted(() => ({
    byDate: vi.fn(), correct: vi.fn(), batch: vi.fn(), addShift: vi.fn(), people: vi.fn(), toast: vi.fn(),
}));
vi.mock('@/services/attendance.service', () => ({
    attendanceService: { getAttendanceByDate: api.byDate, correctAttendance: api.correct, correctAttendanceBatch: api.batch, addShift: api.addShift },
}));
vi.mock('@/repositories/picker-crud.repository', () => ({ pickerCrudRepository: { listForShift: api.people } }));
vi.mock('@/hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: true }) }));
vi.mock('@/utils/nzst', async importOriginal => ({
    ...(await importOriginal<typeof import('@/utils/nzst')>()),
    todayNZST: () => '2026-03-10',
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'm1', role: 'manager' } }) }));
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ toast: null, showToast: api.toast, hideToast: vi.fn() }) }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import TimesheetEditor from './TimesheetEditor';
import { useHarvestStore } from '@/stores/useHarvestStore';

const shift = (id: string, name: string, code = id) => ({
    id, date: '2026-03-09', picker_id: `p-${id}`, picker: { name, picker_id: code }, status: 'completed', corrected_at: null,
    check_in: '2026-03-09T07:00:00+13:00', check_out: '2026-03-09T10:00:00+13:00',
});
const person = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
    id, name, picker_id: id.toUpperCase(), role: 'picker', team_leader_id: 'tl1', orchard_id: 'o1', status: 'active', archived_at: null, ...extra,
});
const PEOPLE = [
    person('p-ana', 'Ana Vega'),
    person('p-solo', 'Beto Sin Equipo', { team_leader_id: null }),
    person('tl1', 'Carla Jefa', { role: 'team_leader', team_leader_id: null }),
    person('r1', 'Dani Runner', { role: 'runner', team_leader_id: null }),
    person('p-left', 'Eva Baja', { status: 'archived', archived_at: '2026-03-09T05:00:00Z' }),
];

const pickDay = (day: string) => fireEvent.change(screen.getByLabelText('Timesheet date'), { target: { value: day } });
const open = async (props: { pickerIds?: string[] } = {}) => {
    render(<TimesheetEditor orchardId="o1" {...props} />);
    pickDay('2026-03-09');
    await screen.findByText('Alice');
    fireEvent.click(screen.getByRole('button', { name: 'Add missing shift' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add missing shift' });
    await within(dialog).findByText('Ana Vega');
    return dialog;
};
const choose = (dialog: HTMLElement, name: string) => fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(name) }));
const type = (dialog: HTMLElement, label: string, value: string) =>
    fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
const save = async (dialog: HTMLElement) => { await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })); }); };

beforeEach(() => {
    vi.clearAllMocks();
    api.byDate.mockResolvedValue([shift('a', 'Alice')]);
    api.people.mockResolvedValue(PEOPLE);
    api.addShift.mockResolvedValue({ id: 'new', already_added: false, hours_worked: 7.5 });
    useHarvestStore.setState({ loadState: { team: 'ok' }, attendanceChangedAt: 0, crew: [] });
});

describe('add a shift nobody recorded', () => {
    it('offers everybody of the orchard: without a team, team leaders, runners and who left since', async () => {
        const dialog = await open();
        expect(api.people).toHaveBeenCalledWith('o1', '2026-03-09');
        for (const p of PEOPLE) expect(within(dialog).getByText(p.name)).toBeInTheDocument();
    });

    it('saves the times of that day with the reason, says so and reads the list again', async () => {
        const dialog = await open();
        choose(dialog, 'Dani Runner');
        type(dialog, 'Check-in time', '07:00');
        type(dialog, 'Check-out time', '15:00');
        type(dialog, 'Break start time', '12:00');
        type(dialog, 'Reason for correction *', 'Missed in the roll call');
        await save(dialog);
        // 9 de marzo: verano en NZ (+13)
        expect(api.addShift).toHaveBeenCalledWith(expect.objectContaining({
            pickerId: 'r1', orchardId: 'o1', clientId: expect.stringMatching(/^[0-9a-f-]{36}$/),
            check_in: '2026-03-08T18:00:00.000Z', check_out: '2026-03-09T02:00:00.000Z', break_start: '2026-03-08T23:00:00.000Z',
        }), 'Missed in the roll call');
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(screen.getByText(/Dani Runner: shift added/)).toBeInTheDocument();
        expect(api.byDate).toHaveBeenCalledTimes(3); // hoy, el día 9 y otra vez el 9
    });

    it('a team leader only sees their own team', async () => {
        const dialog = await open({ pickerIds: ['p-a', 'p-ana'] });
        expect(within(dialog).getByText('Ana Vega')).toBeInTheDocument();
        expect(within(dialog).queryByText('Dani Runner')).toBeNull();
        expect(within(dialog).queryByText('Beto Sin Equipo')).toBeNull();
    });

    it('finds a person by name or code', async () => {
        const dialog = await open();
        type(dialog, 'Search by name or ID...', 'r1');
        expect(within(dialog).getByText('Dani Runner')).toBeInTheDocument();
        expect(within(dialog).queryByText('Ana Vega')).toBeNull();
    });

    it('a person of another orchard appears only with the exact code or the full name', async () => {
        useHarvestStore.setState({ crew: [{ id: 'x1', name: 'Sione Tau', picker_id: 'P203011', orchard_id: 'o2', status: 'active' }] as never });
        const dialog = await open();
        for (const part of ['Sione', 'P2030']) {
            type(dialog, 'Search by name or ID...', part);
            expect(within(dialog).queryByText('Sione Tau')).toBeNull();
        }
        for (const exact of ['p203011', 'sione tau']) {
            type(dialog, 'Search by name or ID...', exact);
            expect(within(dialog).getByText('Sione Tau')).toBeInTheDocument();
        }
        expect(within(dialog).getByText('From another orchard')).toBeInTheDocument();
    });

    it('missing data, a short reason or a check-out before the check-in are explained and not sent', async () => {
        const dialog = await open();
        await save(dialog);
        expect(within(dialog).getByRole('alert')).toHaveTextContent('Choose the person');
        choose(dialog, 'Ana Vega');
        type(dialog, 'Check-in time', '07:00');
        type(dialog, 'Check-out time', '15:00');
        type(dialog, 'Reason for correction *', 'sick ');
        await save(dialog);
        expect(within(dialog).getByRole('alert')).toHaveTextContent('at least 5');
        type(dialog, 'Reason for correction *', 'Was missed');
        type(dialog, 'Check-out time', '07:00');
        await save(dialog);
        expect(within(dialog).getByRole('alert')).toHaveTextContent('The check-out must be after the check-in.');
        expect(api.addShift).not.toHaveBeenCalled();
    });

    it('a refusal keeps the form open and says why; sent again it is the same shift, and changed it is another', async () => {
        api.addShift.mockRejectedValueOnce(new Error('Network error: the server could not be reached'))
            .mockRejectedValueOnce(new Error('SHIFT_OVERLAP: this person already has a shift at that time'));
        const dialog = await open();
        choose(dialog, 'Ana Vega');
        type(dialog, 'Check-in time', '07:00');
        type(dialog, 'Check-out time', '15:00');
        type(dialog, 'Reason for correction *', 'Was missed');
        await save(dialog);
        expect(within(dialog).getByRole('alert')).toHaveTextContent('No connection');
        await save(dialog);
        expect(within(dialog).getByRole('alert')).toHaveTextContent('already has a shift at that time');
        type(dialog, 'Check-out time', '16:00');
        await save(dialog);
        const ids = api.addShift.mock.calls.map(c => (c[0] as { clientId: string }).clientId);
        expect(ids[1]).toBe(ids[0]);
        expect(ids[2]).not.toBe(ids[0]);
    });
});

describe('a reason of fewer than 5 characters', () => {
    it('is explained before sending one correction', async () => {
        render(<TimesheetEditor orchardId="o1" />);
        fireEvent.click(await screen.findByLabelText("Edit Alice's timesheet"));
        fireEvent.change(screen.getByPlaceholderText('Reason for correction *'), { target: { value: 'sick' } });
        await act(async () => { fireEvent.click(screen.getByLabelText('Save correction')); });
        expect(api.toast).toHaveBeenCalledWith(expect.stringContaining('at least 5'), 'warning');
        expect(api.correct).not.toHaveBeenCalled();
    });

    it('is explained before sending a batch', async () => {
        render(<TimesheetEditor orchardId="o1" />);
        fireEvent.click(await screen.findByLabelText("Select Alice's timesheet"));
        fireEvent.change(screen.getByLabelText('Check-Out'), { target: { value: '09:30' } });
        fireEvent.change(screen.getByPlaceholderText('Reason for all corrections *'), { target: { value: 'sick' } });
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Apply to 1' })); });
        expect(api.toast).toHaveBeenCalledWith(expect.stringContaining('at least 5'), 'warning');
        expect(api.batch).not.toHaveBeenCalled();
    });
});

describe('a whole orchard on one day', () => {
    it('with many people there is a search by name or code, and it does not lose what was selected', async () => {
        api.byDate.mockResolvedValue([...Array(60)].map((_, i) => shift(`n${i}`, `Person ${i}`, `P${1000 + i}`)));
        render(<TimesheetEditor orchardId="o1" />);
        await screen.findByText('Person 7');
        fireEvent.click(screen.getByLabelText("Select Person 7's timesheet"));
        fireEvent.change(screen.getByLabelText('Search by name or ID...'), { target: { value: 'p1042' } });
        expect(screen.getByText('Person 42')).toBeInTheDocument();
        expect(screen.queryByText('Person 7')).toBeNull();
        expect(screen.getByText('1 selected')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('Search by name or ID...'), { target: { value: 'zzz' } });
        expect(screen.getByText('No results for "zzz"')).toBeInTheDocument();
    });

    it('with a few people there is no search box', async () => {
        render(<TimesheetEditor orchardId="o1" />);
        await screen.findByText('Alice');
        expect(screen.queryByLabelText('Search by name or ID...')).toBeNull();
    });
});
