/**
 * «Corregir cubetas»: ver las de una persona en un día, pasarlas a quien las recogió,
 * quitarlas de la paga o devolverlas, siempre con motivo y sin cambiar nada en silencio.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const repo = vi.hoisted(() => ({ peopleOfDay: vi.fn(), bucketsOf: vi.fn(), correct: vi.fn() }));
vi.mock('@/repositories/bucket-corrections.repository', () => ({ bucketCorrectionsRepository: repo }));
const getForDate = vi.hoisted(() => vi.fn());
vi.mock('@/repositories/day-closure.repository', () => ({ dayClosureRepository: { getForDate } }));
const store = vi.hoisted(() => ({ orchard: { id: 'o1' } as { id: string } | null, fetchGlobalData: vi.fn(async () => undefined) }));
vi.mock('@/stores/useHarvestStore', () => ({ useHarvestStore: { getState: () => store } }));
vi.mock('@/utils/nzst', async importOriginal => ({ ...(await importOriginal<typeof import('@/utils/nzst')>()), todayNZST: () => '2026-12-24' }));

import { queryClient, queryKeys } from '@/config/queryClient';
import BucketFixView from './BucketFixView';

const ana = { picker_id: 'ana', name: 'Ana Silva', code: 'P-001', buckets: 3, taken_out: 1 };
const ben = { picker_id: 'ben', name: 'Ben Hale', code: 'P-002', buckets: 0, taken_out: 0 };
const bucket = (id: string, hhmmss: string, over = {}) => ({
    id, scanned_at: new Date(`2026-12-24T${hhmmss}+13:00`).toISOString(), row_number: 7, variety: 'Lapins', quality_grade: 'A',
    scanned_by_name: 'Rita Runner', taken_out: false, change: null, change_from: null, change_reason: null, change_by: null, ...over,
});

beforeEach(() => {
    vi.clearAllMocks();
    store.orchard = { id: 'o1' };
    repo.peopleOfDay.mockResolvedValue([ana, ben]);
    repo.bucketsOf.mockResolvedValue([
        bucket('b1', '08:00:01'),
        bucket('b2', '10:30:00'),
        bucket('b3', '10:40:00', { change: 'reassign', change_from: 'Cleo Diaz', change_reason: 'Swapped stickers' }),
        bucket('b4', '10:50:00', { taken_out: true, change: 'remove', change_reason: 'Scanned twice', change_by: 'boss@example.test' }),
    ]);
    repo.correct.mockImplementation(async (c: { bucketIds: string[] }) => c.bucketIds.length);
    getForDate.mockResolvedValue(null);
});

const openAna = async () => {
    const user = userEvent.setup();
    render(<BucketFixView orchardId="o1" />);
    await user.click(await screen.findByRole('button', { name: /Ana Silva/ }));
    await screen.findByText(/08:00:01/);
    return user;
};
const row = (time: string) => screen.getByText(new RegExp(time)).closest('li') as HTMLElement;

describe('BucketFixView', () => {
    it('starts with the people who have buckets that day, and finds anybody by name or code', async () => {
        const user = userEvent.setup();
        render(<BucketFixView orchardId="o1" />);
        expect(await screen.findByRole('button', { name: /Ana Silva.*P-001/ })).toBeInTheDocument();
        expect(repo.peopleOfDay).toHaveBeenCalledWith('o1', '2026-12-24');
        expect(screen.queryByText(/Ben Hale/)).toBeNull();
        await user.type(screen.getByRole('searchbox'), 'p-002');
        expect(screen.getByRole('button', { name: /Ben Hale/ })).toBeInTheDocument();
        expect(screen.queryByText(/Ana Silva/)).toBeNull();
    });

    it('shows when and where each one was scanned, by whom, and what was already changed', async () => {
        await openAna();
        expect(repo.bucketsOf).toHaveBeenCalledWith('o1', 'ana', '2026-12-24');
        expect(row('08:00:01')).toHaveTextContent(/Row 7.*Lapins.*Rita Runner/);
        expect(row('10:40:00')).toHaveTextContent(/Moved here from Cleo Diaz.*Swapped stickers/);
        expect(row('10:50:00')).toHaveTextContent(/Taken out of the pay.*Scanned twice/);
    });

    it('a row nobody gave a variety to does not show the word of the database', async () => {
        repo.bucketsOf.mockResolvedValue([bucket('b1', '08:00:01', { variety: 'Unknown' })]);
        await openAna();
        expect(row('08:00:01')).toHaveTextContent(/Row 7/);
        expect(row('08:00:01')).not.toHaveTextContent(/Unknown/);
    });

    it('moves the chosen ones to who picked them, with a reason', async () => {
        const week = [...queryKeys.attendance.payInputs('o1'), '2026-12-18', '2026-12-24'];
        queryClient.setQueryData(week, {});
        const user = await openAna();
        await user.click(within(row('08:00:01')).getByRole('checkbox'));
        await user.click(screen.getByRole('button', { name: 'Move to another person' }));
        const dialog = await screen.findByRole('dialog');
        const confirm = within(dialog).getByRole('button', { name: /^Move/ });
        expect(confirm).toBeDisabled();
        // Quien las tiene ahora no se ofrece
        expect(within(dialog).queryByRole('button', { name: /Ana Silva/ })).toBeNull();
        await user.click(within(dialog).getByRole('button', { name: /Ben Hale/ }));
        expect(confirm).toBeDisabled();
        await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), ' Wrong sticker ');
        await waitFor(() => expect(confirm).toBeEnabled(), { timeout: 2500 });
        await user.click(confirm);
        expect(repo.correct).toHaveBeenCalledWith({ action: 'reassign', bucketIds: ['b1'], pickerId: 'ana', reason: 'Wrong sticker', toPickerId: 'ben' });
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        // Se vuelve a leer la lista y los números de hoy de la app
        expect(repo.bucketsOf).toHaveBeenCalledTimes(2);
        expect(store.fetchGlobalData).toHaveBeenCalled();
        // Las cifras de la semana que este móvil tiene en memoria son ya las de antes
        expect(queryClient.getQueryState(week)?.isInvalidated).toBe(true);
    });

    it('«Select all» leaves out what is already out or was moved here, and follows the times', async () => {
        const user = await openAna();
        await user.click(screen.getByRole('button', { name: 'Select all (2)' }));
        expect(screen.getAllByRole('checkbox').filter(c => (c as HTMLInputElement).checked)).toHaveLength(2);
        expect(within(row('10:40:00')).getByRole('checkbox')).not.toBeChecked();
        fireEvent.change(screen.getByLabelText('From'), { target: { value: '09:00' } });
        // Lo que ya no se ve tampoco se cambia
        expect(screen.queryByText(/08:00:01/)).toBeNull();
        await user.click(screen.getByRole('button', { name: 'Take out of the pay' }));
        const dialog = await screen.findByRole('dialog');
        await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Twice');
        const confirm = within(dialog).getByRole('button', { name: 'Take out of the pay' });
        await waitFor(() => expect(confirm).toBeEnabled(), { timeout: 2500 });
        await user.click(confirm);
        expect(repo.correct).toHaveBeenCalledWith({ action: 'remove', bucketIds: ['b2'], pickerId: 'ana', reason: 'Twice', toPickerId: null });
    });

    it('puts back one that was taken out by mistake', async () => {
        const user = await openAna();
        expect(within(row('10:50:00')).queryByRole('checkbox')).toBeNull();
        await user.click(within(row('10:50:00')).getByRole('button', { name: 'Put back in the pay' }));
        const dialog = await screen.findByRole('dialog');
        await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'It was right');
        const confirm = within(dialog).getByRole('button', { name: 'Put back in the pay' });
        await waitFor(() => expect(confirm).toBeEnabled(), { timeout: 2500 });
        await user.click(confirm);
        expect(repo.correct).toHaveBeenCalledWith({ action: 'put_back', bucketIds: ['b4'], pickerId: 'ana', reason: 'It was right', toPickerId: null });
    });

    it('on a closed day it says who reopens it, and changes nothing', async () => {
        getForDate.mockResolvedValue({ status: 'closed' });
        await openAna();
        expect(screen.getByRole('status')).toHaveTextContent(/day is closed.*admin.*Timesheets.*Reopen day/i);
        expect(screen.queryByRole('checkbox')).toBeNull();
        expect(screen.queryByRole('button', { name: /Put back|Select all/ })).toBeNull();
    });

    it.each([
        ['DAY_CLOSED: 2026-12-24 is closed for this orchard. Reopen the day first.', /day is closed.*admin/i],
        ['PAY_WEEK_CLOSED: the pay week of this bucket (x) is closed.', /pay week.*closed.*payroll/i],
        ['PAY_WEEK_CLOSING: the pay week 2026-12-21 is being closed. Try again in a few minutes.', /closing.*week|week.*clos/i],
        ['BUCKET_CHANGED: someone else already changed one of these buckets', /changed.*meanwhile/i],
        ['TypeError: Failed to fetch', /connection|signal|internet/i],
    ])('the server says no (%s): the dialog stays with the reason why', async (message, shown) => {
        repo.correct.mockRejectedValue({ message });
        const user = await openAna();
        await user.click(within(row('08:00:01')).getByRole('checkbox'));
        await user.click(screen.getByRole('button', { name: 'Take out of the pay' }));
        const dialog = await screen.findByRole('dialog');
        await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Twice');
        const confirm = within(dialog).getByRole('button', { name: 'Take out of the pay' });
        await waitFor(() => expect(confirm).toBeEnabled(), { timeout: 2500 });
        await user.click(confirm);
        expect(await within(dialog).findByRole('alert')).toHaveTextContent(shown);
        expect(within(dialog).getByRole('textbox', { name: /Reason/ })).toHaveValue('Twice');
    });

    it('no signal is not «no buckets that day»', async () => {
        repo.peopleOfDay.mockRejectedValue(new TypeError('Failed to fetch'));
        render(<BucketFixView orchardId="o1" />);
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
        expect(screen.queryByText(/No buckets/)).toBeNull();
    });

    it('a slow answer of another day is not shown under the new one', async () => {
        let slow: (v: unknown) => void = () => undefined;
        repo.peopleOfDay.mockImplementationOnce(() => new Promise(r => { slow = r; })).mockResolvedValueOnce([]);
        render(<BucketFixView orchardId="o1" />);
        fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-12-23' } });
        expect(await screen.findByText(/No buckets/)).toBeInTheDocument();
        slow([ana]);
        await new Promise(r => setTimeout(r, 0));
        expect(screen.queryByText(/Ana Silva/)).toBeNull();
    });
});
