/** «José » (con acento y un espacio de más) encuentra a «Jose Ngata» en todas las cajas de búsqueda */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { Employee } from '@/services/hhrr.service';
import type { Picker } from '@/types';

vi.mock('react-virtuoso', () => ({
    Virtuoso: ({ data, itemContent }: { data: unknown[]; itemContent: (i: number, item: unknown) => React.ReactNode }) =>
        <div>{data.map((item, i) => <div key={i}>{itemContent(i, item)}</div>)}</div>,
}));
vi.mock('@/components/ui/VirtualList', () => ({
    default: ({ items, renderItem }: { items: unknown[]; renderItem: (item: unknown, i: number) => React.ReactNode }) =>
        <div>{items.map((item, i) => <div key={i}>{renderItem(item, i)}</div>)}</div>,
}));
vi.mock('@/services/hhrr.service', () => ({ updateContract: vi.fn() }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'me', role: 'hr_admin', orchard_id: 'o1' } }) }));
vi.mock('@/hooks/useQcPhotoUrl', () => ({ useQcPhotoUrl: () => null }));

import EmployeesTab from './hhrr/EmployeesTab';
import ContractsTab from './hhrr/ContractsTab';
import SeasonalPlanningTab from './hhrr/SeasonalPlanningTab';
import HistoryTab from './qc/HistoryTab';
import { matchesInspectQuery } from './qc/inspectList';
import NewChatModal from '@/components/common/messaging/NewChatModal';
import { filterStaff } from '@/components/modals/staff-selection/staffSelectionLogic';

const soon = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
const employee = (id: string, full_name: string) => ({
    id, full_name, email: '', role: 'picker', status: 'active', contract_type: 'seasonal', contract_id: `c-${id}`,
    contract_start: '2026-01-01', contract_end: soon, hourly_rate: 23.95, visa_status: 'not_recorded',
    hire_date: '2026-01-01', missing_items: [],
}) as unknown as Employee;
const EMPLOYEES = [employee('1', 'Jose Ngata'), employee('2', 'Rua Kane')];
const PEOPLE = [{ id: '1', name: 'Jose Ngata', picker_id: 'P1' }, { id: '2', name: 'Rua Kane', picker_id: 'P2' }] as unknown as Picker[];
const INSPECTIONS = PEOPLE.map(p => ({ id: `i${p.id}`, picker_id: p.id, grade: 'A', created_at: '2026-10-21T20:15:00Z' })) as unknown as
    React.ComponentProps<typeof HistoryTab>['inspections'];

const SCREENS: [string, React.ReactElement][] = [
    ['staff', <EmployeesTab employees={EMPLOYEES} alerts={[]} />],
    ['contracts', <ContractsTab employees={EMPLOYEES} summary={{ pendingContracts: 0 } as React.ComponentProps<typeof ContractsTab>['summary']} />],
    ['planning', <SeasonalPlanningTab employees={EMPLOYEES} />],
    ['quality history', <HistoryTab inspections={INSPECTIONS} crew={PEOPLE} />],
    ['new chat', <NewChatModal availableUsers={PEOPLE.map(p => ({ id: p.id, name: p.name, role: 'picker' }))} currentUserId="me" onClose={vi.fn()} onStartDirect={vi.fn()} onCreateGroup={vi.fn()} />],
];

describe('search boxes', () => {
    it.each(SCREENS)('%s', (_name, screenUi) => {
        render(screenUi);
        for (const query of ['José ', 'ngata, jose']) {
            fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: query } });
            expect(screen.getAllByText(/Jose Ngata/).length).toBeGreaterThan(0);
            expect(screen.queryByText(/Rua Kane/)).toBeNull();
        }
    });

    it('inspect list (name or sticker) and link staff', () => {
        expect(PEOPLE.filter(p => matchesInspectQuery(p, 'José ')).map(p => p.id)).toEqual(['1']);
        expect(PEOPLE.filter(p => matchesInspectQuery(p, 'p2')).map(p => p.id)).toEqual(['2']);
        const staff = PEOPLE.map(p => ({ id: p.id, full_name: p.name, role: 'runner' }));
        expect(filterStaff(staff, 'all', 'José ').map(s => s.id)).toEqual(['1']);
    });
});
