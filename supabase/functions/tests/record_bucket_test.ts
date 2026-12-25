/**
 * record-bucket: el libro de cubetas (de él sale la paga por pieza).
 *
 * Lote del móvil: saved / duplicate / rejected (+ motivo), el mismo id de
 * cliente dos veces = una sola fila, tarjeta → persona, día cerrado y semana
 * de pago cerrada rechazados, y un rechazo de permisos (otro huerto, persona
 * archivada) es definitivo: si volviera como "retry" el móvil lo reintentaría
 * para siempre.
 */
import { assert, assertEquals, assertStringIncludes } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
    call, cleanupAll, makeOrchard, makePicker, makeUser, must, nzTime, onCleanup, randomMonday,
    addDays, service, show, testOpts, seededToken,
} from './_helpers.ts'

type Result = { id: string | null; status: string; reason?: string }

async function sunriseOrchardId(): Promise<string> {
    // Huerto del seed (el de manager@/runner@)
    const { data } = must(await service.from('users').select('orchard_id').eq('email', 'manager@harvestpro.nz').single(), 'seed orchard')
    return data!.orchard_id as string
}

Deno.test({ name: 'record-bucket', ...testOpts, fn: async t => {
    try {
        const orchard = await makeOrchard()
        const otherOrchard = await makeOrchard()
        const runner = await makeUser('runner', { orchardId: orchard })
        const picker = await makePicker(orchard)
        const rotating = await makePicker(otherOrchard)   // trabaja hoy en otro huerto de la empresa
        const archived = await makePicker(orchard, { status: 'archived' })
        const seedOrchard = await sunriseOrchardId()
        const base = Date.now() - 60_000
        const at = (i: number) => new Date(base + i * 1000).toISOString()

        await t.step('batch: saved / duplicate / rejected with reasons; same client id twice = one row', async () => {
            const s1 = crypto.randomUUID()
            const scans = [
                { id: s1, picker_id: picker.badge, orchard_id: orchard, scanned_at: at(1), quality_grade: 'A' },
                { id: s1, picker_id: picker.badge, orchard_id: orchard, scanned_at: at(1), quality_grade: 'A' },
                { id: crypto.randomUUID(), picker_id: 'NO-SUCH-BADGE-' + crypto.randomUUID().slice(0, 4), orchard_id: orchard, scanned_at: at(2) },
                { id: crypto.randomUUID(), picker_id: picker.id, orchard_id: orchard, scanned_at: at(3), quality_grade: 'Z' },
                { id: crypto.randomUUID(), picker_id: picker.id, orchard_id: 'offline-orchard', scanned_at: at(4) },
                { id: crypto.randomUUID(), picker_id: rotating.badge, orchard_id: orchard, scanned_at: at(5) },
                { not_a: 'scan' },
            ]
            const r = await call('record-bucket', { token: runner.token, body: { scans } })
            assertEquals(r.status, 200, show(r))
            const res = r.json.results as Result[]
            assertEquals(res.map(x => x.status), ['saved', 'duplicate', 'rejected', 'rejected', 'rejected', 'saved', 'rejected'])
            assertStringIncludes(res[2].reason ?? '', 'UNKNOWN_BADGE')
            assertEquals(res[6].id, null)

            // Reenvío del mismo lote (el móvil no recibió la respuesta): nada nuevo
            const again = await call('record-bucket', { token: runner.token, body: { scans: [scans[0]] } })
            assertEquals((again.json.results as Result[])[0].status, 'duplicate')

            const { data } = must(await service.from('bucket_records').select('id, picker_id, scanned_by, orchard_id').eq('id', s1), 'read s1')
            assertEquals(data!.length, 1)
            assertEquals(data![0].picker_id, picker.id, 'badge resolved to the person')
            assertEquals(data![0].scanned_by, runner.id)

            // Tarjeta de alguien de otro huerto de la empresa: se resuelve igual
            const { data: rot } = must(await service.from('bucket_records').select('picker_id, orchard_id').eq('id', scans[5].id as string).single(), 'rot')
            assertEquals(rot!.picker_id, rotating.id)
            assertEquals(rot!.orchard_id, orchard)
        })

        await t.step('batch: a badge the database cannot even look up is rejected, not retried for ever; the reason is one sentence', async () => {
            const scans = [
                { id: crypto.randomUUID(), picker_id: 'A\u00001', orchard_id: orchard, scanned_at: at(6) },
                { id: crypto.randomUUID(), picker_id: picker.id, orchard_id: orchard, scanned_at: at(7), row_number: -2 },
                { id: crypto.randomUUID(), picker_id: crypto.randomUUID(), orchard_id: orchard, scanned_at: at(8) },
            ]
            const r = await call('record-bucket', { token: runner.token, body: { scans } })
            const res = r.json.results as Result[]
            assertEquals(res.map(x => x.status), ['rejected', 'rejected', 'rejected'], show(r))
            assertStringIncludes(res[1].reason ?? '', 'row_number: ')
            for (const x of res) assert(!/violates|_fkey|"code"/.test(x.reason ?? ''), x.reason)
        })

        await t.step('shared phone: the bucket keeps who scanned it; if that account no longer exists it is still paid', async () => {
            const scanner = await makeUser('runner', { orchardId: orchard, login: false })
            const scan = (scanned_by: string, i: number) =>
                ({ id: crypto.randomUUID(), picker_id: picker.id, orchard_id: orchard, scanned_at: at(i), scanned_by })
            const scans = [scan(scanner.id, 12), scan(crypto.randomUUID(), 13)]
            const r = await call('record-bucket', { token: runner.token, body: { scans } })
            assertEquals((r.json.results as Result[]).map(x => x.status), ['saved', 'saved'], show(r))
            const { data } = must(await service.from('bucket_records').select('scanned_by, uploaded_by')
                .in('id', scans.map(s => s.id)).order('scanned_at'), 'who scanned')
            assertEquals(data, [
                { scanned_by: scanner.id, uploaded_by: runner.id },
                { scanned_by: runner.id, uploaded_by: runner.id },
            ])
        })

        await t.step('batch: a scan into another orchard is a permanent rejection, not retry', async () => {
            const id = crypto.randomUUID()
            const r = await call('record-bucket', {
                token: runner.token,
                body: { scans: [{ id, picker_id: picker.id, orchard_id: seedOrchard, scanned_at: at(10) }] },
            })
            assertEquals(r.status, 200, show(r))
            assertEquals((r.json.results as Result[])[0].status, 'rejected', show(r))
            const { count } = await service.from('bucket_records').select('id', { count: 'exact', head: true }).eq('id', id)
            assertEquals(count, 0)
        })

        await t.step('batch: an archived person is a permanent rejection', async () => {
            const r = await call('record-bucket', {
                token: runner.token,
                body: { scans: [{ id: crypto.randomUUID(), picker_id: archived.badge, orchard_id: orchard, scanned_at: at(11) }] },
            })
            assertEquals((r.json.results as Result[])[0].status, 'rejected', show(r))
        })

        await t.step('closed day: scans after the closure are rejected, earlier offline scans are kept', async () => {
            const day = addDays(randomMonday(2023), 2)
            must(await service.from('day_closures').insert({
                orchard_id: orchard, date: day, status: 'closed', closed_at: nzTime(day, '12:00'),
            }), 'day_closures.insert')
            const before = { id: crypto.randomUUID(), picker_id: picker.badge, orchard_id: orchard, scanned_at: nzTime(day, '11:00') }
            const after = { id: crypto.randomUUID(), picker_id: picker.badge, orchard_id: orchard, scanned_at: nzTime(day, '13:00') }
            const r = await call('record-bucket', { token: runner.token, body: { scans: [before, after] } })
            const res = r.json.results as Result[]
            assertEquals(res[0].status, 'saved', show(r))
            assertEquals(res[1].status, 'rejected', show(r))
            assertStringIncludes(res[1].reason ?? '', 'INSERT_BLOCKED')
        })

        await t.step('closed pay week: scans in it are rejected (PAY_WEEK_CLOSED)', async () => {
            const monday = randomMonday(2022)
            must(await service.from('pay_weeks').insert({
                week_start: monday, week_end: addDays(monday, 6), status: 'closed',
                closed_at: new Date().toISOString(), snapshot: { eft: true }, total_earnings: 0,
            }), 'pay_weeks.insert')
            onCleanup(() => service.from('pay_weeks').delete().eq('week_start', monday))
            const r = await call('record-bucket', {
                token: runner.token,
                body: { scans: [{ id: crypto.randomUUID(), picker_id: picker.badge, orchard_id: orchard, scanned_at: nzTime(addDays(monday, 3), '10:00') }] },
            })
            const res = r.json.results as Result[]
            assertEquals(res[0].status, 'rejected', show(r))
            assertStringIncludes(res[0].reason ?? '', 'PAY_WEEK_CLOSED')
        })

        await t.step('a bucket taken out of the pay stays out when the phone sends it again, also once its week is closed', async () => {
            const monday = randomMonday(2021)
            const scan = { id: crypto.randomUUID(), picker_id: picker.badge, orchard_id: orchard, scanned_at: nzTime(addDays(monday, 2), '10:00') }
            const first = await call('record-bucket', { token: runner.token, body: { scans: [scan] } })
            assertEquals((first.json.results as Result[])[0].status, 'saved', show(first))
            must(await service.from('bucket_records').update({ deleted_at: new Date().toISOString() }).eq('id', scan.id), 'take out')

            const again = await call('record-bucket', { token: runner.token, body: { scans: [scan] } })
            assertEquals((again.json.results as Result[])[0].status, 'duplicate', show(again))

            // Con la semana cerrada salta antes su trigger, y quien escanea no ve las quitadas:
            // volvía «rechazada» y el manager la veía como una cubeta perdida
            must(await service.from('pay_weeks').insert({
                week_start: monday, week_end: addDays(monday, 6), status: 'closed',
                closed_at: new Date().toISOString(), snapshot: { eft: true }, total_earnings: 0,
            }), 'pay_weeks.insert')
            onCleanup(() => service.from('pay_weeks').delete().eq('week_start', monday))
            const late = await call('record-bucket', { token: runner.token, body: { scans: [scan] } })
            assertEquals((late.json.results as Result[])[0].status, 'duplicate', show(late))
            const { count } = await service.from('rejected_scans').select('id', { count: 'exact', head: true }).eq('id', scan.id).eq('kind', 'rejected')
            assertEquals(count, 0)
            const { data } = must(await service.from('bucket_records').select('deleted_at').eq('id', scan.id).single(), 'read')
            assert(data!.deleted_at, 'still taken out')
            // El borrado de la limpieza tiene que poder con su semana cerrada
            must(await service.from('pay_weeks').delete().eq('week_start', monday), 'pay_weeks.delete')
        })

        await t.step('an ID given to somebody else: each bucket goes to who had it when it was scanned', async () => {
            const setPerson = async (id: string, changes: Record<string, unknown>) =>
                must(await service.from('pickers').update(changes).eq('id', id).select('id').single(), 'pickers.update')
            // RRHH da de baja a uno y libera su ID; mientras no lo tenga nadie, nadie lo cobra
            const gone = await makePicker(orchard)
            const freedAt = Date.now()
            // Con la hora exacta, a veces era el mismo milisegundo que el cambio
            const before = (ms: number) => new Date(freedAt - ms).toISOString()
            await setPerson(gone.id, { status: 'inactive', picker_id: `${gone.badge}-OLD` })
            const scan = (code: string, scannedAt: string) => ({ id: crypto.randomUUID(), picker_id: code, orchard_id: orchard, scanned_at: scannedAt, quality_grade: 'A' })
            const send = async (scans: ReturnType<typeof scan>[]) => {
                const r = await call('record-bucket', { token: runner.token, body: { scans } })
                assertEquals(r.status, 200, show(r))
                const { data } = must(await service.from('bucket_records').select('id, picker_id').in('id', scans.map(x => x.id)), 'read')
                return scans.map((x, i) => (data as { id: string; picker_id: string }[]).find(d => d.id === x.id)?.picker_id
                    ?? (r.json.results as Result[])[i].reason?.split(':')[0])
            }
            assertEquals(await send([scan(gone.badge, new Date().toISOString())]), ['UNKNOWN_BADGE'])

            // El ID pasa a otra persona: las cubetas de antes, que esperaban en un móvil, no son suyas
            const holder = await makePicker(orchard)
            await setPerson(holder.id, { picker_id: gone.badge })
            assertEquals(await send([scan(gone.badge, before(1000)), scan(gone.badge, new Date().toISOString())]), [gone.id, holder.id])
            const single = await call('record-bucket', { token: runner.token, body: { picker_id: gone.badge, orchard_id: orchard, scanned_at: before(2000) } })
            assertEquals([single.status, single.json.picker_id], [200, gone.id], show(single))

            // Corregido a quien sigue trabajando: el móvil que aún no lo sabe manda el de antes, y es suya
            const fixed = await makePicker(orchard)
            await setPerson(fixed.id, { picker_id: `${fixed.badge}-NEW` })
            assertEquals(await send([scan(fixed.badge, new Date().toISOString()), scan(`${fixed.badge}-NEW`, new Date().toISOString())]), [fixed.id, fixed.id])
        })

        await t.step('single scan: badge resolved; unknown badge and other orchard → 400', async () => {
            const ok = await call('record-bucket', {
                token: runner.token,
                body: { picker_id: picker.badge, orchard_id: orchard, scanned_at: at(20), row_number: 3 },
            })
            assertEquals(ok.status, 200, show(ok))
            assertEquals(ok.json.picker_id, picker.id)
            assertEquals(ok.json.resolved_from_badge, true)
            const { data } = must(await service.from('bucket_records').select('row_number, scanned_by').eq('id', ok.json.id).single(), 'single')
            assertEquals(data!.row_number, 3)
            assertEquals(data!.scanned_by, runner.id)

            const unknown = await call('record-bucket', { token: runner.token, body: { picker_id: 'NOPE-' + crypto.randomUUID(), orchard_id: orchard } })
            assertEquals(unknown.status, 400, show(unknown))

            // Una calidad que no existe no es «A»: se contaba buena y se pagaba (en el lote ya se rechazaba)
            const grade = await call('record-bucket', { token: runner.token, body: { picker_id: picker.id, orchard_id: orchard, quality_grade: 'Rejected' } })
            assertEquals(grade.status, 400, show(grade))

            const foreign = await call('record-bucket', { token: runner.token, body: { picker_id: picker.id, orchard_id: seedOrchard, scanned_at: at(21) } })
            assertEquals(foreign.status, 400, show(foreign))
        })

        await t.step('seeded runner cannot record into a test orchard (orchard scoping)', async () => {
            const r = await call('record-bucket', {
                token: await seededToken('runner'),
                body: { picker_id: picker.id, orchard_id: orchard, scanned_at: at(30) },
            })
            assertEquals(r.status, 400, show(r))
            const { count } = await service.from('bucket_records').select('id', { count: 'exact', head: true })
                .eq('picker_id', picker.id).eq('scanned_at', at(30))
            assertEquals(count, 0)
        })

        await t.step('warmup returns without writing', async () => {
            const r = await call('record-bucket', { token: runner.token, body: { _warmup: true } })
            assertEquals(r.status, 200)
            assert(r.json.status === 'warm')
        })
    } finally {
        await cleanupAll()
    }
} })
