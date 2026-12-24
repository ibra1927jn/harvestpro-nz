/**
 * Inspección con una raya de cobertura: la petición puede quedarse colgada y Android cerrar
 * la app mientras tanto. La inspección y su foto están en el móvil antes de la primera
 * petición, y las notas no esperan a que la foto acabe de subir.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const { me } = vi.hoisted(() => ({ me: '11111111-1111-4111-8111-111111111111' }));
const ORCHARD = 'e1337e6a-54cc-431c-9c00-980e8ea270a4';
vi.mock('@/stores/useHarvestStore', () => {
    const state = {
        crew: [{ id: 'p1', name: 'Alice', current_row: 7 }, { id: 'p2', name: 'Bob', current_row: 8 }],
        orchard: { id: 'e1337e6a-54cc-431c-9c00-980e8ea270a4', name: 'Test Orchard' },
        currentUser: { id: me, name: 'Inspector', role: 'qc_inspector' },
    };
    return { useHarvestStore: Object.assign(() => state, { getState: () => state }) };
});
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: me, role: 'qc_inspector' } }) }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { useQC } from './useQC';
import { db } from '@/services/db';
import { supabase } from '@/services/supabase';
import { syncService } from '@/services/sync.service';
import { qcRepository } from '@/repositories/qc.repository';
import { PENDING_FILES_MAX_BYTES } from '@/services/pending-uploads.service';

const photo = () => new Blob(['webp-bytes'], { type: 'image/webp' });
const uploadPhoto = vi.spyOn(qcRepository, 'uploadPhoto');
const insert = vi.spyOn(qcRepository, 'insert');
const saved = async (row: Record<string, unknown>) => ({ data: row, error: null }) as never;

/** Peticiones sin respuesta: al acabar cada test se cortan, como al perder la señal */
let hanging: ((e: Error) => void)[] = [];
const hangs = () => new Promise<never>((_, cut) => { hanging.push(cut); });

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
const waiting = async () => (await db.sync_queue.orderBy('timestamp').toArray()).map(i => i.payload);

function inspector() {
    const { result } = renderHook(() => useQC());
    /** Toca la nota y dice si se dio por guardada (o si sigue esperando al servidor) */
    const grade = async (person: number, blob?: Blob) => {
        act(() => result.current.setSelectedPicker(result.current.crew[person]));
        let answer: boolean | string = 'never answered';
        await act(async () => {
            answer = await Promise.race([
                result.current.handleGrade('B', blob),
                new Promise<string>(r => setTimeout(() => r('still waiting for the server'), 1500)),
            ]);
        });
        return answer;
    };
    return { result, grade };
}

beforeEach(async () => {
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: { user: { id: me } } }, error: null } as never);
    uploadPhoto.mockReset().mockImplementation(async path => path);
    insert.mockReset().mockImplementation(saved);
    await db.sync_queue.clear();
    await db.pending_files.clear();
    setOnline(true);
});
afterEach(async () => {
    uploadPhoto.mockReset().mockImplementation(async path => path);
    insert.mockReset().mockImplementation(saved);
    await db.sync_queue.clear();
    hanging.forEach(cut => cut(new TypeError('Failed to fetch')));
    hanging = [];
    await syncService.processQueue();
});

describe('an inspection with one bar of signal', () => {
    it('the photo never finishes uploading: photo and inspection are on the phone, and the next one can be graded', async () => {
        uploadPhoto.mockImplementation(hangs);
        const { result, grade } = inspector();
        expect(await grade(0, photo())).toBe(true);
        expect(result.current.isSubmitting).toBe(false);

        const [item] = await waiting();
        expect(item).toMatchObject({ picker_id: 'p1', grade: 'B', orchard_id: ORCHARD });
        expect(item.photo_path).toBe(`${ORCHARD}/${String(item.photo_path).split('/')[1]}/${String(item.id)}.webp`);
        expect(await db.pending_files.toCollection().primaryKeys()).toEqual([item.id]);
    });

    it('the server never answers: the inspection is on the phone too', async () => {
        insert.mockImplementation(hangs as never);
        const { grade } = inspector();
        expect(await grade(0)).toBe(true);
        expect(await waiting()).toEqual([expect.objectContaining({ picker_id: 'p1', grade: 'B', row_number: 7 })]);
    });

    it('a photo that does not finish does not hold back the next inspection; when it arrives nothing stays on the phone', async () => {
        let arrive = (): void => undefined;
        uploadPhoto.mockImplementation(path => new Promise(r => { arrive = () => r(path); }));
        const { result, grade } = inspector();
        await grade(0, photo());
        await grade(1);
        await vi.waitFor(() => expect(insert).toHaveBeenCalledWith(expect.objectContaining({ picker_id: 'p2' })));
        expect(await waiting()).toEqual([expect.objectContaining({ picker_id: 'p1' })]);

        arrive();
        await vi.waitFor(async () => expect(await waiting()).toEqual([]));
        const path = uploadPhoto.mock.calls[0][0];
        expect(insert).toHaveBeenLastCalledWith(expect.objectContaining({ picker_id: 'p1', photo_url: path }));
        expect(await db.pending_files.count()).toBe(0);
        // En la lista de hoy sale con su foto, sin volver a bajar nada
        expect(result.current.inspections.map(i => [i.picker_id, i.photo_url])).toEqual([['p2', null], ['p1', path]]);
    });

    it('no room for the photo, with signal: it is uploaded at once instead of being lost', async () => {
        await db.pending_files.put({ id: 'big', kind: 'chat', mime: 'application/pdf', size: PENDING_FILES_MAX_BYTES, iv: null, data: new ArrayBuffer(1), created_at: 0 });
        const { result, grade } = inspector();
        expect(await grade(0, photo())).toBe(true);
        expect(result.current.photoWarning).toBeNull();
        await vi.waitFor(() => expect(insert).toHaveBeenCalledWith(expect.objectContaining({ photo_url: uploadPhoto.mock.calls[0][0] })));
    });

    it('the phone cannot store anything: it is sent at once, and only said to be saved if the server has it', async () => {
        const put = vi.spyOn(db.sync_queue, 'put').mockRejectedValue(new Error('QuotaExceededError'));
        const { result, grade } = inspector();
        expect(await grade(0, photo())).toBe(true);
        expect(insert).toHaveBeenCalledWith(expect.objectContaining({ picker_id: 'p1', photo_url: uploadPhoto.mock.calls[0][0] }));
        expect(await db.pending_files.count()).toBe(0);

        insert.mockImplementation(async () => ({ data: null, error: { message: 'Failed to fetch' } }) as never);
        expect(await grade(1)).toBe(false);
        expect(result.current.gradeError).toMatch(/NOT saved/);
        put.mockRestore();
    });
});
