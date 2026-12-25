/**
 * DocumentsTab — tests post-implementación (live, no stub).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import DocumentsTab from './DocumentsTab';
import { HR_DOCUMENT_MAX_BYTES, hrDocumentsRepository, type HRDocumentRow } from '@/repositories/hr-documents.repository';
import { I18nProvider, loadLocale, setCurrentLocale, type Locale } from '@/i18n';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { userRepository2 } from '@/repositories/user.repository';

vi.mock('@/stores/useHarvestStore', () => ({
    useHarvestStore: vi.fn(),
}));
vi.mock('@/context/AuthContext', () => ({
    useAuth: () => ({ appUser: { id: 'hr-1', role: 'hr_admin' } }),
}));
vi.mock('@/repositories/user.repository', () => ({
    userRepository2: {
        getStaff: vi.fn().mockResolvedValue([
            { id: 'p1', full_name: 'Juan Pérez', email: '', role: 'picker', active: true, orchard_id: 'orchard-1', code: 'LOC-1', source: 'staff' },
        ]),
    },
}));

beforeEach(() => {
    vi.restoreAllMocks();
    (useHarvestStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
        (sel: (s: unknown) => unknown) => sel({ orchard: { id: 'orchard-1', name: 'Farm A' } }),
    );
});

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('DocumentsTab', () => {
    it('muestra empty state cuando no hay docs', async () => {
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([]);
        render(<DocumentsTab />);
        await waitFor(() => expect(screen.getByTestId('hr-docs-empty')).toBeInTheDocument());
    });

    it('lista docs cuando hay datos', async () => {
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([
            {
                id: 'd1',
                orchard_id: 'orchard-1',
                picker_id: null,
                user_id: null,
                document_type: 'work_visa',
                title: 'Visa Juan',
                storage_path: 'orchard-1/work_visa/xxx.pdf',
                file_size_bytes: 1024 * 200,
                mime_type: 'application/pdf',
                expires_at: null,
                notes: null,
                uploaded_by: null,
                uploaded_at: '2026-04-18T10:00:00Z',
                deleted_at: null,
            },
        ]);
        render(<DocumentsTab />);
        await waitFor(() => expect(screen.getByTestId('hr-doc-d1')).toBeInTheDocument());
        expect(screen.getByText('Visa Juan')).toBeInTheDocument();
        expect(screen.getByText(/Work Visa/)).toBeInTheDocument();
    });

    it('badge "Vencido" cuando expires_at < today', async () => {
        const past = new Date(Date.now() - 10 * 24 * 3600_000).toISOString().slice(0, 10);
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([
            {
                id: 'd1', orchard_id: 'orchard-1', picker_id: null, user_id: null,
                document_type: 'passport', title: 'Passport X', storage_path: 'x',
                file_size_bytes: 100, mime_type: 'image/jpeg',
                expires_at: past, notes: null, uploaded_by: null,
                uploaded_at: '2026-04-18T00:00:00Z', deleted_at: null,
            },
        ]);
        render(<DocumentsTab />);
        await waitFor(() => expect(screen.getByText(/Expired \d+d/)).toBeInTheDocument());
    });

    it('badge amarillo "Expira en" cuando < 60 días', async () => {
        const soon = new Date(Date.now() + 30 * 24 * 3600_000).toISOString().slice(0, 10);
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([
            {
                id: 'd1', orchard_id: 'orchard-1', picker_id: null, user_id: null,
                document_type: 'work_visa', title: 'Visa soon', storage_path: 'x',
                file_size_bytes: 100, mime_type: 'application/pdf',
                expires_at: soon, notes: null, uploaded_by: null,
                uploaded_at: '2026-04-18T00:00:00Z', deleted_at: null,
            },
        ]);
        render(<DocumentsTab />);
        await waitFor(() => expect(screen.getByText(/Expires in \d+d/)).toBeInTheDocument());
    });

    it('click upload-btn abre modal', async () => {
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([]);
        render(<DocumentsTab />);
        await waitFor(() => expect(screen.getByTestId('hr-docs-upload-btn')).toBeInTheDocument());
        fireEvent.click(screen.getByTestId('hr-docs-upload-btn'));
        expect(screen.getByTestId('upload-submit')).toBeInTheDocument();
    });

    it('muestra banner cuando no hay orchardId', async () => {
        (useHarvestStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
            (sel: (s: unknown) => unknown) => sel({ orchard: null, loadState: { team: 'ok' } }),
        );
        render(<DocumentsTab />);
        expect(screen.getByText(/Select an orchard first/)).toBeInTheDocument();
    });

    it('no orchard because it could not be read: could not load, not "Select an orchard first"', () => {
        (useHarvestStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
            (sel: (s: unknown) => unknown) => sel({ orchard: null, loadState: { team: 'failed' } }),
        );
        render(<DocumentsTab />);
        expect(screen.queryByText(/Select an orchard first/)).toBeNull();
        expect(screen.getByTestId('could-not-load')).toBeInTheDocument();
    });

    it('people not read: the documents stay, it says the names are missing and Retry gets them', async () => {
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([
            {
                id: 'd1', orchard_id: 'orchard-1', picker_id: 'p1', user_id: null, contract_id: null,
                document_type: 'passport', title: 'Passport', storage_path: 'x',
                file_size_bytes: 100, mime_type: 'application/pdf', expires_at: null, notes: null, uploaded_by: null,
                uploaded_at: '2026-04-18T00:00:00Z', deleted_at: null,
            },
        ]);
        vi.mocked(userRepository2.getStaff).mockRejectedValueOnce(new Error('500'));
        render(<DocumentsTab />);
        expect(await screen.findByRole('alert')).toHaveTextContent(/could not be loaded/);
        expect(screen.getByTestId('hr-doc-d1')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
        await waitFor(() => expect(screen.getByTestId('hr-doc-d1')).toHaveTextContent('Juan Pérez'));
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('muestra error inline cuando list falla', async () => {
        vi.spyOn(hrDocumentsRepository, 'listAll').mockRejectedValue(new Error('rls denied'));
        render(<DocumentsTab />);
        expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load documents");
        expect(screen.getByRole('alert')).not.toHaveTextContent(/rls denied/);
        // No haber podido leer no es «no hay documentos»
        expect(screen.queryByTestId('hr-docs-empty')).toBeNull();
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([]);
        fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
        await waitFor(() => expect(screen.getByTestId('hr-docs-empty')).toBeInTheDocument());
    });

    it('a document that could not be deleted stays in the list, with a message to try again', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([
            {
                id: 'd1', orchard_id: 'orchard-1', picker_id: 'p1', user_id: null, contract_id: null,
                document_type: 'passport', title: 'Passport Juan', storage_path: 'orchard-1/passport/x.pdf',
                file_size_bytes: 100, mime_type: 'application/pdf', expires_at: null, notes: null, uploaded_by: null,
                uploaded_at: '2026-04-18T00:00:00Z', deleted_at: null,
            },
        ]);
        const softDelete = vi.spyOn(hrDocumentsRepository, 'softDelete').mockRejectedValueOnce(new Error('Failed to fetch'));
        render(<DocumentsTab />);
        fireEvent.click(await screen.findByTestId('hr-doc-delete-d1'));
        expect(await screen.findByRole('alert')).toHaveTextContent('"Passport Juan" was not deleted. It is still in the list: try again.');
        expect(screen.getByTestId('hr-doc-d1')).toBeInTheDocument();

        softDelete.mockResolvedValueOnce(undefined);
        fireEvent.click(screen.getByTestId('hr-doc-delete-d1'));
        await waitFor(() => expect(screen.queryByTestId('hr-doc-d1')).toBeNull());
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('uploads the document for the chosen employee (picker → picker_id)', async () => {
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([]);
        const upload = vi.spyOn(hrDocumentsRepository, 'upload').mockResolvedValue({} as never);
        render(<DocumentsTab />);
        await waitFor(() => expect(screen.getByTestId('hr-docs-empty')).toBeInTheDocument());
        fireEvent.click(screen.getByTestId('hr-docs-upload-btn'));
        await waitFor(() => expect(screen.getByText('Juan Pérez (LOC-1)')).toBeInTheDocument());
        // Sin persona elegida no deja subir
        fireEvent.click(screen.getByTestId('upload-submit'));
        expect(await screen.findByText(/Employee, file and title are required/)).toBeInTheDocument();

        fireEvent.change(screen.getByTestId('upload-person'), { target: { value: 'p1' } });
        const file = new File(['x'], 'visa.pdf', { type: 'application/pdf' });
        fireEvent.change(screen.getByTestId('upload-file'), { target: { files: [file] } });
        fireEvent.change(screen.getByTestId('upload-title'), { target: { value: 'Visa Juan' } });
        fireEvent.change(screen.getByTestId('upload-type'), { target: { value: 'work_visa' } });
        fireEvent.click(screen.getByTestId('upload-submit'));
        await waitFor(() => expect(upload).toHaveBeenCalledWith(file, expect.objectContaining({
            pickerId: 'p1', userId: null, orchardId: 'orchard-1', documentType: 'work_visa', uploadedBy: 'hr-1',
        })));
    });

    it('an empty file is not uploaded, and it says why', async () => {
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([]);
        const upload = vi.spyOn(hrDocumentsRepository, 'upload').mockResolvedValue({} as never);
        render(<DocumentsTab />);
        fireEvent.click(await screen.findByTestId('hr-docs-upload-btn'));
        fireEvent.change(await screen.findByTestId('upload-person'), { target: { value: 'p1' } });
        fireEvent.change(screen.getByTestId('upload-file'), { target: { files: [new File([], 'visa.pdf', { type: 'application/pdf' })] } });
        fireEvent.change(screen.getByTestId('upload-title'), { target: { value: 'Visa Juan' } });
        fireEvent.click(screen.getByTestId('upload-submit'));
        expect(await screen.findByText(/file is empty/)).toBeInTheDocument();
        expect(upload).not.toHaveBeenCalled();
    });

    // El contrato firmado se guarda con un título en inglés que pone la app
    it('the signed contract has its title in the language of the app, and is found by it', async () => {
        await loadLocale('es');
        setCurrentLocale('es');
        const doc = { picker_id: 'p1', user_id: null, storage_path: 'x', file_size_bytes: 5, expires_at: null };
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([
            { ...doc, id: 'd1', document_type: 'employment_agreement', title: 'Employment agreement — Juan Pérez' } as HRDocumentRow,
            { ...doc, id: 'd2', document_type: 'work_visa', title: 'Visa' } as HRDocumentRow,
        ]);
        const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
        render(<I18nProvider><DocumentsTab /></I18nProvider>);
        expect(await screen.findByText('Contrato de trabajo — Juan Pérez')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('hr-doc-delete-d1'));
        expect(ask).toHaveBeenCalledWith('¿Eliminar «Contrato de trabajo — Juan Pérez»?');
        fireEvent.change(screen.getByPlaceholderText('Buscar por persona o título'), { target: { value: 'contrato' } });
        expect(screen.getByTestId('hr-doc-d1')).toBeInTheDocument();
        expect(screen.queryByTestId('hr-doc-d2')).toBeNull();
        setCurrentLocale('en');
    });

    describe('a document that is not uploaded', () => {
        afterEach(() => setCurrentLocale('en'));
        const uploadIt = async (file: File) => {
            vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([]);
            render(<I18nProvider><DocumentsTab /></I18nProvider>);
            fireEvent.click(await screen.findByTestId('hr-docs-upload-btn'));
            fireEvent.change(await screen.findByTestId('upload-person'), { target: { value: 'p1' } });
            fireEvent.change(screen.getByTestId('upload-file'), { target: { files: [file] } });
            fireEvent.change(screen.getByTestId('upload-title'), { target: { value: 'Visa Juan' } });
            fireEvent.click(screen.getByTestId('upload-submit'));
        };
        const big = Object.defineProperty(new File(['x'], 'visa.jpg'), 'size', { value: HR_DOCUMENT_MAX_BYTES + 1 });

        // Con la app en inglés salía «Archivo demasiado grande (max 10 MB)»
        it.each<[Locale, RegExp]>([['en', /too big.*10 MB/], ['es', /demasiado grande.*10 MB/], ['fr', /trop volumineux.*10 Mo/]])('too big, in %s', async (locale, text) => {
            await loadLocale(locale);
            setCurrentLocale(locale);
            const upload = vi.spyOn(hrDocumentsRepository, 'upload').mockResolvedValue({} as never);
            await uploadIt(big);
            expect(await screen.findByText(text)).toBeInTheDocument();
            expect(upload).not.toHaveBeenCalled();
        });

        it('refused by the server: why, without its codes', async () => {
            vi.spyOn(hrDocumentsRepository, 'upload').mockRejectedValue(new Error('new row violates row-level security policy for table "hr_documents"'));
            await uploadIt(new File(['x'], 'visa.pdf'));
            expect(await screen.findByText(/Couldn't upload the document. You do not have permission/)).toBeInTheDocument();
            expect(screen.queryByText(/row-level/)).toBeNull();
        });
    });

    describe('opening a document with slow signal', () => {
        const openIt = async () => {
            vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([
                { id: 'd1', picker_id: 'p1', user_id: null, document_type: 'work_visa', title: 'Visa', storage_path: 'x', file_size_bytes: 5, expires_at: null } as HRDocumentRow,
            ]);
            render(<DocumentsTab />);
            fireEvent.click(await screen.findByTestId('hr-doc-download-d1'));
        };

        it('the tab opens on the touch and gets the address when the link arrives', async () => {
            const tab = { opener: window, location: { href: '' }, close: vi.fn() };
            const open = vi.spyOn(window, 'open').mockReturnValue(tab as never);
            let answer: (url: string) => void = () => undefined;
            vi.spyOn(hrDocumentsRepository, 'getSignedUrl').mockReturnValue(new Promise(r => { answer = r; }));
            await openIt();
            expect(open).toHaveBeenCalledTimes(1);
            expect(tab.opener).toBeNull();
            answer('https://signed.example/visa.pdf');
            await waitFor(() => expect(tab.location.href).toBe('https://signed.example/visa.pdf'));
            expect(screen.queryByRole('alert')).toBeNull();
        });

        it('no link: says the document did not open, without the text of the server', async () => {
            vi.spyOn(window, 'open').mockReturnValue({ opener: window, location: { href: '' }, close: vi.fn() } as never);
            vi.spyOn(hrDocumentsRepository, 'getSignedUrl').mockRejectedValue(new Error('Object not found'));
            await openIt();
            expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't download the document");
        });

        it('blocked by the browser: it says so', async () => {
            vi.spyOn(window, 'open').mockReturnValue(null);
            vi.spyOn(hrDocumentsRepository, 'getSignedUrl').mockResolvedValue('https://signed.example/visa.pdf');
            await openIt();
            expect(await screen.findByRole('alert')).toHaveTextContent(/blocked/);
        });
    });

    it('a document that expired yesterday is expired since the morning (it said «Expires in 0d» until 13:00)', async () => {
        vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-31T09:00:00+13:00') });
        vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue([
            { id: 'd1', picker_id: 'p1', user_id: null, document_type: 'work_visa', title: 'Visa', storage_path: 'x', file_size_bytes: 5, expires_at: '2027-01-30' } as HRDocumentRow,
        ]);
        render(<DocumentsTab />);
        expect(await screen.findByText('Expired 1d')).toBeInTheDocument();
    });

    describe('con cientos de documentos', () => {
        const many = (n: number) => Array.from({ length: n }, (_, i) => ({
            id: `d${i}`, orchard_id: 'orchard-1', picker_id: i === 180 ? 'p1' : null, user_id: null, document_type: 'other',
            title: `Paper ${i}.`, storage_path: 'x', file_size_bytes: 100, mime_type: null, expires_at: null, notes: null,
            uploaded_by: null, uploaded_at: '2026-04-18T00:00:00Z', deleted_at: null, contract_id: null,
        })) as HRDocumentRow[];

        it('pinta 50, dice cuántos hay y enseña más al pedirlo', async () => {
            vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue(many(120));
            render(<DocumentsTab />);
            const more = await screen.findByTestId('hr-docs-more');
            expect(screen.getAllByTestId(/^hr-doc-d\d+$/)).toHaveLength(50);
            expect(more).toHaveTextContent('Show more (50 of 120)');
            fireEvent.click(more);
            fireEvent.click(screen.getByTestId('hr-docs-more'));
            expect(screen.getAllByTestId(/^hr-doc-d\d+$/)).toHaveLength(120);
            expect(screen.queryByTestId('hr-docs-more')).toBeNull();
        });

        it('busca por persona (sin tildes) y por título en TODOS, no solo en los pintados', async () => {
            vi.spyOn(hrDocumentsRepository, 'listAll').mockResolvedValue(many(200));
            render(<DocumentsTab />);
            const search = await screen.findByPlaceholderText('Search by person or title');
            fireEvent.change(search, { target: { value: 'juan perez' } });
            expect(screen.getAllByTestId(/^hr-doc-d\d+$/).map(e => e.dataset.testid)).toEqual(['hr-doc-d180']);
            fireEvent.change(search, { target: { value: 'paper 199' } });
            expect(screen.getByTestId('hr-doc-d199')).toBeInTheDocument();
            fireEvent.change(search, { target: { value: 'zzz' } });
            expect(screen.getByText('No documents match your search.')).toBeInTheDocument();
        });
    });
});
