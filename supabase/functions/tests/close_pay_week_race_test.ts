/**
 * close-pay-week mientras los móviles siguen subiendo cosas de esa semana:
 *
 * - toda cubeta contestada «saved» está en la foto pagada (antes se leían las
 *   cubetas, se guardaba la foto y solo entonces se bloqueaba la semana);
 * - mientras se cierra, cubetas y fichajes de esa semana vuelven como
 *   pasajeros (retry / 503): el móvil los guarda y los reintenta;
 * - un cierre a medias no deja la semana bloqueada: la marca caduca, y se
 *   suelta si algo está pendiente;
 * - aprobar mientras se cierra dice que se está cerrando, también en lote;
 * - dos cierres a la vez: el segundo recibe 409;
 * - dos personas la reabren a la vez: solo una lo hace (y queda su motivo).
 * Necesita la migración 20261224030000_pay_week_closing.
 */
import { assert, assertEquals, assertStringIncludes } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
    addDays, call, cleanupAll, makeOrchard, makePicker, makeUser, must, nzTime, onCleanup, randomMonday, service, show, testOpts,
} from './_helpers.ts'

type Batch = { results: { id: string; status: string; reason?: string }[] }
type Close = { closed?: boolean; reason?: string }

Deno.test({ name: 'close-pay-week: nothing saved is left out of the paid snapshot', ...testOpts, fn: async t => {
    try {
        const orchard = await makeOrchard({ piece_rate: 6.5 })
        const payroll = await makeUser('payroll_admin', { orchardId: orchard })
        const runner = await makeUser('runner', { orchardId: orchard })
        const manager = await makeUser('manager', { orchardId: orchard })
        const picker = await makePicker(orchard)
        const monday = randomMonday(2016)
        const day = addDays(monday, 1)
        onCleanup(() => service.from('pay_weeks').delete().eq('week_start', monday))
        const { data: att } = must(await service.from('daily_attendance').insert({
            picker_id: picker.id, orchard_id: orchard, date: day, status: 'present',
            check_in: nzTime(day, '07:00'), check_out: nzTime(day, '15:00'),
            verified_by: payroll.id, verified_at: new Date().toISOString(),
        }).select('id').single(), 'attendance')

        const close = () => call<Close>('close-pay-week', { token: payroll.token, body: { action: 'close', week_start: monday } })
        const scan = (n: number) => call<Batch>('record-bucket', { token: runner.token, body: { scans: [{
            id: crypto.randomUUID(), picker_id: picker.id, orchard_id: orchard, quality_grade: 'A',
            scanned_at: new Date(Date.parse(nzTime(day, '08:00')) + n * 60_000).toISOString(),
        }] } })
        const status = (r: { json: Batch }) => r.json.results?.[0]?.status
        const reset = async () => {
            must(await service.from('pay_weeks').delete().eq('week_start', monday), 'reset week')
            must(await service.from('bucket_records').delete().eq('picker_id', picker.id), 'reset buckets')
        }

        await t.step('buckets uploaded while the week is being closed', async () => {
            let checked = 0
            for (let i = 0; i < 6; i++) {
                const uploads = Array.from({ length: 12 }, (_, n) => new Promise<{ json: Batch }>(resolve =>
                    setTimeout(() => resolve(scan(n)), n * 15)))
                const closed = await close()
                assertEquals(closed.json.closed, true, show(closed))
                const answers = (await Promise.all(uploads)).map(status)
                const { data: week } = must(await service.from('pay_weeks').select('snapshot').eq('week_start', monday).single(), 'week')
                const saved = answers.filter(s => s === 'saved').length
                const paid = (week!.snapshot as { summary: { total_buckets: number } }).summary.total_buckets
                assertEquals(paid, saved, `try ${i}: ${saved} buckets answered saved, ${paid} paid (${answers.join(' ')})`)
                checked++
                await reset()
            }
            assertEquals(checked, 6)
        })

        const begin = async (ttl: number): Promise<string> => {
            const { data } = must(await service.rpc('begin_pay_week_close', { p_week_start: monday, p_user: payroll.id, p_ttl_seconds: ttl }), 'begin')
            return data as string
        }
        const release = async (token: string) => must(await service.rpc('release_pay_week_close', { p_week_start: monday, p_token: token }), 'release')
        const correct = () => call('manage-attendance', { token: manager.token, body: {
            action: 'correct', attendance_id: att!.id, check_out: nzTime(day, '15:30'), reason: 'left half an hour later',
        } })

        await t.step('while closing: buckets and timesheets are asked to retry, a second close gets 409', async () => {
            const token = await begin(60)
            const bucket = await scan(100)
            assertEquals(status(bucket), 'retry', show(bucket))
            const fix = await correct()
            assertEquals(fix.status, 503, show(fix))
            assertStringIncludes(fix.text, 'PAY_WEEK_CLOSING')
            // Aprobar tampoco, y se dice por qué: sola (503) y en lote (motivo sin el texto de la BD)
            const one = await call('approve-timesheet', { token: payroll.token, body: { attendance_id: att!.id } })
            assertEquals(one.status, 503, show(one))
            const many = await call<{ results: { status: string; reason?: string }[] }>('approve-timesheet', {
                token: payroll.token, body: { items: [{ attendance_id: att!.id }, { attendance_id: crypto.randomUUID() }] },
            })
            assertEquals(many.json.results?.[0]?.status, 'error', show(many))
            for (const text of [one.text, many.json.results[0].reason ?? '']) {
                assertStringIncludes(text, 'PAY_WEEK_CLOSING: payroll is closing this pay week right now. Try again in a minute.')
            }
            assertEquals(many.json.results[1].status, 'error', show(many))
            const second = await close()
            assertEquals(second.status, 409, show(second))
            assertStringIncludes(second.text, 'PAY_WEEK_CLOSING')
            // Otra semana no se ve afectada
            const other = new Date(Date.parse(nzTime(addDays(monday, 8), '09:00'))).toISOString()
            const free = await call<Batch>('record-bucket', { token: runner.token, body: { scans: [{
                id: crypto.randomUUID(), picker_id: picker.id, orchard_id: orchard, quality_grade: 'A', scanned_at: other,
            }] } })
            assertEquals(status(free), 'saved', show(free))
            await release(token)
            assertEquals(status(await scan(101)), 'saved')
        })

        await t.step('a close that died midway: the mark expires and the week is open again', async () => {
            const stale = await begin(1)
            await new Promise(r => setTimeout(r, 1200))
            assertEquals(status(await scan(102)), 'saved')
            // El cierre muerto que llega tarde ya no puede guardar su foto
            const { error } = await service.rpc('finish_pay_week_close', {
                p_week_start: monday, p_token: stale, p_user: payroll.id, p_snapshot: {}, p_total: 0,
            })
            assert(error?.message.includes('PAY_WEEK_CLOSE_EXPIRED'), JSON.stringify(error))
            const { count } = await service.from('pay_weeks').select('id', { count: 'exact', head: true }).eq('week_start', monday)
            assertEquals(count, 0)
        })

        await t.step('something pending: not closed and writable again at once', async () => {
            must(await service.from('daily_attendance').update({ verified_by: null, verified_at: null }).eq('id', att!.id), 'unapprove')
            const r = await close()
            assertEquals(r.json.closed, false, show(r))
            assertEquals(r.json.reason, 'UNREVIEWED_HOURS')
            assertEquals(status(await scan(103)), 'saved')
        })

        await t.step('two people reopen it at once: only one does, with its reason and one audit line', async () => {
            const admins = [await makeUser('payroll_admin', { orchardId: orchard }), await makeUser('payroll_admin', { orchardId: orchard })]
            for (let i = 0; i < 4; i++) {
                must(await service.from('pay_weeks').delete().eq('week_start', monday), 'reset week')
                const { data: week } = must(await service.from('pay_weeks').insert({
                    week_start: monday, week_end: addDays(monday, 6), status: 'closed', closed_at: new Date().toISOString(), snapshot: {},
                }).select('id').single(), 'closed week')
                onCleanup(() => service.from('audit_logs').delete().eq('record_id', week!.id))
                const answers = await Promise.all(admins.map(who => call('close-pay-week', {
                    token: who.token, body: { action: 'reopen', week_start: monday, reason: `reopened by ${who.id}` },
                })))
                assertEquals(answers.map(r => r.status).sort(), [200, 400], answers.map(show).join(' '))
                const { data: saved } = must(await service.from('pay_weeks').select('reopened_by, reopen_reason').eq('id', week!.id).single(), 'reopened')
                const winner = admins[answers.findIndex(r => r.status === 200)].id
                assertEquals(saved, { reopened_by: winner, reopen_reason: `reopened by ${winner}` })
                const { count } = await service.from('audit_logs').select('id', { count: 'exact', head: true })
                    .eq('record_id', week!.id).eq('new_values->>event', 'pay_week_reopened')
                assertEquals(count, 1)
            }
        })
    } finally {
        await cleanupAll()
    }
} })
