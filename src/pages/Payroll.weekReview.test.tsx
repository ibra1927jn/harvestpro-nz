/**
 * Nómina > Hojas de horas con la semana elegida arriba: cada turno que impide cerrarla
 * (de cualquier día y huerto) sale aquí para aprobarlo o rechazarlo. Antes solo salían
 * los de hoy y, de una semana pasada con turnos sin aprobar, decía «todas aprobadas».
 * La página, usePayroll, el servicio y el cálculo son los de verdad; la base, en memoria.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';

type Row = Record<string, unknown>;
const server = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, calls: [] as { fn: string; body: Record<string, unknown> }[] }));

vi.mock('@/services/supabase', async () => {
    const { fakeSupabase } = await import('@/test/payroll-reference/fakeSupabase');
    return { supabase: { from: (table: string) => fakeSupabase(server.tables).from(table), rpc: (n: string, a: Record<string, unknown>) => fakeSupabase(server.tables).rpc(n, a) } };
});
vi.mock('@/repositories/edge-functions.repository', async () => {
    const { fakeSupabase } = await import('@/test/payroll-reference/fakeSupabase');
    const { computePayroll } = await import('../../supabase/functions/_shared/payroll-calc.ts');
    return {
        edgeFunctionsRepository: {
            invoke: async (fn: string, body: Record<string, unknown>) => {
                server.calls.push({ fn, body });
                if (fn === 'calculate-payroll') {
                    return { data: await computePayroll(fakeSupabase(server.tables), body as { orchard_id?: string; start_date: string; end_date: string }), error: null };
                }
                const row = server.tables.daily_attendance.find(r => r.id === body.attendance_id)!;
                Object.assign(row, { verified_by: 'u1', verified_at: '2026-10-19T20:00:00Z', rejected_at: null, updated_at: 'v2' });
                return { data: { success: true, attendance_id: row.id, updated_at: 'v2' }, error: null };
            },
        },
    };
});
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'u1', full_name: 'P', role: 'payroll_admin' }, signOut: vi.fn(), isAuthenticated: true }) }));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({ unreadCount: 0 }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/components/common/NotificationPanel', () => ({ default: () => null }));
vi.mock('@/components/ui/ThemeToggle', () => ({ default: () => null }));
vi.mock('@/components/common/UnclosedShiftsAlert', () => ({ UnclosedShiftsAlert: () => null }));
vi.mock('@/utils/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() } }));

import Payroll from './Payroll';
import { useFixedClock } from '@/test/fixedClock';
import { useHarvestStore } from '@/stores/useHarvestStore';

const nz = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+13:00`).toISOString();
let n = 0;
const shift = (over: Row): Row => ({
    id: `s${++n}`, orchard_id: 'o1', deleted_at: null, break_start: null, break_end: null, break_minutes: 30,
    verified_by: null, verified_at: null, rejected_at: null, rejection_reason: null, corrected_at: null, updated_at: 'v1', ...over,
});
const day = (picker_id: string, date: string, over: Row = {}) =>
    shift({ picker_id, date, check_in: nz(date, '07:00'), check_out: nz(date, '15:00'), ...over });
const approved = { verified_by: 'u9', verified_at: nz('2026-10-19', '08:00') };
const bucket = (picker_id: string, date: string, i: number): Row => ({
    id: `b${++n}`, picker_id, orchard_id: 'o2', variety: null, quality_grade: 'A', deleted_at: null, scanned_at: nz(date, `09:${10 + i}`),
});

/** Abre la semana 12-18 oct (la anterior a la de hoy) en la pestaña de hojas de horas */
async function openLastWeek() {
    render(<Payroll />);
    fireEvent.click(await screen.findByRole('button', { name: 'Previous pay week' }));
    fireEvent.click(screen.getAllByText('Timesheets')[0]);
}
const card = (name: string) => screen.getByText(name).closest('[data-testid^="ts-row-"]') as HTMLElement;

describe('Payroll > Timesheets follows the pay week', () => {
    useFixedClock('2026-10-20T01:00:00.000Z'); // Martes 20, 14:00 en Nueva Zelanda
    beforeEach(() => {
        n = 0;
        server.calls.length = 0;
        server.tables = {
            harvest_settings: [{ orchard_id: 'o1', piece_rate: 6.5, min_wage_rate: 23.95 }, { orchard_id: 'o2', piece_rate: 6.5, min_wage_rate: 23.95 }],
            orchards: [{ id: 'o1', name: 'River Block' }, { id: 'o2', name: 'Hill Block' }],
            pickers: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Ben' }, { id: 'p3', name: 'Caro' }],
            piece_rates: [], bucket_records: [], contracts: [], pay_weeks: [], leave_requests: [],
            daily_attendance: [day('p2', '2026-10-15', approved)],
        };
        useHarvestStore.setState({ orchard: { id: 'o1', name: 'River Block' } as never, loadState: { team: 'ok' } });
    });

    it('a shift of last Wednesday, in the other orchard, is there to approve', async () => {
        server.tables.daily_attendance.push(day('p1', '2026-10-14', { orchard_id: 'o2' }));
        await openLastWeek();

        expect(await screen.findByText('Ana')).toBeInTheDocument();
        expect(screen.queryByText('All timesheets approved')).toBeNull();
        expect(card('Ana')).toHaveTextContent(/Wed, 14 Oct/);
        expect(card('Ana')).toHaveTextContent('Hill Block');
        expect(card('Ana')).toHaveTextContent('8.0');

        fireEvent.click(within(card('Ana')).getByRole('button', { name: /Approve/ }));
        // Con la semana entera revisada, y solo entonces, está todo aprobado
        expect(await screen.findByText('All timesheets approved')).toBeInTheDocument();
        expect(server.calls.find(c => c.fn === 'approve-timesheet')?.body).toMatchObject({ attendance_id: 's2', current_updated_at: 'v1' });
    });

    it('rejected, open and over-long shifts of the week are there too', async () => {
        server.tables.daily_attendance.push(
            day('p1', '2026-10-13', { rejected_at: nz('2026-10-14', '09:00'), rejection_reason: 'Wrong day' }),
            day('p2', '2026-10-12', { check_out: null }),
            day('p3', '2026-10-16', { check_out: nz('2026-10-17', '01:00') }),
            // De otra semana: no
            day('p3', '2026-10-19'),
        );
        await openLastWeek();
        expect(await screen.findByText('Wrong day')).toBeInTheDocument();
        expect(card('Ana')).toHaveTextContent(/Tue, 13 Oct/);
        expect(within(card('Caro')).getByRole('button', { name: /Approve/ })).toBeDisabled();
        expect(within(card('Caro')).getByTestId('ts-long-shift')).toBeInTheDocument();
        expect(screen.getAllByTestId(/^ts-row-/)).toHaveLength(3);
        expect(screen.queryByText('All timesheets approved')).toBeNull();
    });

    it('somebody with buckets and no shift has a line that says who can add it, and is not "all approved"', async () => {
        server.tables.bucket_records.push(...Array.from({ length: 10 }, (_, i) => bucket('p3', '2026-10-16', i)));
        await openLastWeek();
        const missing = await screen.findByTestId('ts-no-shift');
        // Con muchos la lista tiene su propio desplazamiento: también se llega con el teclado, y dice qué es
        expect(within(missing).getByRole('list', { name: /no shift/ })).toHaveAttribute('tabindex', '0');
        expect(missing).toHaveTextContent(/Caro/);
        expect(missing).toHaveTextContent(/Fri, 16 Oct/);
        expect(missing).toHaveTextContent('Hill Block');
        expect(missing).toHaveTextContent(/manager/);
        // Puede faltar el turno o sobrar la cubeta: apuntarle horas a quien no vino sería pagarlas
        expect(missing).toHaveTextContent(/somebody else’s.*Fix buckets/);
        await waitFor(() => expect(screen.queryByText('Loading timesheets...')).toBeNull());
        expect(screen.queryByText('All timesheets approved')).toBeNull();
    });
});
