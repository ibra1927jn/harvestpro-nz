/**
 * Dos personas con el mismo nombre: en cada pantalla de RRHH se ve el código de la
 * pegatina (o el correo de una cuenta de oficina), y se puede buscar por él.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

const hr = vi.hoisted(() => ({ changeContract: vi.fn(), saveNewContract: vi.fn(), uploadSignedContract: vi.fn(), signedDocumentUrl: vi.fn() }));
vi.mock('@/services/hhrr.service', () => hr);
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'hr-1', role: 'hr_admin' } }) }));
vi.mock('@/repositories/hr-documents.repository', async orig => ({
    ...(await orig<typeof import('@/repositories/hr-documents.repository')>()),
    hrDocumentsRepository: { listByPerson: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/repositories/pay-rates.repository', () => ({ loadOrchardNames: vi.fn().mockResolvedValue({ o1: 'North Block', o2: 'South Block' }) }));
vi.mock('react-virtuoso', () => ({
    Virtuoso: ({ data, itemContent }: { data: unknown[]; itemContent: (i: number, d: unknown) => React.ReactNode }) =>
        <div>{data.map((d, i) => <div key={i}>{itemContent(i, d)}</div>)}</div>,
}));

import ContractsTab from './ContractsTab';
import EmployeesTab from './EmployeesTab';
import PayrollTab from './PayrollTab';
import SeasonalPlanningTab from './SeasonalPlanningTab';
import NewLeaveModal from './agenda/NewLeaveModal';
import { buildPayrollEntries } from '@/services/hhrr/hrLogic';
import { addDaysYMD, todayNZST } from '@/utils/nzst';
import type { Employee, HRSummary } from '@/services/hhrr/hhrr.types';

const soon = addDaysYMD(todayNZST(), 20);
const priya = (id: string, over: Partial<Employee>): Employee => ({
    id, full_name: 'Priya Kumar', email: '', role: 'picker', status: 'active', contract_type: 'seasonal', contract_start: '2026-08-01',
    contract_end: soon, contract_id: `c-${id}`, hourly_rate: 25, visa_status: 'work_visa', visa_expiry: soon, hire_date: '2026-08-01', source: 'staff', ...over,
});
const people = [
    priya('p1', { code: 'P101020', orchard_id: 'o1' }),
    priya('p2', { code: 'P201005', orchard_id: 'o2' }),
    priya('u1', { email: 'priya@office.nz', source: 'office', role: 'manager', orchard_id: 'o1' }),
];
const refs = ['P101020', 'P201005', 'priya@office.nz'];
const summary: HRSummary = { activeWorkers: 3, pendingContracts: 0, payrollThisWeek: 0, complianceAlerts: 0 };
const search = (value: string) => fireEvent.change(screen.queryByRole('searchbox') ?? screen.getByRole('textbox'), { target: { value } });

beforeEach(() => vi.clearAllMocks());

describe('people with the same name', () => {
    it('new leave: the list, the search and the chosen person show the code', () => {
        render(<NewLeaveModal employees={people} defaultDate="2027-01-05" canApprove requestedBy="hr-1" busy={false} onClose={vi.fn()} onSave={vi.fn()} />);
        search('priya');
        const list = screen.getByTestId('person-results');
        expect(list).toHaveTextContent('P101020');
        expect(list).toHaveTextContent('P201005');
        search('p201005');
        const [only, ...others] = within(list).getAllByRole('button');
        expect(others).toEqual([]);
        fireEvent.click(only);
        expect(screen.queryByTestId('person-results')).toBeNull();
        expect(screen.getByTestId('new-leave-modal')).toHaveTextContent('P201005');
    });

    it('contracts: cards, search and messages', async () => {
        hr.changeContract.mockResolvedValue(undefined);
        render(<ContractsTab employees={people} summary={summary} onRefresh={vi.fn()} />);
        for (const ref of refs) expect(screen.getByText(ref)).toBeTruthy();
        search('P201005');
        expect(screen.queryByText('P101020')).toBeNull();
        fireEvent.click(screen.getByText('Terminate'));
        fireEvent.click(screen.getByText('Confirm'));
        expect(await screen.findByText('Contract terminated for Priya Kumar (P201005)')).toBeTruthy();
    });

    it('employees: rows, search and the file, with the orchard', async () => {
        render(<EmployeesTab employees={people} alerts={[]} />);
        for (const ref of refs) expect(screen.getByText(ref)).toBeTruthy();
        search('p101020');
        expect(screen.queryByText('P201005')).toBeNull();
        fireEvent.click(screen.getByTestId('employee-row-p1'));
        expect(screen.getByRole('dialog', { name: 'Priya Kumar (P101020)' })).toBeTruthy();
        expect(await within(screen.getByTestId('employee-drawer')).findByText(/North Block/)).toBeTruthy();
    });

    it('payroll of the week and seasonal planning', () => {
        const week = { start: '2026-12-21', end: '2026-12-27' };
        const { unmount } = render(<PayrollTab payroll={buildPayrollEntries(people, [], 23.95, week)} summary={summary} />);
        for (const ref of refs) expect(screen.getByText(ref)).toBeTruthy();
        unmount();
        render(<SeasonalPlanningTab employees={people} />);
        // Una vez en los contratos que acaban y otra en los visados
        for (const ref of refs) expect(screen.getAllByText(ref)).toHaveLength(2);
        search('P201005');
        expect(screen.queryByText('P101020')).toBeNull();
    });
});
