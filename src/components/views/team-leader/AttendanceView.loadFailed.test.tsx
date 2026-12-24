/** Pase de lista: «no se pudo leer» no es «no hay cuadrilla» ni «no ha fichado nadie». */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const refresh = vi.fn().mockResolvedValue(undefined);
const hook = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const leave = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'tl1', orchard_id: 'o1' } }) }));
vi.mock('@/hooks/useAttendance', () => ({ useAttendance: () => hook.value }));
vi.mock('@/hooks/useLeave', () => ({ useLeaveOnDay: () => new Map(), useMyLeaveRequests: () => leave.value }));

import AttendanceView from './AttendanceView';

const base = {
    loading: false, processing: null, mergedList: [], stats: { present: 0, absent: 0, total: 0 },
    checkIn: vi.fn(), checkOut: vi.fn(), startBreak: vi.fn(), endBreak: vi.fn(), queuedCount: 0, clockSkewMinutes: 0,
    status: 'ok', attendanceKnown: true, refresh,
};
beforeEach(() => { hook.value = { ...base }; leave.value = { items: [], failed: false, refetch: vi.fn() }; refresh.mockClear(); });

describe('AttendanceView when it could not be read', () => {
    it('no crew read: could not load, with retry and no zeros', async () => {
        hook.value = { ...base, status: 'failed', attendanceKnown: false };
        render(<AttendanceView />);
        expect(screen.getByRole('alert')).toHaveTextContent('Could not load this');
        expect(screen.queryByText('No crew found in your roster.')).toBeNull();
        expect(screen.queryByText('0')).toBeNull();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); });
        expect(refresh).toHaveBeenCalled();
    });

    it('crew read but not who is in: does not say "Not checked in", and can still check in', () => {
        hook.value = { ...base, status: 'stale', attendanceKnown: false, mergedList: [{ id: 'p1', name: 'Ana', isPresent: false }], stats: { present: 0, absent: 1, total: 1 } };
        render(<AttendanceView />);
        expect(screen.queryByText('Not checked in')).toBeNull();
        expect(screen.getByText('Could not read who is checked in')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Check in Ana' })).toBeEnabled();
        expect(screen.queryByText('1')).toBeNull();
    });

    it('copy kept on the phone: calm notice, the usual figures', () => {
        hook.value = { ...base, status: 'stale', mergedList: [{ id: 'p1', name: 'Ana', isPresent: false }], stats: { present: 0, absent: 1, total: 1 } };
        render(<AttendanceView />);
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByText('Not checked in')).toBeInTheDocument();
        expect(screen.getByText('1')).toBeInTheDocument();
    });

    it('read and empty: no crew', () => {
        render(<AttendanceView />);
        expect(screen.getByText('No crew found in your roster.')).toBeInTheDocument();
        expect(screen.queryByTestId('saved-copy')).toBeNull();
    });

    it('my leave requests not read: says so instead of hiding them', () => {
        leave.value = { items: [], failed: true, refetch: vi.fn() };
        render(<AttendanceView />);
        expect(screen.getByTestId('my-leave-requests')).toHaveTextContent('Could not load this');
    });

    it('my leave requests: the ones already read stay, with the calm notice', () => {
        leave.value = { items: [{ kind: 'server', leave: { id: 'l1', picker_id: 'p1', leave_type: 'sick', start_date: '2026-10-12', end_date: '2026-10-12', status: 'approved' } }], failed: true, refetch: vi.fn() };
        render(<AttendanceView />);
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByTestId('my-leave-requests')).toHaveTextContent('Showing the last data loaded');
    });
});
