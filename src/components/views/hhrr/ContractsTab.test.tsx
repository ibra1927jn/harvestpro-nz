/**
 * ContractsTab — Deep render + interaction tests
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mockChangeContract = vi.fn();
const mockSaveNewContract = vi.fn();
const mockUploadSignedContract = vi.fn();
const mockSignedDocumentUrl = vi.fn();

vi.mock('@/services/hhrr.service', () => ({
    changeContract: (...args: unknown[]) => mockChangeContract(...args),
    saveNewContract: (...args: unknown[]) => mockSaveNewContract(...args),
    uploadSignedContract: (...args: unknown[]) => mockUploadSignedContract(...args),
    signedDocumentUrl: (...args: unknown[]) => mockSignedDocumentUrl(...args),
}));
vi.mock('@/context/AuthContext', () => ({
    useAuth: () => ({ appUser: { id: 'hr-1', role: 'hr_admin' } }),
}));

vi.mock('@/components/ui/FilterBar', () => ({
    default: ({ searchPlaceholder, searchValue, onSearchChange, filters }: any) => (
        <input
            data-testid="filter-bar"
            placeholder={searchPlaceholder}
            value={searchValue || ''}
            data-filters={JSON.stringify(filters)}
            onChange={(e: any) => onSearchChange(e.target.value)}
        />
    ),
}));

vi.mock('@/components/ui/InlineEdit', () => ({
    default: ({ value }: any) => <span data-testid="inline-edit">{value}</span>,
}));

import ContractsTab from './ContractsTab';
import { ChangedMeanwhileError } from '@/utils/changedMeanwhileError';

const makeEmployee = (id: string, name: string, contractType: string, contractEnd: string, status = 'active', withContract = true) => ({
    id, full_name: name, name, orchard_id: 'o1', ...(withContract ? { contract_id: `c-${id}` } : {}), email: `${name.toLowerCase()}@test.com`, role: 'picker',
    contract_type: contractType,
    contract_start: '2025-01-01',
    contract_end: contractEnd,
    hourly_rate: 23.95,
    status,
    visa_status: 'not_recorded',
    source: 'staff',
}) as any;

const makeSummary = (pendingContracts = 0) => ({
    activeWorkers: 3,
    pendingContracts,
    payrollThisWeek: 5000,
    complianceAlerts: 0,
});

const pdf = (name = 'signed.pdf', size = 10) => new File([new Uint8Array(size)], name, { type: 'application/pdf' });

describe('ContractsTab', () => {
    const employees = [
        makeEmployee('e1', 'Alice', 'permanent', '2027-12-31'),
        makeEmployee('e2', 'Bob', 'seasonal', '2026-04-30'),
        makeEmployee('e3', 'Charlie', 'casual', '2026-03-15', 'terminated'),
    ];

    const defaultProps = {
        employees,
        summary: makeSummary(),
        onRefresh: vi.fn(),
    };

    beforeEach(() => vi.clearAllMocks());

    it('renders contract type badges', () => {
        render(<ContractsTab {...defaultProps} />);
        expect(screen.getByText('Permanent')).toBeTruthy();
        expect(screen.getByText('Seasonal')).toBeTruthy();
    });

    it('renders filter bar', () => {
        render(<ContractsTab {...defaultProps} />);
        expect(screen.getByTestId('filter-bar')).toBeTruthy();
    });

    it('filters offer the whole contract-type and status domains with counts', () => {
        render(<ContractsTab {...defaultProps} />);
        const filters = JSON.parse(screen.getByTestId('filter-bar').getAttribute('data-filters')!);
        expect(filters[0].options).toEqual([
            { value: 'permanent', count: 1 }, { value: 'seasonal', count: 1 }, { value: 'casual', count: 1 },
        ]);
        expect(filters[1].options).toEqual([
            { value: 'active', count: 2 }, { value: 'on_leave', count: 0 }, { value: 'pending', count: 0 }, { value: 'terminated', count: 1 },
        ]);
    });

    it('shows Renew button for active contracts', () => {
        render(<ContractsTab {...defaultProps} />);
        const renewBtns = screen.getAllByText('Renew');
        expect(renewBtns.length).toBeGreaterThanOrEqual(1);
    });

    it('shows Terminate button for active contracts', () => {
        render(<ContractsTab {...defaultProps} />);
        const terminateBtns = screen.getAllByText('Terminate');
        expect(terminateBtns.length).toBeGreaterThanOrEqual(1);
    });

    it('renews the real contract (by contract id, not the person id) and asks for the new PDF', async () => {
        mockChangeContract.mockResolvedValue(undefined);
        render(<ContractsTab {...defaultProps} />);
        fireEvent.click(screen.getAllByText('Renew')[0]);
        // Sin PDF: se renueva igual y se avisa de que falta la copia firmada
        fireEvent.click(screen.getByText('Confirm renewal'));
        await waitFor(() => expect(mockChangeContract).toHaveBeenCalledWith('c-e1', expect.objectContaining({ status: 'active' }), undefined));
        await waitFor(() => expect(defaultProps.onRefresh).toHaveBeenCalled());
        expect(mockUploadSignedContract).not.toHaveBeenCalled();
        expect(screen.getByText(/renewed.*No signed copy/i)).toBeInTheDocument();
    });

    it('renewing with a PDF uploads it linked to the same contract and the new end date', async () => {
        mockChangeContract.mockResolvedValue(undefined);
        mockUploadSignedContract.mockResolvedValue(undefined);
        const { container } = render(<ContractsTab {...defaultProps} />);
        fireEvent.click(screen.getAllByText('Renew')[0]);
        const dateInput = container.querySelector('[data-testid="renew-contract-form"] input[type="date"]') as HTMLInputElement;
        fireEvent.change(dateInput, { target: { value: '2028-06-30' } });
        const fileInput = container.querySelector('[data-testid="renew-contract-form"] input[type="file"]') as HTMLInputElement;
        fireEvent.change(fileInput, { target: { files: [pdf()] } });
        fireEvent.click(screen.getByText('Confirm renewal'));
        await waitFor(() => expect(mockUploadSignedContract).toHaveBeenCalledWith(
            expect.any(File),
            expect.objectContaining({ contractId: 'c-e1', orchardId: 'o1', endDate: '2028-06-30', uploadedBy: 'hr-1' })
        ));
        expect(mockChangeContract).toHaveBeenCalledWith('c-e1', { status: 'active', end_date: '2028-06-30' }, undefined);
    });

    it('shows the error when the renewal is not saved', async () => {
        mockChangeContract.mockRejectedValue(new Error('permission denied'));
        render(<ContractsTab {...defaultProps} />);
        fireEvent.click(screen.getAllByText('Renew')[0]);
        fireEvent.click(screen.getByText('Confirm renewal'));
        expect(await screen.findByText(/You do not have permission for this/)).toBeTruthy();
        expect(screen.queryByText(/permission denied/)).toBeNull();
        expect(defaultProps.onRefresh).not.toHaveBeenCalled();
    });

    // offices-7: la lista abierta desde antes de que un compañero lo terminara
    it('a contract changed by somebody else meanwhile: says so and reads the list again', async () => {
        mockChangeContract.mockRejectedValue(new ChangedMeanwhileError());
        render(<ContractsTab {...defaultProps} employees={[{ ...employees[0], contract_updated_at: 'v1' }]} />);
        fireEvent.click(screen.getByText('Renew'));
        fireEvent.click(screen.getByText('Confirm renewal'));
        await waitFor(() => expect(mockChangeContract).toHaveBeenCalledWith('c-e1', expect.objectContaining({ status: 'active' }), 'v1'));
        expect(await screen.findByText(/Somebody else changed this/)).toBeInTheDocument();
        expect(defaultProps.onRefresh).toHaveBeenCalledTimes(1);
    });

    it('two changes in a row here are not taken for a change of somebody else', async () => {
        mockChangeContract.mockResolvedValueOnce({ updated_at: 'v2' }).mockResolvedValueOnce({ updated_at: 'v3' });
        render(<ContractsTab {...defaultProps} employees={[{ ...employees[0], contract_updated_at: 'v1' }]} />);
        const renew = async (times: number) => {
            fireEvent.click(screen.getByText('Renew'));
            fireEvent.click(screen.getByText('Confirm renewal'));
            await waitFor(() => expect(defaultProps.onRefresh).toHaveBeenCalledTimes(times));
        };
        await renew(1);
        await renew(2);
        expect(mockChangeContract.mock.calls.map(c => c[2])).toEqual(['v1', 'v2']);
    });

    it('a contract that already ended still offers to renew it', () => {
        render(<ContractsTab {...defaultProps} employees={[{ ...employees[1], status: 'pending', missing_items: ['contract'] }]} />);
        expect(screen.getByText('Renew')).toBeTruthy();
        expect(screen.queryByText('Create contract')).toBeNull();
    });

    it('lets HR create a contract for someone without one', async () => {
        mockSaveNewContract.mockResolvedValue({ id: 'c-new' });
        render(<ContractsTab {...defaultProps} employees={[makeEmployee('e9', 'Dana', 'seasonal', '', 'active', false)]} />);
        expect(screen.queryByText('Renew')).toBeNull();
        fireEvent.click(screen.getByText('Create contract'));
        fireEvent.click(screen.getByText('Save contract'));
        await waitFor(() => expect(mockSaveNewContract).toHaveBeenCalledWith(
            expect.objectContaining({ employee_id: 'e9', orchard_id: 'o1', type: 'seasonal', created_by: 'hr-1' })
        ));
        expect(mockUploadSignedContract).not.toHaveBeenCalled();
    });

    it('ending a contract: Cancel takes the whole place of «Terminate», so a double tap ends nothing', () => {
        render(<ContractsTab {...defaultProps} employees={[makeEmployee('e1', 'Alice', 'permanent', '2027-12-31')]} />);
        const slot = (el: HTMLElement) => Array.from(el.parentElement!.children).indexOf(el);
        const terminate = screen.getByRole('button', { name: /Terminate/ });
        const [place, siblings] = [slot(terminate), terminate.parentElement!.children.length];
        expect(terminate).toHaveClass('flex-1');
        fireEvent.click(terminate);
        const cancel = screen.getByRole('button', { name: 'Cancel' });
        expect(slot(cancel)).toBe(place);
        expect(cancel.parentElement!.children.length).toBe(siblings);
        expect(cancel).toHaveClass('flex-1');
        // La pregunta dice de quién es el contrato
        expect(screen.getByText(/Alice.*ends today/)).toBeInTheDocument();
        // «Finalizar» parecía deshacer un contrato hecho por error, y sus días se siguen pagando a esa tarifa
        expect(screen.getByRole('alert')).toHaveTextContent('The days already worked keep this rate. If it was a mistake, end it and then create the right one with the same start (1 Jan 2025): it replaces this one.');
        expect(mockChangeContract).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
        expect(mockChangeContract).toHaveBeenCalledWith('c-e1', { status: 'terminated' }, undefined);
    });

    describe('signed copy (PDF)', () => {
        it('uploads the signed PDF when the contract is created, linked to the new contract', async () => {
            mockSaveNewContract.mockResolvedValue({ id: 'c-new' });
            mockUploadSignedContract.mockResolvedValue(undefined);
            const { container } = render(<ContractsTab {...defaultProps} employees={[makeEmployee('e9', 'Dana', 'seasonal', '', 'active', false)]} />);
            fireEvent.click(screen.getByText('Create contract'));
            const endInput = container.querySelectorAll('[data-testid="create-contract-form"] input[type="date"]')[1] as HTMLInputElement;
            fireEvent.change(endInput, { target: { value: '2027-03-31' } });
            const fileInput = container.querySelector('[data-testid="create-contract-form"] input[type="file"]') as HTMLInputElement;
            fireEvent.change(fileInput, { target: { files: [pdf()] } });
            fireEvent.click(screen.getByText('Save contract'));
            await waitFor(() => expect(mockUploadSignedContract).toHaveBeenCalledWith(
                expect.any(File),
                expect.objectContaining({ contractId: 'c-new', orchardId: 'o1', endDate: '2027-03-31', employee: expect.objectContaining({ id: 'e9' }) })
            ));
            await waitFor(() => expect(screen.getByText(/Contract created for Dana$/)).toBeInTheDocument());
            expect(defaultProps.onRefresh).toHaveBeenCalled();
        });

        it('keeps the contract and warns when the PDF upload fails', async () => {
            mockSaveNewContract.mockResolvedValue({ id: 'c-new' });
            mockUploadSignedContract.mockRejectedValue(new Error('storage down'));
            const { container } = render(<ContractsTab {...defaultProps} employees={[makeEmployee('e9', 'Dana', 'seasonal', '', 'active', false)]} />);
            fireEvent.click(screen.getByText('Create contract'));
            const fileInput = container.querySelector('[data-testid="create-contract-form"] input[type="file"]') as HTMLInputElement;
            fireEvent.change(fileInput, { target: { files: [pdf()] } });
            fireEvent.click(screen.getByText('Save contract'));
            await waitFor(() => expect(screen.getByText(/Contract created for Dana. The server did not accept it/)).toBeInTheDocument());
            expect(mockSaveNewContract).toHaveBeenCalledTimes(1);
            expect(defaultProps.onRefresh).toHaveBeenCalled();
        });

        it('rejects files that are not PDF or are over 10 MB before saving', () => {
            const { container } = render(<ContractsTab {...defaultProps} employees={[makeEmployee('e9', 'Dana', 'seasonal', '', 'active', false)]} />);
            fireEvent.click(screen.getByText('Create contract'));
            const fileInput = container.querySelector('[data-testid="create-contract-form"] input[type="file"]') as HTMLInputElement;
            fireEvent.change(fileInput, { target: { files: [new File(['x'], 'photo.png', { type: 'image/png' })] } });
            expect(screen.getByRole('alert').textContent).toBe('Only PDF files are accepted');
            const big = new File([new Uint8Array(11 * 1024 * 1024)], 'big.pdf', { type: 'application/pdf' });
            fireEvent.change(fileInput, { target: { files: [big] } });
            expect(screen.getByRole('alert').textContent).toBe('The PDF is larger than 10 MB');
            fireEvent.change(fileInput, { target: { files: [new File([], 'signed.pdf', { type: 'application/pdf' })] } });
            expect(screen.getByRole('alert').textContent).toMatch(/file is empty/);
        });

        it('warns "no signed copy" on contracts without a linked PDF and lets HR upload it', async () => {
            mockUploadSignedContract.mockResolvedValue(undefined);
            render(<ContractsTab {...defaultProps} employees={[makeEmployee('e2', 'Bob', 'seasonal', '2026-04-30')]} />);
            expect(screen.getByTestId('no-signed-copy-e2').textContent).toMatch(/No signed copy/);
            expect(screen.queryByText('View PDF')).toBeNull();
            fireEvent.change(screen.getByLabelText('Upload signed'), { target: { files: [pdf()] } });
            await waitFor(() => expect(mockUploadSignedContract).toHaveBeenCalledWith(
                expect.any(File),
                expect.objectContaining({ contractId: 'c-e2', endDate: '2026-04-30' })
            ));
            await waitFor(() => expect(screen.getByText(/Signed contract uploaded for Bob$/)).toBeInTheDocument());
            expect(defaultProps.onRefresh).toHaveBeenCalled();
        });

        it('a signed copy that was not uploaded says why, in words', async () => {
            mockUploadSignedContract.mockRejectedValue(new TypeError('Failed to fetch'));
            render(<ContractsTab {...defaultProps} employees={[makeEmployee('e2', 'Bob', 'seasonal', '2026-04-30')]} />);
            fireEvent.change(screen.getByLabelText('Upload signed'), { target: { files: [pdf()] } });
            expect(await screen.findByText(/Bob: No connection/)).toBeInTheDocument();
        });

        it('company documents not read: does not say the signed copy is missing', () => {
            render(<ContractsTab {...defaultProps} employees={[{ ...makeEmployee('e2', 'Bob', 'seasonal', '2026-04-30'), documents_unread: true }]} />);
            expect(screen.queryByTestId('no-signed-copy-e2')).toBeNull();
        });

        it('shows "View PDF" (signed URL) when the contract has its signed copy', async () => {
            mockSignedDocumentUrl.mockResolvedValue('https://signed.example/doc.pdf');
            const tab = { opener: window, location: { href: '' }, close: vi.fn() };
            const open = vi.spyOn(window, 'open').mockReturnValue(tab as never);
            const emp = { ...makeEmployee('e1', 'Alice', 'permanent', '2027-12-31'), contract_document: { id: 'd1', storage_path: 'o1/employment_agreement/x.pdf' } };
            render(<ContractsTab {...defaultProps} employees={[emp]} />);
            expect(screen.queryByTestId('no-signed-copy-e1')).toBeNull();
            fireEvent.click(screen.getByText('View PDF'));
            // La pestaña, en el propio toque (tras esperar al enlace el navegador la bloquea) y sin acceso a la app
            expect(open).toHaveBeenCalledWith('', '_blank');
            expect(tab.opener).toBeNull();
            await waitFor(() => expect(tab.location.href).toBe('https://signed.example/doc.pdf'));
            expect(mockSignedDocumentUrl).toHaveBeenCalledWith('o1/employment_agreement/x.pdf');
            open.mockRestore();
        });
    });

    it('"View PDF": says it when the browser blocks the tab, and closes it when there is no link', async () => {
        const emp = { ...makeEmployee('e1', 'Alice', 'permanent', '2027-12-31'), contract_document: { id: 'd1', storage_path: 'x.pdf' } };
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        mockSignedDocumentUrl.mockResolvedValue('https://signed.example/doc.pdf');
        render(<ContractsTab {...defaultProps} employees={[emp]} />);
        fireEvent.click(screen.getByText('View PDF'));
        expect(await screen.findByText(/blocked/)).toBeInTheDocument();

        const tab = { opener: window, location: { href: '' }, close: vi.fn() };
        open.mockReturnValue(tab as never);
        mockSignedDocumentUrl.mockRejectedValue(new Error('Failed to fetch'));
        fireEvent.click(screen.getByText('View PDF'));
        await waitFor(() => expect(tab.close).toHaveBeenCalled());
        expect(screen.getByText(/Couldn't open the PDF/)).toBeInTheDocument();
        open.mockRestore();
    });

    it('banner counts pending contracts (renewal or signed copy missing)', () => {
        render(<ContractsTab {...defaultProps} summary={makeSummary(4)} />);
        expect(screen.getByText('Contracts pending: 4 (renewal due or signed copy missing)')).toBeTruthy();
    });

    it('shows contract end dates', () => {
        render(<ContractsTab {...defaultProps} />);
        expect(screen.getByText(/2027/)).toBeTruthy();
    });

    it('renders with empty employees', () => {
        render(<ContractsTab employees={[]} summary={makeSummary()} />);
        expect(screen.getByTestId('filter-bar')).toBeTruthy();
    });
});
