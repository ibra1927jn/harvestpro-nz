/**
 * manage-attendance con gente que pasa de un huerto a otro y móviles sin red:
 *
 * - una entrada rechazada en B (día cerrado) no cierra el turno de A;
 * - la entrada sin red ANTERIOR al turno abierto se guarda sin tocarlo, y su
 *   salida, que llega después, encuentra su propio tramo;
 * - y si el turno siguiente ya está cerrado, tampoco se queda abierta;
 * - no se ficha a quien RRHH dio de baja antes de esa hora (409), pero sí lo
 *   que trabajó antes de la baja y llega tarde;
 * - anotar solo el descanso no da por revisado un turno de más de 14 h.
 * Necesita la migración 20261224031000_attendance_rotation.
 */
import { assert, assertEquals, assertStringIncludes } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import type { PayrollResult } from '../_shared/payroll-calc.ts'
import { addDays, call, cleanupAll, makeOrchard, makePicker, makeUser, must, nzTime, nzToday, service, show, testOpts } from './_helpers.ts'

type Reply = { id: string; already_checked_in?: boolean; already_checked_out?: boolean; closed_shift_id?: string | null; check_out?: string; break_minutes?: number }
type Row = { id: string; orchard_id: string; check_in: string; check_out: string | null; check_out_provisional: boolean; notes: string | null; recorded_by: string | null; hours_worked: number | null }

/** Minutos cortos: que todo caiga en el mismo día NZ aunque sea justo pasada la medianoche */
const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString()
const same = (a: string | null | undefined, b: string) => assertEquals(a ? Date.parse(a) : null, Date.parse(b))

Deno.test({ name: 'manage-attendance: rotation between orchards and late phones', ...testOpts, fn: async t => {
    try {
        const A = await makeOrchard()
        const B = await makeOrchard()
        const mA = await makeUser('manager', { orchardId: A })
        const mB = await makeUser('manager', { orchardId: B })
        const tB = await makeUser('team_leader', { orchardId: B })
        const payroll = await makeUser('payroll_admin', { orchardId: A })
        const send = <T = Reply>(token: string, body: Record<string, unknown>) => call<T>('manage-attendance', { token, body })
        const phone = () => ({ client_now: Date.now(), clock_skew_ms: 0 })
        const shifts = async (pickerId: string): Promise<Row[]> => {
            const { data } = must(await service.from('daily_attendance')
                .select('id, orchard_id, check_in, check_out, check_out_provisional, notes, recorded_by, hours_worked')
                .eq('picker_id', pickerId).order('check_in'), 'shifts')
            return data as Row[]
        }
        const openAt = async (orchard: string, minutes: number) => {
            const p = await makePicker(orchard)
            const { data } = must(await service.from('daily_attendance').insert({
                picker_id: p.id, orchard_id: orchard, date: nzToday(), check_in: ago(minutes), status: 'present',
            }).select('id, check_in').single(), 'open shift')
            return { pickerId: p.id, shiftId: data!.id as string, checkIn: data!.check_in as string }
        }

        await t.step('check-in refused at B (day closed): the shift at A stays open', async () => {
            const w = await openAt(A, 6)
            must(await service.from('day_closures').insert({ orchard_id: B, date: nzToday(), status: 'closed', closed_at: new Date().toISOString() }), 'close B')
            try {
                for (const token of [mB.token, tB.token]) {
                    const r = await send(token, { action: 'check_in', picker_id: w.pickerId, orchard_id: B })
                    assertEquals(r.status, 409, show(r))
                    assertStringIncludes(r.text, 'DAY_CLOSED')
                }
                const rows = await shifts(w.pickerId)
                assertEquals(rows.map(x => [x.orchard_id, x.check_out]), [[A, null]])
            } finally {
                must(await service.from('day_closures').delete().eq('orchard_id', B), 'reopen B')
            }
            // Con el día abierto: cierra A y abre B, las dos cosas a la vez
            const ok = await send(tB.token, { action: 'check_in', picker_id: w.pickerId, orchard_id: B })
            assertEquals(ok.status, 200, show(ok))
            assertEquals(ok.json.closed_shift_id, w.shiftId)
            const [a, b] = await shifts(w.pickerId)
            assert(a.check_out && a.check_out_provisional, 'A closed, to be reviewed')
            assertStringIncludes(a.notes ?? '', 'Auto-closed')
            assertEquals([b.id, b.orchard_id, b.check_out, b.recorded_by], [ok.json.id, B, null, tB.id])
            const { data: audit } = must(await service.from('audit_logs').select('user_id, new_values')
                .eq('record_id', w.shiftId).eq('new_values->>event', 'shift_auto_closed'), 'audit')
            assertEquals(audit!.map(x => [x.user_id, (x.new_values as { moved_to_orchard: string }).moved_to_orchard]), [[tB.id, B]])
        })

        await t.step('the real check-out of A arrives late: it replaces the automatic one', async () => {
            const w = await openAt(A, 12)
            const inB = await send(tB.token, { action: 'check_in', picker_id: w.pickerId, orchard_id: B, client_id: crypto.randomUUID(), at: ago(4), ...phone() })
            assertEquals(inB.status, 200, show(inB))
            const left = ago(7)
            const out = await send(mA.token, { action: 'check_out', attendance_id: w.shiftId, picker_id: w.pickerId, at: left, ...phone() })
            assertEquals(out.status, 200, show(out))
            assertEquals(out.json.already_checked_out, false)
            const [a, b] = await shifts(w.pickerId)
            same(a.check_out, left)
            assertEquals([a.check_out_provisional, a.notes, b.check_out], [false, null, null])
            // Reintentar no la mueve más
            const again = await send(mA.token, { action: 'check_out', attendance_id: w.shiftId, picker_id: w.pickerId, at: ago(9), ...phone() })
            assertEquals(again.json.already_checked_out, true, show(again))
            same((await shifts(w.pickerId))[0].check_out, left)
        })

        await t.step('offline shift at B before the open one at A: both are kept', async () => {
            const w = await openAt(A, 4)
            const id = crypto.randomUUID()
            const inB = ago(12), breakB = ago(9), outB = ago(6)
            const body = { action: 'check_in', picker_id: w.pickerId, orchard_id: B, client_id: id, at: inB, ...phone() }
            const r = await send(tB.token, body)
            assertEquals(r.status, 200, show(r))
            assertEquals(r.json.id, id)
            // Todavía sin su salida: termina donde empieza A, para revisar. A no se toca
            let [b, a] = await shifts(w.pickerId)
            same(b.check_in, inB)
            same(b.check_out, w.checkIn)
            assertEquals([b.check_out_provisional, b.recorded_by, a.id, a.check_out], [true, tB.id, w.shiftId, null])
            assert(b.notes, 'note for the reviewer')

            const again = await send(tB.token, { ...body, ...phone() })
            assertEquals([again.status, again.json.already_checked_in], [200, true], show(again))
            assertEquals((await shifts(w.pickerId)).length, 2)

            const pause = await send(tB.token, { action: 'break_start', attendance_id: id, picker_id: w.pickerId, at: breakB, ...phone() })
            assertEquals(pause.status, 200, show(pause))
            const back = await send(tB.token, { action: 'break_end', attendance_id: id, picker_id: w.pickerId, at: ago(8), ...phone() })
            assertEquals(back.json.break_minutes, 1, show(back))

            const out = await send(tB.token, { action: 'check_out', attendance_id: id, picker_id: w.pickerId, at: outB, ...phone() })
            assertEquals([out.status, out.json.id, out.json.already_checked_out], [200, id, false], show(out))
            ;[b, a] = await shifts(w.pickerId)
            same(b.check_out, outB)
            assertEquals([b.check_out_provisional, b.notes, a.id, a.check_out], [false, null, w.shiftId, null])
        })

        await t.step('same orchard, two phones: the earlier start is not lost and the check-out closes the open shift', async () => {
            const w = await openAt(B, 5)
            const id = crypto.randomUUID()
            const r = await send(tB.token, { action: 'check_in', picker_id: w.pickerId, orchard_id: B, client_id: id, at: ago(11), ...phone() })
            assertEquals([r.status, r.json.id], [200, id], show(r))
            const outAt = ago(1)
            const out = await send(tB.token, { action: 'check_out', attendance_id: id, picker_id: w.pickerId, at: outAt, ...phone() })
            assertEquals([out.status, out.json.id], [200, w.shiftId], show(out))
            const [first, second] = await shifts(w.pickerId)
            same(first.check_out, w.checkIn)
            same(second.check_out, outAt)
        })

        await t.step('late check-in before a shift that is already closed: it does not stay open', async () => {
            const closed = async (orchard: string, from: number, to: number) => {
                const w = await openAt(orchard, from)
                must(await service.from('daily_attendance').update({ check_out: ago(to) }).eq('id', w.shiftId), 'close')
                return w
            }
            const late = (w: { pickerId: string }, id: string, m: number) => send(tB.token, {
                action: 'check_in', picker_id: w.pickerId, orchard_id: B, client_id: id, at: ago(m), ...phone(),
            })
            const w = await closed(A, 10, 6)
            const id = crypto.randomUUID()
            const r = await late(w, id, 16)
            assertEquals([r.status, r.json.id], [200, id], show(r))
            let [first, second] = await shifts(w.pickerId)
            same(first.check_out, w.checkIn)
            assertEquals([first.check_out_provisional, second.id], [true, w.shiftId])
            // Si vuelve a entrar ahora se abre su turno, no se queda en el de primera hora
            const back = await send(tB.token, { action: 'check_in', picker_id: w.pickerId, orchard_id: B })
            assertEquals([back.status, back.json.already_checked_in], [200, false], show(back))
            // Su salida real, cuando llega, manda
            const outAt = ago(12)
            const out = await send(tB.token, { action: 'check_out', attendance_id: id, picker_id: w.pickerId, at: outAt, ...phone() })
            assertEquals([out.status, out.json.id, out.json.already_checked_out], [200, id, false], show(out))
            ;[first, second] = await shifts(w.pickerId)
            same(first.check_out, outAt)
            assertEquals([first.check_out_provisional, first.notes], [false, null])

            // Dos móviles en el mismo huerto: el que llega tarde la tuvo más rato. Su
            // salida, posterior a los otros tramos, no se pierde
            const two = await closed(B, 10, 6)
            const longId = crypto.randomUUID()
            await late(two, longId, 16)
            const leftAt = ago(2)
            const left = await send(tB.token, { action: 'check_out', attendance_id: longId, picker_id: two.pickerId, at: leftAt, ...phone() })
            assertEquals([left.status, left.json.id, left.json.already_checked_out], [200, longId, false], show(left))
            same((await shifts(two.pickerId))[0].check_out, leftAt)
        })

        await t.step('a corrected check-out is final: the late one does not move it', async () => {
            const w = await openAt(A, 12)
            await send(tB.token, { action: 'check_in', picker_id: w.pickerId, orchard_id: B, client_id: crypto.randomUUID(), at: ago(4), ...phone() })
            const fixed = ago(6)
            const fix = await send(mA.token, { action: 'correct', attendance_id: w.shiftId, check_out: fixed, reason: 'asked the person' })
            assertEquals(fix.status, 200, show(fix))
            const late = await send(mA.token, { action: 'check_out', attendance_id: w.shiftId, picker_id: w.pickerId, at: ago(9), ...phone() })
            assertEquals(late.json.already_checked_out, true, show(late))
            same((await shifts(w.pickerId))[0].check_out, fixed)
        })

        await t.step('double tap: every answer is the same shift, no raw database error', async () => {
            const p = await makePicker(B)
            const rs = await Promise.all([mB, tB, mB, tB].map(u => send(u.token, { action: 'check_in', picker_id: p.id, orchard_id: B })))
            assertEquals(rs.map(r => r.status), [200, 200, 200, 200], rs.map(r => r.text).join(' | '))
            assertEquals(new Set(rs.map(r => r.json.id)).size, 1)
        })

        await t.step('people archived or deleted by HR: 409, except what they worked before', async () => {
            for (const gone of [
                { status: 'archived', archived_at: ago(5) },
                { deleted_at: ago(5) },
            ]) {
                const p = await makePicker(B)
                must(await service.from('pickers').update(gone).eq('id', p.id), 'leave')
                const now = await send(tB.token, { action: 'check_in', picker_id: p.id, orchard_id: B })
                assertEquals(now.status, 409, show(now))
                assertStringIncludes(now.text, 'PERSON_ARCHIVED')
                const late = await send(tB.token, { action: 'check_in', picker_id: p.id, orchard_id: B, client_id: crypto.randomUUID(), at: ago(3), ...phone() })
                assertEquals(late.status, 409, show(late))
                const before = await send(tB.token, { action: 'check_in', picker_id: p.id, orchard_id: B, client_id: crypto.randomUUID(), at: ago(10), ...phone() })
                assertEquals(before.status, 200, show(before))
                // Y se puede cerrar lo que quedó abierto
                const out = await send(tB.token, { action: 'check_out', attendance_id: before.json.id, picker_id: p.id, at: ago(6), ...phone() })
                assertEquals(out.status, 200, show(out))
            }
            const nobody = await send(mB.token, { action: 'check_in', picker_id: crypto.randomUUID(), orchard_id: B })
            assertEquals(nobody.status, 404, show(nobody))
        })

        await t.step('a bulk edit of the lunch break does not confirm a forgotten check-out', async () => {
            const day = '2016-02-09'
            const make = async (out: string) => {
                const p = await makePicker(B)
                const { data } = must(await service.from('daily_attendance').insert({
                    picker_id: p.id, orchard_id: B, date: day, check_in: nzTime(day, '07:00'), check_out: out, status: 'present',
                }).select('id').single(), 'shift')
                return { pickerId: p.id, id: data!.id as string }
            }
            const forgot = await make(nzTime(addDays(day, 1), '06:30'))
            const normal = await make(nzTime(day, '15:30'))
            const paid = async () => {
                const r = await call<PayrollResult>('calculate-payroll', { token: payroll.token, body: { orchard_id: B, start_date: day, end_date: day } })
                return r.json.picker_breakdown.find(x => x.picker_id === forgot.pickerId)?.hours_worked
            }
            const approve = async () => {
                const r = await call<{ results: { status: string }[] }>('approve-timesheet', {
                    token: payroll.token, body: { items: [forgot, normal].map(x => ({ attendance_id: x.id })) },
                })
                return r.json.results.map(x => x.status)
            }
            const row = async (id: string) => must(await service.from('daily_attendance')
                .select('break_start, corrected_at, corrected_by, correction_reason').eq('id', id).single(), 'row').data!

            assertEquals(await paid(), 14)
            const batch = await send<{ succeeded: number }>(tB.token, {
                action: 'correct_batch', reason: 'Lunch break at noon',
                items: [forgot, normal].map(x => ({ attendance_id: x.id, break_start: nzTime(day, '12:00') })),
            })
            assertEquals(batch.json.succeeded, 2, show(batch))
            // Sigue el tope de 14 h, menos la media hora que ya consta
            assertEquals(await paid(), 13.5)
            const [longStatus, normalStatus] = await approve()
            assert(longStatus !== 'approved', 'the long shift is still not approvable')
            assertEquals(normalStatus, 'approved')

            // El descanso queda anotado y su autor en la auditoría; la marca de horas revisadas, no
            const long = await row(forgot.id)
            same(long.break_start, nzTime(day, '12:00'))
            assertEquals([long.corrected_at, long.corrected_by, long.correction_reason], [null, null, null])
            const { count } = await service.from('audit_logs').select('id', { count: 'exact', head: true })
                .eq('record_id', forgot.id).eq('user_id', tB.id).eq('new_values->>event', 'timesheet_correction')
            assertEquals(count, 1)
            // En un turno normal la corrección se sigue marcando
            assertEquals((await row(normal.id)).corrected_by, tB.id)

            // El editor de una fila manda también la entrada y la salida que enseña: si
            // solo cambia el descanso, tampoco las ha confirmado nadie
            const [shownIn, shownOut] = [nzTime(day, '07:00'), nzTime(addDays(day, 1), '06:30')]
            const oneRow = await send(tB.token, {
                action: 'correct', attendance_id: forgot.id, check_in: shownIn, check_out: shownOut,
                break_start: nzTime(day, '12:15'), reason: 'lunch was at 12:15',
            })
            assertEquals(oneRow.status, 200, show(oneRow))
            assertEquals([await paid(), (await row(forgot.id)).corrected_at], [13.5, null])
            // Ni una entrada en lote («todos a las 7:10»): la salida olvidada sigue sin mirar
            const starts = await send<{ succeeded: number }>(tB.token, {
                action: 'correct_batch', reason: 'Crew started at 7:10', items: [{ attendance_id: forgot.id, check_in: nzTime(day, '07:10') }],
            })
            assertEquals(starts.json.succeeded, 1, show(starts))
            assertEquals([await paid(), (await row(forgot.id)).corrected_at], [13.5, null])
            await send(tB.token, { action: 'correct_batch', reason: 'Crew started at 7', items: [{ attendance_id: forgot.id, check_in: shownIn }] })

            // Quien confirma la salida sí da por buenas las horas
            const confirm = await send(mB.token, { action: 'correct', attendance_id: forgot.id, check_out: nzTime(addDays(day, 1), '06:30'), reason: 'night frost watch, confirmed' })
            assertEquals(confirm.status, 200, show(confirm))
            assertEquals(await paid(), 23)
            // … y anotar luego el descanso no se lo quita
            await send(tB.token, { action: 'correct', attendance_id: forgot.id, break_start: nzTime(day, '12:30'), reason: 'lunch was at 12:30' })
            assertEquals(await paid(), 23)
        })
    } finally {
        await cleanupAll()
    }
} })
