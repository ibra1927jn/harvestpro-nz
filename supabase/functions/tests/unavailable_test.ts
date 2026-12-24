/**
 * Fallos pasajeros del servidor (BD saturada, reinicio, red): 503, nunca 4xx.
 *
 * El móvil da por definitivo cualquier 400/403/404/409/422
 * (src/services/sync-queue/rejectedError.ts): si un corte de la BD contesta 400,
 * la entrada fichada sin red acaba en la cola de fallidos y esas horas no se
 * pagan. Los rechazos de negocio siguen con su 4xx.
 *
 * No necesita Supabase: fetch se sustituye por las respuestas de GoTrue y
 * PostgREST; el código es el de _shared.
 */
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { AttendanceInputSchema, AuthError, errorResponse, requireRole } from '../_shared/security.ts'
import { assertCanTouchPicker, loadAttendanceCaller } from '../_shared/attendance-access.ts'
import { dbFailure } from '../_shared/errors.ts'
import { fetchAllRows } from '../_shared/fetch-all-rows.ts'

const USER = '11111111-1111-4111-8111-111111111111'
const POOL_TIMEOUT = { code: 'PGRST003', message: 'Timed out acquiring connection from connection pool.', details: null, hint: null }

type Reply = { status: number; body: unknown } | 'network'
type Routes = { user?: Reply; users?: Reply; mfa?: Reply }

/** Ejecuta `fn` con las respuestas dadas; devuelve el estado que vería el móvil */
async function statusOf(routes: Routes, fn: () => Promise<unknown>): Promise<{ status: number; body: { error?: string; hint?: string } }> {
    const realFetch = globalThis.fetch
    const realError = console.error
    const env = ['SUPABASE_URL', 'SUPABASE_ANON_KEY'].map(k => [k, Deno.env.get(k)] as const)
    Deno.env.set('SUPABASE_URL', 'http://stub.local')
    Deno.env.set('SUPABASE_ANON_KEY', 'stub')
    console.error = () => {}
    globalThis.fetch = (input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : String(input)
        const reply = url.includes('/auth/v1/user') ? routes.user ?? { status: 200, body: { id: USER, email: 'a@b.c' } }
            : url.includes('/rpc/mfa_satisfied') ? routes.mfa ?? { status: 200, body: true }
            : routes.users ?? { status: 200, body: [{ role: 'team_leader', is_active: true }] }
        if (reply === 'network') return Promise.reject(new TypeError('error sending request: connection refused'))
        return Promise.resolve(new Response(typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body), {
            status: reply.status, headers: { 'content-type': 'application/json' },
        }))
    }
    try {
        await fn()
        return { status: 200, body: {} }
    } catch (e) {
        const res = errorResponse(e, null, 'test')
        return { status: res.status, body: await res.json() }
    } finally {
        globalThis.fetch = realFetch
        console.error = realError
        for (const [k, v] of env) {
            if (v === undefined) Deno.env.delete(k)
            else Deno.env.set(k, v)
        }
    }
}

const request = () => new Request('http://x.local', { method: 'POST', headers: { Authorization: 'Bearer t' } })
const roleCheck = (routes: Routes, roles: Parameters<typeof requireRole>[1] = ['team_leader']) =>
    statusOf(routes, () => requireRole(request(), roles))

/** Consulta falsa: cualquier cadena de filtros acaba en `result` */
// deno-lint-ignore no-explicit-any
function dbReturning(result: { data: unknown; error: unknown }): any {
    const query: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok) }
    for (const m of ['select', 'eq', 'is', 'order', 'limit', 'single', 'maybeSingle']) query[m] = () => query
    return { from: () => query }
}

// GoTrue deja un temporizador de renovación: sin comprobación de fugas
const opts = { sanitizeOps: false, sanitizeResources: false }

Deno.test({ name: 'requireRole: an outage while checking the account answers 503, not a refusal', ...opts, fn: async t => {
    await t.step('connection pool exhausted reading the role (PGRST003)', async () => {
        assertEquals((await roleCheck({ users: { status: 504, body: POOL_TIMEOUT } })).status, 503)
    })
    await t.step('database restarting (57P03) and statement timeout (57014)', async () => {
        for (const code of ['57P03', '57014', '53300', '08006']) {
            const r = await roleCheck({ users: { status: 500, body: { code, message: 'x', details: null, hint: null } } })
            assertEquals(r.status, 503, code)
        }
    })
    await t.step('gateway answer without a database code', async () => {
        assertEquals((await roleCheck({ users: { status: 502, body: { message: 'An invalid response was received from the upstream server' } } })).status, 503)
    })
    await t.step('2FA check fails for the same reason', async () => {
        const r = await roleCheck({
            users: { status: 200, body: [{ role: 'manager', is_active: true }] },
            mfa: { status: 504, body: POOL_TIMEOUT },
        }, ['manager'])
        assertEquals(r.status, 503)
    })
    await t.step('auth server down, erroring or rate limited: not "expired token"', async () => {
        assertEquals((await roleCheck({ user: 'network' })).status, 503)
        for (const status of [500, 502, 503, 504, 429]) {
            assertEquals((await roleCheck({ user: { status, body: { msg: 'unavailable' } } })).status, 503, String(status))
        }
    })
    await t.step('the message says it is temporary and leaks no internals', async () => {
        const { body } = await roleCheck({ users: { status: 504, body: POOL_TIMEOUT } })
        assertEquals(body, { error: 'TEMPORARILY_UNAVAILABLE: the server could not finish this request. Please try again.' })
    })
} })

Deno.test({ name: 'requireRole: real refusals keep their status', ...opts, fn: async () => {
    assertEquals((await roleCheck({ user: { status: 403, body: { code: 'bad_jwt', msg: 'invalid JWT' } } })).status, 401)
    assertEquals((await roleCheck({ users: { status: 401, body: { code: 'PGRST303', message: 'JWT expired', details: null, hint: null } } })).status, 401)
    assertEquals((await roleCheck({ users: { status: 200, body: [{ role: 'runner', is_active: true }] } })).status, 403)
    assertEquals((await roleCheck({ users: { status: 200, body: [{ role: 'team_leader', is_active: false }] } })).status, 403)
} })

Deno.test('attendance scope: a failed lookup is 503, a missing account or another team is 403', async () => {
    const down = dbReturning({ data: null, error: POOL_TIMEOUT })
    assertEquals((await statusOf({}, () => loadAttendanceCaller(down, USER))).status, 503)
    const noRows = dbReturning({ data: null, error: { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object', details: 'The result contains 0 rows', hint: null } })
    assertEquals((await statusOf({}, () => loadAttendanceCaller(noRows, USER))).status, 403)

    const caller = () => ({ id: USER, role: 'team_leader', orchardId: 'o1', teamCache: new Map() })
    const target = { pickerId: 'p1', orchardId: 'o1' }
    assertEquals((await statusOf({}, () => assertCanTouchPicker(down, caller(), target))).status, 503)
    const otherTeam = dbReturning({ data: { id: 'p1', team_leader_id: 'someone-else' }, error: null })
    assertEquals((await statusOf({}, () => assertCanTouchPicker(otherTeam, caller(), target))).status, 403)
})

Deno.test('errorResponse: database error objects by their code', async () => {
    const asIs = (error: unknown) => statusOf({}, () => Promise.reject(error)).then(r => r.status)
    // fetchAllRows / fetchInChunks lanzan el objeto de error de PostgREST tal cual
    assertEquals(await asIs(await fetchAllRows(() => Promise.resolve({ data: null, error: POOL_TIMEOUT })).catch(e => e)), 503)
    assertEquals(await asIs({ code: '40P01', message: 'deadlock detected', details: null, hint: null }), 503)
    assertEquals(await asIs({ code: 'PGRST202', message: 'Could not find the function in the schema cache', details: null, hint: null }), 503)
    assertEquals(await asIs({ code: '23514', message: 'violates check constraint', details: null, hint: null }), 400)
    assertEquals(await asIs({ code: 'P0001', message: 'NOT_ALLOWED', details: null, hint: null }), 400)
    // Lo demás, como siempre
    assertEquals(await asIs(new Error('week_start must be a Monday')), 400)
    assertEquals(await asIs(new AuthError('DAY_CLOSED', 409)), 409)
    assertEquals(await asIs(await Promise.resolve().then(() => AttendanceInputSchema.parse({ action: 'x' })).catch(e => e)), 400)
    assertEquals(await asIs(await new Request('http://x', { method: 'POST', body: '{' }).json().catch(e => e)), 400)
})

Deno.test('errorResponse: a refusal says what is wrong without the tables of the database', async () => {
    const hintOf = (error: unknown) => statusOf({}, () => Promise.reject(error)).then(r => r.body.hint ?? '')
    const db = (code: string, message: string) => hintOf(dbFailure('Failed to create attendance', { code, message }))
    // Textos del motor: nombran tablas, columnas y reglas
    for (const [code, message] of [
        ['23503', 'insert or update on table "daily_attendance" violates foreign key constraint "daily_attendance_orchard_id_fkey"'],
        ['23514', 'new row for relation "daily_attendance" violates check constraint "daily_attendance_time_range"'],
        ['23505', 'duplicate key value violates unique constraint "daily_attendance_pkey"'],
        ['22P02', 'invalid input syntax for type uuid: "x"'],
        ['22P05', 'unsupported Unicode escape sequence'],
        ['22008', 'date/time field value out of range: "2026-02-30"'],
    ]) {
        assertEquals(await db(code, message), 'Failed to create attendance: some data is invalid or refers to something that no longer exists.', code)
    }
    // Los nuestros se leen tal cual; el de RLS lo reconoce el móvil (queueOwner.ts)
    for (const [code, message] of [
        ['P0001', 'Attendance record not found'],
        ['22023', 'SCAN_IN_FUTURE: the scan time is ahead of the server clock'],
        ['23505', 'Row 4 is already in block A'],
        ['42501', 'new row violates row-level security policy for table "bucket_records"'],
    ]) {
        assertEquals(await db(code, message), `Failed to create attendance: ${message}`, code)
    }
    // Zod: el campo y el motivo, no una lista en JSON
    const zod = await Promise.resolve().then(() => AttendanceInputSchema.parse({ action: 'check_out', attendance_id: 'x' })).catch(e => e)
    assertEquals(await hintOf(zod), 'attendance_id must be a valid UUID')
    const noText = await Promise.resolve().then(() => AttendanceInputSchema.parse({ action: 'check_in' })).catch(e => e)
    assertEquals((await hintOf(noText)).startsWith('picker_id: '), true)
})
