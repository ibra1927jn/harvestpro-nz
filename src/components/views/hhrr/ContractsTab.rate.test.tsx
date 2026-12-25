/**
 * ContractsTab — la tarifa por hora escrita a mano (limits-1, limits-10): con el
 * InlineEdit de verdad, porque el fallo estaba en cómo llegaba el texto.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { Employee, HRSummary } from '@/services/hhrr.service';

const mockChangeContract = vi.fn();
const mockSaveNewContract = vi.fn();
vi.mock('@/services/hhrr.service', () => ({
    changeContract: (...args: unknown[]) => mockChangeContract(...args),
    saveNewContract: (...args: unknown[]) => mockSaveNewContract(...args),
    uploadSignedContract: vi.fn(),
    signedDocumentUrl: vi.fn(),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'hr-1', role: 'hr_admin' } }) }));

import ContractsTab from './ContractsTab';
import { todayNZST } from '@/utils/nzst';
import { loadLocale, setCurrentLocale } from '@/i18n';

const employee = {
    id: 'e1', full_name: 'Alice', orchard_id: 'o1', contract_id: 'c-e1', role: 'picker', contract_type: 'seasonal',
    contract_start: '2026-01-01', contract_end: '2027-12-31', hourly_rate: 23.95, status: 'active', source: 'staff', contract_updated_at: 'v1',
} as unknown as Employee;
const summary = { activeWorkers: 1, pendingContracts: 0, payrollThisWeek: 0, complianceAlerts: 0 } as HRSummary;

function typeRate(value: string) {
    fireEvent.click(screen.getByText('23.95').closest('button')!);
    const input = screen.getByDisplayValue('23.95') as HTMLInputElement;
    expect([input.type, input.inputMode]).toEqual(['text', 'decimal']);
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: 'Enter' });
}

type PastRates = { rate: number; until: string }[] | null;
/** Lo que contesta la base al guardar: la tarifa nueva y las que recuerda del contrato */
const saved = (hourly_rate: number, hourly_rate_history: PastRates = null) =>
    ({ updated_at: 'v2', status: 'active', start_date: '2026-01-01', end_date: null, hourly_rate, hourly_rate_history });

async function typeOver28(typed: string) {
    render(<ContractsTab employees={[{ ...employee, hourly_rate: 28 } as Employee]} summary={summary} />);
    fireEvent.click(screen.getByText('28').closest('button')!);
    fireEvent.change(screen.getByDisplayValue('28'), { target: { value: typed } });
    fireEvent.keyDown(screen.getByDisplayValue(typed), { key: 'Enter' });
    return (await screen.findByText(/Hourly rate saved/)).textContent;
}
function changeRateFrom28(typed: string, history: PastRates) {
    mockChangeContract.mockResolvedValue(saved(Number(typed), history));
    return typeOver28(typed);
}

describe('ContractsTab — hourly rate typed by hand', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockChangeContract.mockResolvedValue(saved(25.5));
        mockSaveNewContract.mockResolvedValue({ id: 'c-new' });
    });

    it('«25,50» is 25.50', async () => {
        render(<ContractsTab employees={[employee]} summary={summary} />);
        typeRate('25,50');
        await waitFor(() => expect(mockChangeContract).toHaveBeenCalledWith('c-e1', { hourly_rate: 25.5 }, 'v1'));
        expect(await screen.findByText(/Hourly rate saved/)).toBeInTheDocument();
    });

    it('a lower rate says that the days already worked keep theirs', async () => {
        expect(await changeRateFrom28('26', [{ rate: 28, until: todayNZST() }])).toMatch(/days already worked keep/);
    });

    it('and so does a contract whose last day has passed', async () => {
        mockChangeContract.mockResolvedValue({ ...saved(26, [{ rate: 28, until: todayNZST() }]), end_date: '2026-02-28' });
        expect(await typeOver28('26')).toMatch(/days already worked keep/);
    });

    it.each([
        ['of a contract made today', '26', null],
        ['raised by mistake today, back to what it was', '25', [{ rate: 25, until: todayNZST() }]],
    ])('lowering the rate %s keeps nothing, and does not say so', async (_what, typed, history) => {
        expect(await changeRateFrom28(typed, history)).toBe('Hourly rate saved');
    });

    it('correcting an impossible rate from before the cap does not say that the days worked keep it', async () => {
        render(<ContractsTab employees={[{ ...employee, hourly_rate: 2550 } as Employee]} summary={summary} />);
        fireEvent.click(screen.getByText('2550').closest('button')!);
        fireEvent.change(screen.getByDisplayValue('2550'), { target: { value: '25.50' } });
        fireEvent.keyDown(screen.getByDisplayValue('25.50'), { key: 'Enter' });
        expect(await screen.findByText(/Hourly rate saved$/)).toBeInTheDocument();
    });

    it('a contract with an impossible rate says to correct it, not the database text', async () => {
        // Como lo da supabase-js: un objeto, no un Error
        mockChangeContract.mockRejectedValue({ code: '23514', message: 'new row for relation "contracts" violates check constraint "contracts_hourly_rate_range"' });
        render(<ContractsTab employees={[employee]} summary={summary} />);
        typeRate('25');
        expect(await screen.findByText(/Alice.*25\.50.*\$200/)).toBeInTheDocument();
    });

    // Salía «Hourly rate cannot be below the NZ minimum wage» con la app en español
    it('a rate below the legal minimum: says so in the language of the app, with the amount', async () => {
        await loadLocale('es');
        setCurrentLocale('es');
        const { changeContract } = await vi.importActual<typeof import('@/services/hhrr.service')>('@/services/hhrr.service');
        mockChangeContract.mockImplementation(changeContract);
        try {
            render(<ContractsTab employees={[employee]} summary={summary} />);
            typeRate('20');
            expect(await screen.findByText(/Alice.*salario mínimo.*\$23\.95/)).toBeInTheDocument();
        } finally {
            setCurrentLocale('en');
        }
    });

    it.each(['2550', 'abc', '1e9', '25.505'])('%s is refused with the reason and nothing is sent', (typed) => {
        render(<ContractsTab employees={[employee]} summary={summary} />);
        typeRate(typed);
        expect(screen.getByText(/Alice.*25\.50.*\$200/)).toBeInTheDocument();
        expect(mockChangeContract).not.toHaveBeenCalled();
    });

    it('0 reaches the legal minimum check instead of saying it was saved', async () => {
        mockChangeContract.mockRejectedValue(new Error('Hourly rate cannot be below the NZ minimum wage ($23.95/h)'));
        render(<ContractsTab employees={[employee]} summary={summary} />);
        typeRate('0');
        await waitFor(() => expect(mockChangeContract).toHaveBeenCalledWith('c-e1', { hourly_rate: 0 }, 'v1'));
        expect(await screen.findByText(/minimum wage/)).toBeInTheDocument();
    });

    it('leaving it empty changes nothing and says nothing', () => {
        render(<ContractsTab employees={[employee]} summary={summary} />);
        typeRate('');
        expect(mockChangeContract).not.toHaveBeenCalled();
        expect(screen.queryByRole('button', { name: 'Dismiss notification' })).toBeNull();
        expect(screen.getByText('23.95')).toBeTruthy();
    });

    it('new contract: the proposed rate is the legal minimum of its start date; a typed one stays', () => {
        render(<ContractsTab employees={[{ ...employee, contract_id: undefined } as unknown as Employee]} summary={summary} />);
        fireEvent.click(screen.getByText('Create contract'));
        const rate = screen.getByLabelText('Hourly rate ($)') as HTMLInputElement;
        const start = screen.getByLabelText('Start');
        fireEvent.change(start, { target: { value: '2026-03-02' } });
        expect(rate.value).toBe('23.5');
        fireEvent.change(start, { target: { value: '2026-04-01' } });
        expect(rate.value).toBe('23.95');
        fireEvent.change(rate, { target: { value: '26' } });
        fireEvent.change(start, { target: { value: '2026-03-02' } });
        expect(rate.value).toBe('26');
    });

    it('new contract: same reading of the rate', async () => {
        render(<ContractsTab employees={[{ ...employee, contract_id: undefined } as unknown as Employee]} summary={summary} />);
        fireEvent.click(screen.getByText('Create contract'));
        const rate = screen.getByLabelText('Hourly rate ($)') as HTMLInputElement;
        fireEvent.change(rate, { target: { value: '2550' } });
        fireEvent.click(screen.getByText('Save contract'));
        expect(screen.getByText(/\$200/)).toBeInTheDocument();
        expect(mockSaveNewContract).not.toHaveBeenCalled();
        fireEvent.change(rate, { target: { value: '25,50' } });
        fireEvent.click(screen.getByText('Save contract'));
        await waitFor(() => expect(mockSaveNewContract).toHaveBeenCalledWith(expect.objectContaining({ hourly_rate: 25.5 }, 'v1')));
    });
});
