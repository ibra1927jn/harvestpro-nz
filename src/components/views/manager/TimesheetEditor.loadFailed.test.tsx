/**
 * Hojas de horas cuando no se pueden leer: decía «No attendance records for…» y
 * el team leader volvía a meter las horas. Y al cambiar de día se quedaban las
 * horas del día anterior bajo la fecha nueva.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

const api = vi.hoisted(() => ({ byDate: vi.fn(), correct: vi.fn(), generate: vi.fn() }));
vi.mock('@/services/attendance.service', () => ({
    attendanceService: { getAttendanceByDate: api.byDate, correctAttendance: api.correct, correctAttendanceBatch: vi.fn() },
}));
vi.mock('@/services/payroll.service', () => ({ payrollService: { generateDailyTimesheet: api.generate } }));
vi.mock('@/hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: true }) }));
vi.mock('@/utils/nzst', async importOriginal => ({
    ...(await importOriginal<typeof import('@/utils/nzst')>()),
    todayNZST: () => '2026-03-10',
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'm1', role: 'manager' } }) }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import TimesheetEditor from './TimesheetEditor';
import { useHarvestStore } from '@/stores/useHarvestStore';

const shift = (id: string, name: string, date = '2026-03-10') => ({
    id, date, picker_id: `p-${id}`, picker: { name, picker_id: id }, status: 'completed', corrected_at: null,
    check_in: `${date}T07:00:00+13:00`, check_out: `${date}T10:00:00+13:00`,
});
const pickDay = (day: string) => fireEvent.change(screen.getByLabelText('Timesheet date'), { target: { value: day } });

beforeEach(() => {
    vi.clearAllMocks();
    api.byDate.mockReset().mockResolvedValue([shift('a', 'Alice')]);
    useHarvestStore.setState({ loadState: { team: 'ok' }, attendanceChangedAt: 0 });
});

describe('TimesheetEditor when the hours cannot be read', () => {
    it('says it could not load and tries again, never "no records"', async () => {
        api.byDate.mockRejectedValueOnce(new Error('500'));
        render(<TimesheetEditor orchardId="o1" />);
        expect(await screen.findByRole('alert')).toHaveTextContent('Could not load this');
        expect(screen.queryByText(/No attendance records/)).toBeNull();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); });
        expect(await screen.findByText('Alice')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('never shows the hours of one day under another date', async () => {
        render(<TimesheetEditor orchardId="o1" />);
        await screen.findByText('Alice');
        api.byDate.mockRejectedValue(new Error('500'));
        pickDay('2026-03-09');
        expect(await screen.findByRole('alert')).toBeInTheDocument();
        expect(screen.queryByText('Alice')).toBeNull();
    });

    it('a slow answer for the day before does not replace the day chosen', async () => {
        let slow: (rows: unknown[]) => void = () => undefined;
        api.byDate.mockImplementation((_o: string, day: string) => day === '2026-03-10'
            ? new Promise(resolve => { slow = resolve; })
            : Promise.resolve([shift('b', 'Bob', day)]));
        render(<TimesheetEditor orchardId="o1" />);
        pickDay('2026-03-09');
        await screen.findByText('Bob');
        await act(async () => { slow([shift('a', 'Alice')]); });
        expect(screen.getByText('Bob')).toBeInTheDocument();
        expect(screen.queryByText('Alice')).toBeNull();
    });

    it('if only the refresh fails, the hours stay with a calm notice', async () => {
        render(<TimesheetEditor orchardId="o1" />);
        await screen.findByText('Alice');
        api.byDate.mockRejectedValue(new Error('500'));
        api.correct.mockResolvedValue(undefined);
        fireEvent.click(screen.getByRole('button', { name: /Edit/ }));
        fireEvent.change(screen.getByPlaceholderText(/Reason/i), { target: { value: 'fixed it' } });
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Save/ })); });
        expect(await screen.findByTestId('saved-copy')).toBeInTheDocument();
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.queryByTestId('could-not-load')).toBeNull();
    });

    it('a correction that was not saved is said on screen', async () => {
        render(<TimesheetEditor orchardId="o1" />);
        await screen.findByText('Alice');
        api.correct.mockRejectedValue(new Error('DAY_CLOSED'));
        fireEvent.click(screen.getByRole('button', { name: /Edit/ }));
        fireEvent.change(screen.getByPlaceholderText(/Reason/i), { target: { value: 'fixed it' } });
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Save/ })); });
        expect(await screen.findByText(/The day was already closed/)).toBeInTheDocument();
    });

    it('the daily sheet of one day is not kept under another date', async () => {
        api.generate.mockResolvedValue([{ picker_id: 'p-a', picker_name: 'Alice', hours: 3, buckets: 1, rejected: 0, piece_rate_earnings: 1, minimum_top_up: 0, total: 1 }]);
        render(<TimesheetEditor orchardId="o1" />);
        await screen.findByText('Alice');
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Generate/ })); });
        expect(await screen.findByText(/receipt_long/)).toBeInTheDocument();
        pickDay('2026-03-09');
        await waitFor(() => expect(screen.queryByText(/receipt_long/)).toBeNull());
    });

    it('without an orchard because it could not be read: not "no records" either', () => {
        useHarvestStore.setState({ loadState: { team: 'failed' } });
        render(<TimesheetEditor orchardId="" />);
        expect(screen.getByTestId('could-not-load')).toBeInTheDocument();
        expect(screen.queryByText(/No attendance records/)).toBeNull();
    });
});
