/**
 * RRHH › Employees: la fila abre la ficha (contrato, documentos, ausencias, qué falta).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react';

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

// undo-13: el nombre o el ID mal escritos en el alta se quedaban así hasta el archivo de nómina
describe('EmployeesTab → person file: name and ID', () => {
    const ana: Employee = { ...emp, full_name: 'Ana Tiu', code: 'P100', orchard_id: 'o1' };
    const cleo: Employee = { ...emp, id: 'p2', full_name: 'Cleo Diaz', code: 'P200', status: 'terminated' };
    const office: Employee = { ...emp, id: 'u1', full_name: 'Olive Office', role: 'manager', source: 'office' };
    const open = (person: Employee, onUpdate = vi.fn().mockResolvedValue(null)) => {
        render(<EmployeesTab employees={[ana, cleo, office]} alerts={[]} onUpdateEmployee={onUpdate} />);
        fireEvent.click(screen.getByTestId(`employee-row-${person.id}`));
        return onUpdate;
    };
    const name = () => screen.getByLabelText<HTMLInputElement>('Full Name');
    const code = () => screen.getByLabelText<HTMLInputElement>('Picker ID');
    const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save' });

    it('corrects the name and the ID, and says it was saved; nothing to save, no button to press', async () => {
        const onUpdate = open(ana);
        expect([name().value, code().value, save().disabled]).toEqual(['Ana Tiu', 'P100', true]);
        fireEvent.change(name(), { target: { value: ' Ana Tui ' } });
        fireEvent.click(save());
        // Solo lo que cambia: el ID no se vuelve a escribir
        expect(onUpdate).toHaveBeenCalledWith(ana, { full_name: 'Ana Tui' });
        expect(await screen.findByText('Details saved')).toBeTruthy();
        fireEvent.change(code(), { target: { value: 'P101 ' } });
        fireEvent.click(save());
        expect(onUpdate).toHaveBeenLastCalledWith(ana, { full_name: 'Ana Tui', code: 'P101' });
        expect(await screen.findByText('Details saved')).toBeTruthy();
    });

    it('says what happens with the buckets still on phones, and that payroll uses the ID', () => {
        open(ana);
        expect(screen.getByText(/Buckets already scanned stay with this person, also those still waiting on phones.*payroll/)).toBeTruthy();
    });

    it('an ID somebody else has is not sent: it says who has it, also somebody who left', () => {
        const onUpdate = open(ana);
        fireEvent.change(code(), { target: { value: 'p200' } });
        fireEvent.click(save());
        expect(onUpdate).not.toHaveBeenCalled();
        expect(within(screen.getByTestId('employee-drawer')).getByRole('alert')).toHaveTextContent('ID p200 is already used by Cleo Diaz.');
    });

    it('the file of somebody who left says how to give their ID to somebody else', async () => {
        const onUpdate = open(cleo);
        expect(screen.getByText(/To give this ID to somebody else, change it here first: for example, add -OLD\./)).toBeTruthy();
        fireEvent.change(code(), { target: { value: 'P200-OLD' } });
        fireEvent.click(save());
        expect(onUpdate).toHaveBeenCalledWith(cleo, { code: 'P200-OLD' });
        expect(await screen.findByText('Details saved')).toBeTruthy();
    });

    it('says inside the file why it was not saved, and keeps what was typed', async () => {
        open(ana, vi.fn().mockResolvedValue('You do not have permission for this'));
        fireEvent.change(name(), { target: { value: 'Ana Tui' } });
        fireEvent.click(save());
        expect(await within(screen.getByTestId('employee-drawer')).findByRole('alert')).toHaveTextContent('permission');
        expect(name().value).toBe('Ana Tui');
        // Sin nombre no hay nada que guardar
        fireEvent.change(name(), { target: { value: '  ' } });
        expect(save().disabled).toBe(true);
    });

    it('somebody else corrects the name with the file open: saving the ID does not bring the old one back', async () => {
        const onUpdate = vi.fn().mockResolvedValue(null);
        const list = (person: Employee) => <EmployeesTab employees={[person]} alerts={[]} onUpdateEmployee={onUpdate} />;
        const { rerender } = render(list(ana));
        fireEvent.click(screen.getByTestId('employee-row-p1'));
        fireEvent.change(code(), { target: { value: 'P101' } });
        const corrected = { ...ana, full_name: 'Ana Tui' };
        rerender(list(corrected));
        expect([name().value, code().value]).toEqual(['Ana Tui', 'P101']);
        fireEvent.click(save());
        expect(onUpdate).toHaveBeenCalledWith(corrected, { code: 'P101' });
        expect(await screen.findByText('Details saved')).toBeTruthy();
    });

    it('office people correct their own name in their account; without permission to edit there are no fields', () => {
        open(office);
        expect(screen.queryByLabelText('Full Name')).toBeNull();
        cleanup();
        render(<EmployeesTab employees={[ana]} alerts={[]} />);
        fireEvent.click(screen.getByTestId('employee-row-p1'));
        expect(screen.queryByLabelText('Full Name')).toBeNull();
    });
});
