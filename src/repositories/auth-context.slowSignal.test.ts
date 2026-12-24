/**
 * Abrir la app con la conexión colgada (ni contesta ni falla): el service worker ya
 * no guarda el perfil (lleva correo y teléfono), así que lo pone la copia de Dexie.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { supabase } from '@/services/supabase';
import { db } from '@/services/db';
import { authContextRepository } from './auth-context.repository';
import { PROFILE_PATIENCE_MS } from './savedProfile';
import { isTransientProfileError } from '@/hooks/useAuthSession';

type Answer = { data: unknown; error: unknown };
const DAY = 24 * 60 * 60 * 1000;

/** Una petición que no contesta hasta que el test quiera */
function hangingRead() {
    let answer: (a: Answer) => void = () => undefined;
    const reply = new Promise<Answer>(resolve => { answer = resolve; });
    const chain: Record<string, unknown> = { then: reply.then.bind(reply) };
    for (const step of ['select', 'eq', 'maybeSingle']) chain[step] = () => chain;
    const from = vi.spyOn(supabase, 'from').mockReturnValue(chain as never);
    return { from, answer: (a: Answer) => answer(a) };
}
const saveCopy = (ageMs = 0) => db.auth_cache.put({
    id: 'u1', profile: { id: 'u1', full_name: 'Saved Jane', role: 'runner', orchard_id: 'o1' }, orchard_id: 'o1', cached_at: Date.now() - ageMs,
});

beforeEach(async () => {
    vi.restoreAllMocks();
    await db.auth_cache.clear();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true, advanceTimeDelta: 200 });
});
afterEach(async () => {
    vi.useRealTimers();
    await db.auth_cache.clear();
});

describe('getUserProfile with a connection that hangs', () => {
    it('opens with the saved profile after a few seconds, and a late answer is kept for next time', async () => {
        await saveCopy();
        const net = hangingRead();
        const opening = authContextRepository.getUserProfile('u1');
        await vi.advanceTimersByTimeAsync(PROFILE_PATIENCE_MS);
        const result = await opening;
        expect(result).toMatchObject({ data: { full_name: 'Saved Jane' }, error: null, fromCache: true });
        expect(net.from).toHaveBeenCalledTimes(1);

        net.answer({ data: { id: 'u1', full_name: 'Fresh Jane', orchard_id: 'o2' }, error: null });
        await vi.waitFor(async () => {
            expect(await db.auth_cache.get('u1')).toMatchObject({ orchard_id: 'o2', profile: { full_name: 'Fresh Jane' } });
        });
    });

    it('with a saved profile older than 7 days, or none, it keeps waiting for the server', async () => {
        for (const copy of [() => saveCopy(8 * DAY), () => db.auth_cache.clear()]) {
            await copy();
            const net = hangingRead();
            const opening = authContextRepository.getUserProfile('u1');
            await vi.advanceTimersByTimeAsync(PROFILE_PATIENCE_MS * 2);
            net.answer({ data: { id: 'u1', full_name: 'Fresh Jane' }, error: null });
            expect((await opening).data).toMatchObject({ full_name: 'Fresh Jane' });
        }
    });

    it('nothing saved and no answer: gives up after 20 s instead of a minute and a half, and a late answer is kept', async () => {
        const net = hangingRead();
        let result: Awaited<ReturnType<typeof authContextRepository.getUserProfile>> | undefined;
        void authContextRepository.getUserProfile('u1').then(r => { result = r; });
        await vi.advanceTimersByTimeAsync(15_000);
        expect(result).toBeUndefined();
        await vi.advanceTimersByTimeAsync(6_000);
        await vi.waitFor(() => expect(result).toMatchObject({ data: null, fromCache: false }));
        expect(net.from).toHaveBeenCalledTimes(1);
        expect(isTransientProfileError(result?.error)).toBe(true);
        net.answer({ data: { id: 'u1', full_name: 'Fresh Jane', orchard_id: 'o2' }, error: null });
        await vi.waitFor(async () => expect(await db.auth_cache.get('u1')).toMatchObject({ orchard_id: 'o2' }));
    });

    it('a server that answers in time wins over the saved profile', async () => {
        await saveCopy();
        const net = hangingRead();
        const opening = authContextRepository.getUserProfile('u1');
        await vi.advanceTimersByTimeAsync(PROFILE_PATIENCE_MS / 2);
        net.answer({ data: { id: 'u1', full_name: 'Fresh Jane' }, error: null });
        expect((await opening).data).toMatchObject({ full_name: 'Fresh Jane' });
    });
});

describe('the database of the phone does not answer (blocked by another tab, full)', () => {
    it('the server is enough to come in, and with neither it gives up', async () => {
        const never = new Promise<never>(() => undefined) as never;
        vi.spyOn(db.auth_cache, 'get').mockReturnValue(never);
        vi.spyOn(db.auth_cache, 'put').mockReturnValue(never);
        const net = hangingRead();
        let result: Awaited<ReturnType<typeof authContextRepository.getUserProfile>> | undefined;
        void authContextRepository.getUserProfile('u1').then(r => { result = r; });
        await vi.advanceTimersByTimeAsync(PROFILE_PATIENCE_MS + 100);
        net.answer({ data: { id: 'u1', full_name: 'Fresh Jane' }, error: null });
        await vi.advanceTimersByTimeAsync(3000);
        await vi.waitFor(() => expect(result).toMatchObject({ data: { full_name: 'Fresh Jane' } }));

        result = undefined;
        net.from.mockRestore();
        hangingRead();
        void authContextRepository.getUserProfile('u1').then(r => { result = r; });
        await vi.advanceTimersByTimeAsync(40_000);
        await vi.waitFor(() => expect(result).toMatchObject({ data: null }));
    });
});
