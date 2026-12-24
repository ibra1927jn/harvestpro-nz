/**
 * hr-documents.repository — upload/list/delete + signed URL.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { supabase } from '@/services/supabase';
import { hrDocumentsRepository } from './hr-documents.repository';

function mockChain(result: { data?: unknown; error?: unknown }) {
    const chain: Record<string, unknown> = {
        select: vi.fn(() => chain),
        insert: vi.fn(() => chain),
        update: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        is: vi.fn(() => chain),
        not: vi.fn(() => chain),
        lte: vi.fn(() => chain),
        order: vi.fn(() => chain),
        single: vi.fn(() => chain),
        then: (onF?: (v: unknown) => unknown, onR?: (r: unknown) => unknown) =>
            Promise.resolve(result).then(onF, onR),
    };
    return chain;
}

beforeEach(() => {
    vi.restoreAllMocks();
});

describe('hrDocumentsRepository.listByOrchard', () => {
    it('devuelve array de docs no-eliminados, newest first', async () => {
        const fromSpy = vi.spyOn(supabase, 'from').mockReturnValue(
            mockChain({ data: [{ id: 'd1' }, { id: 'd2' }], error: null }) as never,
        );
        const res = await hrDocumentsRepository.listByOrchard('o1');
        expect(fromSpy).toHaveBeenCalledWith('hr_documents');
        expect(res).toHaveLength(2);
    });

    it('[] cuando data es null', async () => {
        vi.spyOn(supabase, 'from').mockReturnValue(mockChain({ data: null, error: null }) as never);
        expect(await hrDocumentsRepository.listByOrchard('o1')).toEqual([]);
    });

    it('throws cuando error', async () => {
        vi.spyOn(supabase, 'from').mockReturnValue(
            mockChain({ data: null, error: { message: 'rls' } }) as never,
        );
        await expect(hrDocumentsRepository.listByOrchard('o1')).rejects.toBeTruthy();
    });
});

describe('hrDocumentsRepository.upload', () => {
    it('rechaza archivos > 10 MB', async () => {
        const big = new File([new Uint8Array(11 * 1024 * 1024)], 'big.pdf', { type: 'application/pdf' });
        await expect(
            hrDocumentsRepository.upload(big, {
                orchardId: 'o1',
                userId: 'u1',
                documentType: 'work_visa',
                title: 'X',
            }),
        ).rejects.toThrow(/demasiado grande/);
    });

    it('an empty file (failed scan, still downloading) is not a document', async () => {
        const store = vi.spyOn(supabase.storage, 'from');
        await expect(hrDocumentsRepository.upload(new File([], 'signed.pdf', { type: 'application/pdf' }), {
            orchardId: 'o1', pickerId: 'p1', documentType: 'employment_agreement', title: 'Agreement', contractId: 'c1',
        })).rejects.toThrow(/empty/);
        expect(store).not.toHaveBeenCalled();
    });

    it('rechaza cuando no hay picker_id ni user_id', async () => {
        const file = new File(['x'], 'x.pdf');
        await expect(
            hrDocumentsRepository.upload(file, {
                orchardId: 'o1',
                documentType: 'work_visa',
                title: 'X',
            }),
        ).rejects.toThrow(/picker_id o user_id requerido/);
    });

    it('sube + inserta fila correctamente', async () => {
        const file = new File(['content'], 'doc.pdf', { type: 'application/pdf' });

        const uploadMock = vi.fn().mockResolvedValue({ error: null });
        const fromStorageMock = vi.spyOn(supabase.storage, 'from').mockReturnValue({
            upload: uploadMock,
            remove: vi.fn().mockResolvedValue({ error: null }),
        } as never);

        const insertChain = mockChain({ data: { id: 'new-doc', title: 'X' }, error: null });
        vi.spyOn(supabase, 'from').mockReturnValue(insertChain as never);

        const result = await hrDocumentsRepository.upload(file, {
            orchardId: 'o1',
            userId: 'u1',
            documentType: 'work_visa',
            title: 'X',
        });
        expect(fromStorageMock).toHaveBeenCalledWith('hr-documents');
        expect(uploadMock).toHaveBeenCalled();
        expect((result as { id: string }).id).toBe('new-doc');
    });

    it('rollback storage cuando insert falla', async () => {
        const file = new File(['x'], 'x.pdf');
        const removeMock = vi.fn().mockResolvedValue({ error: null });
        vi.spyOn(supabase.storage, 'from').mockReturnValue({
            upload: vi.fn().mockResolvedValue({ error: null }),
            remove: removeMock,
        } as never);

        vi.spyOn(supabase, 'from').mockReturnValue(
            mockChain({ data: null, error: { message: 'rls' } }) as never,
        );

        await expect(
            hrDocumentsRepository.upload(file, {
                orchardId: 'o1',
                userId: 'u1',
                documentType: 'work_visa',
                title: 'X',
            }),
        ).rejects.toBeTruthy();
        expect(removeMock).toHaveBeenCalled();
    });
});

/**
 * Almacén que se porta como el real: solo admite nombres ASCII, el nombre va en la
 * dirección (lo que sigue a «#» o «?» se pierde) y borrar exige el nombre exacto.
 */
function fakeStorage(files: string[] = []) {
    const VALID_KEY = /^(\w|\/|!|-|\.|\*|'|\(|\)| |&|\$|@|=|;|:|\+|,|\?)*$/;
    const store = { files: new Set(files), removeError: null as { message: string } | null };
    vi.spyOn(supabase.storage, 'from').mockReturnValue({
        upload: vi.fn(async (path: string) => {
            const key = decodeURIComponent(path.split(/[#?]/)[0]);
            if (!VALID_KEY.test(key)) return { error: new Error(`Invalid key: ${key}`) };
            store.files.add(key);
            return { error: null };
        }),
        remove: vi.fn(async (paths: string[]) => {
            if (store.removeError) return { data: null, error: store.removeError };
            return { data: paths.filter(p => store.files.delete(p)).map(name => ({ name })), error: null };
        }),
    } as never);
    return store;
}

describe('hrDocumentsRepository.upload: path in the store', () => {
    const uploadNamed = async (name: string) => {
        const store = fakeStorage();
        const chain = mockChain({ data: { id: 'd1' }, error: null });
        vi.spyOn(supabase, 'from').mockReturnValue(chain as never);
        await hrDocumentsRepository.upload(new File(['x'], name), { orchardId: 'o1', userId: 'u1', documentType: 'work_visa', title: name });
        const row = (chain.insert as ReturnType<typeof vi.fn>).mock.calls[0][0] as { storage_path: string; title: string };
        return { row, stored: [...store.files] };
    };

    it.each([
        ['Contrato José Pérez.pdf', '.pdf'],
        ['Māori Te Whānau visa.PDF', '.pdf'],
        ['Attestation n°3.jpeg', '.jpeg'],
        ['Visa [RSE] #2.pdf', '.pdf'],
        ['Visa 100%.pdf', '.pdf'],
        ['pasaporte', ''],
        ['Contrato v1. José', ''],
    ])('%s is stored under a neutral name, the same in the row and in the store', async (name, ext) => {
        const { row, stored } = await uploadNamed(name);
        expect(row.storage_path).toMatch(new RegExp(`^o1/work_visa/[0-9a-f-]{36}${ext.replace('.', '\\.')}$`));
        expect(stored).toEqual([row.storage_path]);
        // El nombre original solo queda en el título
        expect(row.title).toBe(name);
    });
});

describe('hrDocumentsRepository.softDelete', () => {
    it('removes the file and then marks the row as deleted', async () => {
        const store = fakeStorage(['o1/passport/a.pdf']);
        const chain = mockChain({ data: null, error: null });
        const from = vi.spyOn(supabase, 'from').mockReturnValue(chain as never);
        await hrDocumentsRepository.softDelete('d1', 'o1/passport/a.pdf');
        expect(store.files.size).toBe(0);
        expect(from).toHaveBeenCalledWith('hr_documents');
        expect(chain.eq).toHaveBeenCalledWith('id', 'd1');
    });

    // El cliente devuelve { error } en vez de lanzar: antes la ficha desaparecía y el
    // pasaporte se quedaba en el almacén sin que nadie lo supiera
    it('if the file cannot be removed it says so and keeps the row, and a retry works', async () => {
        const store = fakeStorage(['o1/passport/a.pdf']);
        store.removeError = { message: 'Failed to fetch' };
        const from = vi.spyOn(supabase, 'from').mockReturnValue(mockChain({ data: null, error: null }) as never);
        await expect(hrDocumentsRepository.softDelete('d1', 'o1/passport/a.pdf')).rejects.toMatchObject({ message: 'Failed to fetch' });
        expect(from).not.toHaveBeenCalled();
        store.removeError = null;
        await hrDocumentsRepository.softDelete('d1', 'o1/passport/a.pdf');
        expect(from).toHaveBeenCalled();
        expect(store.files.size).toBe(0);
    });

    it('a document whose file is already gone can still be deleted', async () => {
        fakeStorage([]);
        const from = vi.spyOn(supabase, 'from').mockReturnValue(mockChain({ data: null, error: null }) as never);
        await hrDocumentsRepository.softDelete('d1', 'o1/passport/a.pdf');
        expect(from).toHaveBeenCalled();
    });

    it('if the row cannot be marked it says so', async () => {
        fakeStorage(['o1/passport/a.pdf']);
        vi.spyOn(supabase, 'from').mockReturnValue(mockChain({ data: null, error: { message: 'rls' } }) as never);
        await expect(hrDocumentsRepository.softDelete('d1', 'o1/passport/a.pdf')).rejects.toBeTruthy();
    });

    it.each([
        ['o1/work_visa/170-Visa #2.pdf', 'o1/work_visa/170-Visa '],
        ['o1/work_visa/171-Visa?.pdf', 'o1/work_visa/171-Visa'],
        ['o1/work_visa/172-Visa%20B.pdf', 'o1/work_visa/172-Visa B.pdf'],
    ])('files stored before with a cut name (%s) are removed too', async (inRow, inStore) => {
        const store = fakeStorage([inStore, 'o1/work_visa/other.pdf']);
        vi.spyOn(supabase, 'from').mockReturnValue(mockChain({ data: null, error: null }) as never);
        await hrDocumentsRepository.softDelete('d1', inRow);
        expect([...store.files]).toEqual(['o1/work_visa/other.pdf']);
    });
});

describe('hrDocumentsRepository.getSignedUrl', () => {
    it('devuelve signed URL', async () => {
        vi.spyOn(supabase.storage, 'from').mockReturnValue({
            createSignedUrl: vi
                .fn()
                .mockResolvedValue({ data: { signedUrl: 'https://signed.url/abc' }, error: null }),
        } as never);
        const url = await hrDocumentsRepository.getSignedUrl('x/y.pdf');
        expect(url).toBe('https://signed.url/abc');
    });

    it('throws on error', async () => {
        vi.spyOn(supabase.storage, 'from').mockReturnValue({
            createSignedUrl: vi.fn().mockResolvedValue({ data: null, error: { message: 'nope' } }),
        } as never);
        await expect(hrDocumentsRepository.getSignedUrl('p')).rejects.toBeTruthy();
    });
});

describe('hrDocumentsRepository.listExpiringSoon', () => {
    it('filtra por expires_at <= cutoff', async () => {
        const chain = mockChain({ data: [{ id: 'd1' }], error: null });
        vi.spyOn(supabase, 'from').mockReturnValue(chain as never);
        const result = await hrDocumentsRepository.listExpiringSoon('o1', 30);
        expect(result).toHaveLength(1);
    });
});
