/**
 * manage-admin (el handler real de la Edge Function) contra una BD en memoria:
 * quitar el 2FA a quien perdió el móvil del autenticador (auth-8). Quién puede lo
 * decide además la función de la BD (supabase/tests/security/99_reset_2fa.sql).
 * Los import por URL de Deno se sustituyen con vi.mock.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { fakeEdgeDb } from './fakeEdgeDb';

const edge = vi.hoisted(() => ({
    handler: null as ((req: Request) => Promise<Response>) | null,
    client: null as unknown,
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
    serve: (h: (req: Request) => Promise<Response>) => { edge.handler = h; },
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient: () => edge.client }));

const ADMIN = '11111111-1111-4111-8111-111111111111';
const MANAGER = '22222222-2222-4222-8222-222222222222';

type RpcAnswer = { data: unknown; error: { code?: string; message: string } | null };
let has2fa: boolean;
let resetAnswer: RpcAnswer;
let resets: unknown[];

/** Quien llama es la persona `role`; su sesión tiene 2FA o no (has2fa) */
function signedInAs(role: string) {
    edge.client = {
        ...fakeEdgeDb({ users: [{ id: ADMIN, role, is_active: true }] }, { id: ADMIN, email: 'a@test.nz' }),
        rpc: async (name: string, args?: unknown): Promise<RpcAnswer> => {
            if (name === 'mfa_satisfied') return { data: has2fa, error: null };
            resets.push([name, args]);
            return resetAnswer;
        },
    };
}

async function reset(userId: string) {
    const res = await edge.handler!(new Request('http://edge/manage-admin', {
        method: 'POST', headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_2fa', user_id: userId }),
    }));
    return { status: res.status, body: await res.json() as Record<string, unknown> };
}

beforeAll(async () => {
    vi.stubGlobal('Deno', { env: { get: () => 'http://edge' } });
    // Ruta en variable: tsc no sigue los import por URL de Deno
    const path = '../../../supabase/functions/manage-admin/index.ts';
    await import(/* @vite-ignore */ path);
});

beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    has2fa = true;
    resetAnswer = { data: 1, error: null };
    resets = [];
    signedInAs('admin');
});
afterEach(() => vi.restoreAllMocks());

describe('manage-admin: reset_2fa', () => {
    it('an admin with 2FA removes the authenticator of another person', async () => {
        const r = await reset(MANAGER);
        expect(r).toEqual({ status: 200, body: { success: true, user_id: MANAGER, factors_removed: 1 } });
        expect(resets).toEqual([['admin_reset_2fa', { p_user_id: MANAGER }]]);
    });

    it('says when the person had no 2FA', async () => {
        resetAnswer = { data: 0, error: null };
        expect((await reset(MANAGER)).body).toMatchObject({ success: true, factors_removed: 0 });
    });

    it.each(['manager', 'hr_admin', 'payroll_admin', 'runner'])('a %s cannot', async role => {
        signedInAs(role);
        expect((await reset(MANAGER)).status).toBe(403);
        expect(resets).toEqual([]);
    });

    it('an admin who only typed the password cannot', async () => {
        has2fa = false;
        expect((await reset(MANAGER)).status).toBe(403);
        expect(resets).toEqual([]);
    });

    // Con 2FA sin exigir (PC de desarrollo) quien lo rechaza es la función de la BD
    it('a refusal of the database is a 403, not a server error', async () => {
        resetAnswer = { data: null, error: { code: '42501', message: 'Not allowed' } };
        expect((await reset(MANAGER)).status).toBe(403);
    });

    it('never on oneself', async () => {
        expect((await reset(ADMIN)).status).toBe(400);
        expect(resets).toEqual([]);
    });

    it('unknown person → 404; database down → 503, to try again', async () => {
        resetAnswer = { data: null, error: { code: 'P0002', message: 'User not found' } };
        expect((await reset(MANAGER)).status).toBe(404);
        resetAnswer = { data: null, error: { message: 'fetch failed' } };
        expect((await reset(MANAGER)).status).toBe(503);
    });
});
