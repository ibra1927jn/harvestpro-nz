/**
 * manage-admin: solo admin cambia roles y da de baja / alta; el cambio se
 * aplica de verdad (y si no hay nadie a quien aplicarlo, no se responde
 * "success"); una cuenta dada de baja queda baneada en Auth, sin sesiones,
 * y deja de pasar requireRole. reset_2fa quita el autenticador de otra persona
 * y cierra sus sesiones.
 */
import { assert, assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { call, cleanupAll, loginAal1, makeOrchard, makeUser, must, service, show, testOpts } from './_helpers.ts'

Deno.test({ name: 'manage-admin', ...testOpts, fn: async t => {
    try {
        const orchard = await makeOrchard()
        const admin = await makeUser('admin', { orchardId: orchard })
        const manager = await makeUser('manager', { orchardId: orchard })
        const target = await makeUser('runner', { orchardId: orchard })
        const roleOf = async (id: string) =>
            must(await service.from('users').select('role, is_active').eq('id', id).single(), 'role').data!

        await t.step('admin changes a role; audited with the admin as author', async () => {
            const r = await call('manage-admin', { token: admin.token, body: { action: 'update_role', user_id: target.id, new_role: 'team_leader' } })
            assertEquals(r.status, 200, show(r))
            assertEquals((await roleOf(target.id)).role, 'team_leader')
            const { data } = must(await service.from('audit_logs').select('user_id, new_values')
                .eq('record_id', target.id).eq('new_values->>event', 'user_role_changed'), 'audit')
            assertEquals(data!.map(a => [a.user_id, a.new_values.role]), [[admin.id, 'team_leader']])
        })

        await t.step('a manager cannot change roles (and nothing changes)', async () => {
            const r = await call('manage-admin', { token: manager.token, body: { action: 'update_role', user_id: target.id, new_role: 'admin' } })
            assertEquals(r.status, 403, show(r))
            assertEquals((await roleOf(target.id)).role, 'team_leader')
        })

        await t.step('an admin cannot modify their own account here', async () => {
            const r = await call('manage-admin', { token: admin.token, body: { action: 'update_role', user_id: admin.id, new_role: 'runner' } })
            assertEquals(r.status, 400, show(r))
            assertEquals((await roleOf(admin.id)).role, 'admin')
        })

        await t.step('unknown user → 404, not success', async () => {
            for (const action of ['update_role', 'deactivate', 'reactivate', 'reset_2fa']) {
                const r = await call('manage-admin', {
                    token: admin.token, body: { action, user_id: crypto.randomUUID(), new_role: 'runner' },
                })
                assertEquals(r.status, 404, `${action}: ${show(r)}`)
            }
        })

        await t.step('reset_2fa: only an admin with 2FA, never on oneself', async () => {
            const factors = async (id: string) =>
                must(await service.auth.admin.mfa.listFactors({ userId: id }), 'factors').data!.factors.length
            const has = await factors(manager.id)
            assert(has > 0, 'the manager has an authenticator')
            const aal1 = await loginAal1(admin.email, admin.password)
            for (const [token, user_id, status] of [
                [aal1, manager.id, 403], [manager.token, admin.id, 403], [admin.token, admin.id, 400],
            ] as const) {
                const r = await call('manage-admin', { token, body: { action: 'reset_2fa', user_id } })
                assertEquals(r.status, status, show(r))
            }
            assertEquals(await factors(manager.id), has)

            const r = await call('manage-admin', { token: admin.token, body: { action: 'reset_2fa', user_id: manager.id } })
            assertEquals(r.status, 200, show(r))
            assertEquals(await factors(manager.id), 0)
            // La sesión que tenía abierta ya no vale
            const old = await call('manage-admin', { token: manager.token, body: { action: 'deactivate', user_id: target.id } })
            assertEquals(old.status, 401, show(old))
            // Entra con su contraseña, sin 2FA: la app le pide configurarlo otra vez
            assert(await loginAal1(manager.email, manager.password))
            const { data } = must(await service.from('audit_logs').select('user_id')
                .eq('record_id', manager.id).eq('new_values->>event', 'user_2fa_reset'), 'audit')
            assertEquals(data!.map(a => a.user_id), [admin.id])
        })

        await t.step('deactivate → banned in Auth, sessions closed, locked out; reactivate → can sign in again', async () => {
            const before = await call('submit-audit-log', {
                token: target.token, body: { entries: [{ event_type: 'eft', severity: 'info', action: 'ping' }] },
            })
            assertEquals(before.status, 200, show(before))

            const off = await call('manage-admin', { token: admin.token, body: { action: 'deactivate', user_id: target.id } })
            assertEquals(off.status, 200, show(off))
            assertEquals((await roleOf(target.id)).is_active, false)
            // Sesión cerrada (401) o cuenta de baja (403): nunca 200
            const locked = await call('record-bucket', { token: target.token, body: { _warmup: true } })
            assert([401, 403].includes(locked.status), show(locked))
            // Ban en Auth (trigger trg_sync_auth_ban_with_active): no puede volver a entrar
            const { data: authUser } = await service.auth.admin.getUserById(target.id)
            assert(authUser.user?.banned_until && new Date(authUser.user.banned_until).getTime() > Date.now(), 'banned in Auth')
            await assertRejects(() => loginAal1(target.email, target.password))

            const on = await call('manage-admin', { token: admin.token, body: { action: 'reactivate', user_id: target.id } })
            assertEquals(on.status, 200, show(on))
            assertEquals((await roleOf(target.id)).is_active, true)
            // La sesión antigua se cerró al dar de baja: se entra otra vez
            const fresh = await loginAal1(target.email, target.password)
            const back = await call('record-bucket', { token: fresh, body: { _warmup: true } })
            assertEquals(back.status, 200, show(back))
        })
    } finally {
        await cleanupAll()
    }
} })
