/**
 * provision-orchard (el handler real) contra una BD en memoria: la primera
 * empresa se crea entera o no se crea, y si otra alta llegó antes no queda
 * ninguna cuenta. Que de dos a la vez solo entre una lo garantiza la función de
 * la BD create_first_company (supabase/tests/security/99_two_people_at_once.sql).
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { fakeEdgeDb, type EdgeRow } from './fakeEdgeDb';

const edge = vi.hoisted(() => ({
    handler: null as ((req: Request) => Promise<Response>) | null,
    client: null as unknown,
}));

vi.mock('https://deno.land/std@0.210.0/http/server.ts', () => ({
    serve: (h: (req: Request) => Promise<Response>) => { edge.handler = h; },
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient: () => edge.client }));

const NEW_USER = '11111111-1111-4111-8111-111111111111';
const ORCHARD = '22222222-2222-4222-8222-222222222222';
type Failure = { code?: string; status?: number; message: string } | null;

let tables: Record<string, EdgeRow[]>;
let company: { data: string | null; error: Failure };
let accountError: Failure;
let deleted: string[];
let calls: string[];

async function signUp(extra: Record<string, unknown> = {}) {
    edge.client = {
        ...fakeEdgeDb(tables, { id: NEW_USER, email: 'a@test.nz' }),
        rpc: async (name: string) => { calls.push(name); return company; },
        auth: { admin: {
            createUser: async () => {
                calls.push('createUser');
                return accountError ? { data: { user: null }, error: accountError } : { data: { user: { id: NEW_USER } }, error: null };
            },
            deleteUser: async (id: string) => { deleted.push(id); return { error: null }; },
        } },
    };
    const res = await edge.handler!(new Request('http://edge/provision-orchard', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': crypto.randomUUID() },
        body: JSON.stringify({
            orchard_name: 'Kowhai', admin_email: 'a@test.nz', admin_password: 'Sup3r-secret', admin_name: 'Ana',
            accepted_terms: true, accepted_privacy: true, terms_version: '1', privacy_version: '1', ...extra,
        }),
    }));
    return { status: res.status, body: await res.json() as Record<string, unknown> };
}

beforeAll(async () => {
    vi.stubGlobal('Deno', { env: { get: () => 'http://edge' } });
    const path = '../../../supabase/functions/provision-orchard/index.ts';
    await import(/* @vite-ignore */ path);
});
beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    tables = {};
    company = { data: ORCHARD, error: null };
    accountError = null;
    deleted = [];
    calls = [];
});
afterEach(() => vi.restoreAllMocks());

describe('provision-orchard: the first company', () => {
    it('is created in one step of the database', async () => {
        const r = await signUp();
        expect(r).toMatchObject({ status: 201, body: { success: true, orchardId: ORCHARD, orchardName: 'Kowhai', userId: NEW_USER } });
        expect(calls).toEqual(['createUser', 'create_first_company']);
        expect(deleted).toEqual([]);
    });

    it('someone else signed up at the same moment: refused, and the new account is removed', async () => {
        company = { data: null, error: { code: '42501', message: 'INSTALLATION_SET_UP: this installation already has a company' } };
        const r = await signUp();
        expect(r.status).toBe(403);
        expect(r.body.error).toMatch(/already set up/);
        expect(deleted).toEqual([NEW_USER]);
    });

    it('the database refuses it: nothing is left and its text is not shown', async () => {
        company = { data: null, error: { code: '23514', message: 'new row for relation "orchards" violates check constraint' } };
        const r = await signUp();
        expect(r).toEqual({ status: 500, body: { error: 'Failed to create the company. Please try again.' } });
        expect(deleted).toEqual([NEW_USER]);
    });

    it('only the answer was lost: the company exists, so its admin is kept', async () => {
        company = { data: null, error: { message: 'fetch failed' } };
        tables.users = [{ id: NEW_USER, role: 'manager', orchard_id: ORCHARD }];
        expect(await signUp()).toMatchObject({ status: 201, body: { orchardId: ORCHARD } });
        expect(deleted).toEqual([]);
    });

    it('an email that already has an account is a 409, as GoTrue words it now', async () => {
        accountError = { status: 422, code: 'email_exists', message: 'A user with this email address has already been registered' };
        expect((await signUp()).status).toBe(409);
    });

    it('the account server is down: try again, not a refusal', async () => {
        accountError = { status: 500, message: 'Database error creating new user' };
        const r = await signUp();
        expect(r.status).toBe(503);
        expect(r.body.error).not.toMatch(/Database/);
    });

    it.each([
        ['a trillion rows', { total_rows: 1e12 }],
        ['a 5000 letter name', { orchard_name: 'x'.repeat(5000) }],
        ['a blank name', { orchard_name: '   ' }],
    ])('refuses %s before creating anything', async (_name, extra) => {
        expect((await signUp(extra)).status).toBe(400);
        expect(calls).toEqual([]);
    });
});
