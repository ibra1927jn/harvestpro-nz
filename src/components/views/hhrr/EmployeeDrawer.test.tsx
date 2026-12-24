/**
 * RRHH › Employees: la fila abre la ficha (contrato, documentos, ausencias, qué falta).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

const listByPersonDocs = vi.fn();
const listByPersonLeave = vi.fn();
vi.mock('@/repositories/hr-documents.repository', async (orig) => ({
    ...(await orig<typeof import('@/repositories/hr-documents.repository')>()),
    hrDocumentsRepository: { listByPerson: (...a: unknown[]) => listByPersonDocs(...a) },
}));
vi.mock('@/services/leave.service', () => ({
    leaveService: { listByPerson: (...a: unknown[]) => listByPersonLeave(...a) },
}));
vi.mock('@/components/common/invitations/InvitationsPanel', () => ({ default: () => null }));
vi.mock('react-virtuoso', () => ({
    Virtuoso: ({ data, itemContent }: { data: unknown[]; itemContent: (i: number, d: unknown) => React.ReactNode }) =>
        <div>{data.map((d, i) => <div key={i}>{itemContent(i, d)}</div>)}</div>,
}));

import EmployeesTab from './EmployeesTab';
import type { Employee } from '@/services/hhrr.service';

const emp: Employee = {
    id: 'p1', full_name: 'Ana Tui', email: 'ana@x.nz', role: 'picker', status: 'pending', contract_type: 'seasonal',
    contract_start: '2026-10-01', hourly_rate: 25, visa_status: 'not_recorded', hire_date: '2026-10-01',
    contract_id: 'c1', missing_items: ['signed_copy', 'visa'],
};

beforeEach(() => {
    listByPersonDocs.mockReset().mockResolvedValue([
        { id: 'd1', document_type: 'ird_form', uploaded_at: '2026-10-02T00:00:00Z', expires_at: null },
    ]);
    listByPersonLeave.mockReset().mockResolvedValue([
        { id: 'l1', type: 'sick', start_date: '2026-10-10', end_date: '2026-10-10', status: 'approved' },
    ]);
});

describe('EmployeesTab → person file', () => {
    it('the arrow opens the file with contract, missing items, documents and leave', async () => {
        render(<EmployeesTab employees={[emp]} alerts={[]} />);
        fireEvent.click(screen.getByRole('button', { name: "Open Ana Tui's file" }));
        const drawer = await screen.findByTestId('employee-drawer');
        expect(drawer).toHaveTextContent('Seasonal');
        expect(drawer).toHaveTextContent('$25.00/h');
        expect(screen.getByTestId('employee-missing')).toHaveTextContent(/visa/i);
        expect(await screen.findByText(/Documents \(1\)/)).toBeTruthy();
        expect(screen.getByText(/Leave \(1\)/)).toBeTruthy();
        expect(listByPersonDocs).toHaveBeenCalledWith('p1');
        expect(listByPersonLeave).toHaveBeenCalledWith('p1');
    });

    it('documents and leave that cannot be read can be asked for again', async () => {
        listByPersonDocs.mockRejectedValueOnce(new Error('500'));
        render(<EmployeesTab employees={[emp]} alerts={[]} />);
        fireEvent.click(screen.getByTestId('employee-row-p1'));
        expect(await screen.findByRole('alert')).toHaveTextContent('Could not load documents and leave.');
        fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
        expect(await screen.findByText(/Documents \(1\)/)).toBeTruthy();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('company documents not read: does not say "nothing missing", "no signed copy" or "no visa"', async () => {
        render(<EmployeesTab employees={[{ ...emp, status: 'active', missing_items: undefined, documents_unread: true }]} alerts={[]} />);
        expect(screen.queryByText(/No visa/i)).toBeNull();
        fireEvent.click(screen.getByTestId('employee-row-p1'));
        const drawer = await screen.findByTestId('employee-drawer');
        expect(drawer).not.toHaveTextContent('Onboarding complete');
        expect(drawer).toHaveTextContent('Signed copy—');
    });

    it('tapping the row opens it too', async () => {
        render(<EmployeesTab employees={[emp]} alerts={[]} />);
        fireEvent.click(screen.getByTestId('employee-row-p1'));
        expect(await screen.findByTestId('employee-drawer')).toBeTruthy();
    });
});

// calendar-2: el team leader remite a RRHH para cambiar a alguien de equipo, y RRHH no tenía dónde
describe('EmployeesTab → person file: the team', () => {
    const lead = (id: string, over: Partial<Employee> = {}): Employee =>
        ({ ...emp, id, full_name: `Lead ${id}`, role: 'team_leader', status: 'active', orchard_id: 'o1', code: id.toUpperCase(), ...over });
    const picker: Employee = { ...emp, orchard_id: 'o1', team_leader_id: 't1' };
    const staff = [picker, lead('t1'), lead('t2'), lead('t3', { orchard_id: 'o2' }), lead('t4', { status: 'terminated' })];
    const open = (person: Employee, all: Employee[], onUpdate = vi.fn().mockResolvedValue(null)) => {
        render(<EmployeesTab employees={all} alerts={[]} onUpdateEmployee={onUpdate} />);
        fireEvent.click(screen.getByTestId(`employee-row-${person.id}`));
        return onUpdate;
    };
    const select = () => screen.getByLabelText<HTMLSelectElement>('Team (team leader)');

    it('offers the active leaders of the orchard of the person and «no team», and saves the choice', async () => {
        const onUpdate = open(picker, staff);
        expect(select().value).toBe('t1');
        expect([...select().options].map(o => o.text)).toEqual(['No team yet', 'Lead t1 (T1)', 'Lead t2 (T2)']);
        fireEvent.change(select(), { target: { value: 't2' } });
        expect(onUpdate).toHaveBeenCalledWith(picker, { team_leader_id: 't2' });
        expect(await screen.findByText(/Team changed/)).toBeTruthy();
        fireEvent.change(select(), { target: { value: '' } });
        expect(onUpdate).toHaveBeenLastCalledWith(picker, { team_leader_id: null });
        expect(await screen.findByText(/Team changed/)).toBeTruthy();
    });

    it('shows the current leader even if they left; without an orchard, the leaders of all of them', () => {
        open({ ...picker, team_leader_id: 't4' }, [{ ...picker, team_leader_id: 't4' }, ...staff.slice(1)]);
        expect(select().selectedOptions[0].text).toBe('Lead t4 (T4)');
    });

    it('says inside the file that it was not saved, and goes back to the team they are in', async () => {
        open(picker, staff, vi.fn().mockResolvedValue('Not allowed to change this person'));
        fireEvent.change(select(), { target: { value: 't2' } });
        const drawer = screen.getByTestId('employee-drawer');
        expect(await within(drawer).findByRole('alert')).toHaveTextContent('Not allowed');
        expect(select().value).toBe('t1');
    });

    it('only pickers of the staff have a team', () => {
        open(staff[1], staff);
        expect(screen.queryByLabelText('Team (team leader)')).toBeNull();
    });

    it('the open file follows what is read again', () => {
        const { rerender } = render(<EmployeesTab employees={staff} alerts={[]} onUpdateEmployee={vi.fn()} />);
        fireEvent.click(screen.getByTestId('employee-row-p1'));
        rerender(<EmployeesTab employees={[{ ...picker, team_leader_id: 't2' }, ...staff.slice(1)]} alerts={[]} onUpdateEmployee={vi.fn()} />);
        expect(select().value).toBe('t2');
    });
});
