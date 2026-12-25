import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
    AuthError,
    handlePreflight,
    requireRole,
    errorResponse,
    jsonResponse,
    checkRateLimit,
    AttendanceInputSchema,
} from '../_shared/security.ts'
import { PAY_RULES, correctionCovers, shiftHours } from '../_shared/pay-rules.ts'
import { BREAK_MAX_MINUTES, correctedBreak } from '../_shared/meal-break.ts'
import { assertCorrectionTimes, assertSeenVersion, timesheetChanged } from '../_shared/correction-times.ts'
import { writeAudit } from '../_shared/audit.ts'
import {
    type AttendanceCaller,
    assertCanTouchPicker,
    attendanceWriter,
    loadAttendanceCaller,
    lockedPeriodError,
} from '../_shared/attendance-access.ts'
import { dbFailure } from '../_shared/errors.ts'
import {
    addShift, checkIn, confirmedCheckOut, findShift, insideProvisional, nzDate, removeShift, reviewsHours, shiftNotFound,
} from '../_shared/attendance-shifts.ts'
import { DeviceTimeError, resolveDeviceTime, type ResolvedTime } from '../_shared/device-time.ts'

/**
 * manage-attendance — Server-side attendance operations
 *
 * Actions:
 * - check_in:      Open a work shift (closes an open one in another orchard).
 *                  Rules in _shared/attendance-shifts.ts
 * - check_out:     Record checkout time + paid hours (unpaid 30-min break deducted)
 * - break_start / break_end: meal break from the roll call (one per shift)
 *
 * Time: the server's, unless the phone sends its own (`at`, roll call queued
 * without signal). Then the phone time is corrected with the skew measured now
 * (`client_now`, minus the `clock_skew_ms` the phone already applied), is never
 * in the future, and the applied skew is stored (check_in_clock_skew_ms /
 * check_out_clock_skew_ms; breaks: audit_logs). See _shared/device-time.ts.
 *
 * Roll call without signal: the phone queues check_in / check_out / breaks with
 * the phone time (`at`) and, for check_in, the shift id it generated
 * (`client_id`). Retrying is idempotent: the same check_in returns the same
 * shift, a second check_out or break_end changes nothing. Every response carries
 * `server_time` so the phone can measure its clock skew.
 * - correct:       Timesheet correction with audit trail
 * - correct_batch: The same correction applied to up to 200 timesheets at once
 *                  (one audit row per timesheet, per-item results, a failing
 *                  item does not abort the batch)
 * - add_shift:     A finished shift nobody recorded (any past day), with a reason.
 *                  Not approved; refused if it overlaps another shift
 * - remove_shift:  A shift that never happened (admin only, with a reason): hidden,
 *                  not deleted. Warns first if its buckets would have no shift
 *
 * Security: Requires admin/manager/team_leader role. Every action that
 * writes (check_in, check_out, correct, correct_batch, add_shift) goes through ONE rule,
 * assertCanTouchPicker (_shared/attendance-access.ts, same as the RLS policy
 * "Manage attendance"): admin anywhere, manager their own orchard, team leader
 * only people of their own team or without a team (never another team);
 * nobody but admin touches their own timesheet. A roll call entry sent late by
 * the phone (`at`) is judged with the team the person had then (attendanceWriter).
 */

// deno-lint-ignore no-explicit-any
type SupabaseLike = { from: (table: string) => any; rpc: (fn: string, args: Record<string, unknown>) => any }

interface CorrectionItem {
    attendance_id: string
    check_in?: string
    check_out?: string
    break_start?: string | null
    /** Duración del descanso (minutos no pagados) */
    break_minutes?: number
    /** updated_at de la hoja que se vio al corregir */
    current_updated_at?: string
}

/**
 * Aplica UNA corrección (la usan `correct` y `correct_batch`): comprueba el
 * alcance, recalcula las horas pagables, escribe la fila y deja la auditoría.
 * Quien corrige es siempre quien llama. Si RLS deja la fila sin tocar → 403
 * (no se audita un cambio que no hubo).
 */
async function applyCorrection(
    supabase: SupabaseLike,
    serviceDb: SupabaseLike,
    caller: AttendanceCaller,
    item: CorrectionItem,
    reason: string,
): Promise<void> {
    const { attendance_id, check_in, check_out, break_start, break_minutes } = item
    const userId = caller.id

    // Build update payload. Quien corrige es quien llama: antes se guardaba
    // el admin_id del cuerpo (firmar en nombre de otro).
    const updatePayload: Record<string, string | number | boolean | null> = {
        correction_reason: reason,
        corrected_by: userId,
        corrected_at: new Date().toISOString(),
    }

    if (check_in) updatePayload.check_in = check_in
    if (check_out) {
        updatePayload.check_out = check_out
        updatePayload.check_out_provisional = false
    }

    // Fila actual: para el alcance (huerto / equipo / propio) y para recalcular
    // las horas pagables con el cálculo único (pay-rules.ts). Con la clave de
    // servicio: quien corrige puede no LEER fichajes ajenos (RLS, 20261024021000)
    // y el alcance lo decide assertCanTouchPicker (403), no un «no encontrado».
    const { data: existing, error: fetchExistingErr } = await serviceDb
        .from('daily_attendance')
        .select('picker_id, orchard_id, date, check_in, check_out, break_start, break_end, break_minutes, corrected_at, updated_at')
        .eq('id', attendance_id)
        .is('deleted_at', null)
        .maybeSingle()

    if (fetchExistingErr) throw dbFailure('Failed to fetch existing attendance for hours recalculation', fetchExistingErr)
    if (!existing) throw shiftNotFound()

    await assertCanTouchPicker(serviceDb, caller, { pickerId: existing.picker_id, orchardId: existing.orchard_id })

    assertSeenVersion(existing, item, item.current_updated_at)
    assertCorrectionTimes(existing, { check_in, check_out, break_start })

    // Descanso corregido a mano: hora y/o duración (antes la duración se ignoraba)
    const mealBreak = correctedBreak(existing, { break_start, break_minutes })
    if (!mealBreak) {
        throw new AuthError('BREAK_NOT_RECORDED: this shift has no meal break. Enter when the break started.', 422)
    }
    Object.assign(updatePayload, mealBreak.update)

    // Tramo largo o sin cerrar y nadie ha mirado la salida (solo descanso, solo entrada)
    if (!reviewsHours(item, existing)) {
        for (const column of ['corrected_at', 'corrected_by', 'correction_reason']) delete updatePayload[column]
    }

    const ci = check_in || existing?.check_in
    const co = check_out || existing?.check_out
    if (ci && co) {
        // Hoja corregida a mano: un tramo de más de 14 h se paga entero, si la
        // corrección es posterior a la salida (la de hoy cubre una salida ya puesta)
        updatePayload.hours_worked = shiftHours({
            checkIn: ci,
            checkOut: co,
            breakStart: mealBreak.start,
            breakMinutes: mealBreak.minutes,
            corrected: correctionCovers((updatePayload.corrected_at ?? existing.corrected_at) as string | null, co),
        }).hours
    }

    // Apply correction: solo sobre la fila que se leyó (las horas salen de ella)
    const { data: corrected, error: corrErr } = await supabase
        .from('daily_attendance')
        .update(updatePayload)
        .eq('id', attendance_id)
        .eq('updated_at', existing.updated_at)
        .select('id')

    if (corrErr) throw lockedPeriodError(corrErr.message) ?? dbFailure('Failed to apply correction', corrErr)
    // RLS puede dejar la fila sin tocar sin dar error (p. ej. el propio
    // fichaje): antes se respondía success y se auditaba un cambio que no hubo
    if (!corrected || corrected.length === 0) {
        const { data: now, error: nowErr } = await serviceDb.from('daily_attendance').select('updated_at').eq('id', attendance_id).maybeSingle()
        if (nowErr) throw dbFailure('Failed to apply correction', nowErr)
        if (now?.updated_at !== existing.updated_at) throw timesheetChanged()
        throw new AuthError('Not allowed to correct this timesheet', 403)
    }

    // Audit trail — must succeed for compliance (una fila por fichaje)
    const { error: auditErr } = await writeAudit(supabase, {
        action: 'timesheet_correction',
        table: 'daily_attendance',
        recordId: attendance_id,
        userId,
        oldValues: {
            check_in: existing.check_in,
            check_out: existing.check_out,
            break_start: existing.break_start,
            break_minutes: existing.break_minutes,
        },
        newValues: { check_in, check_out, break_start, break_minutes: mealBreak.update.break_minutes },
        reason,
    })

    if (auditErr) throw dbFailure('Correction applied but audit trail failed', auditErr)

    console.info(`[Attendance] Correction applied: id=${attendance_id}, by=${userId}`)
}

/** Hora del fichaje: la del servidor, o la del móvil corregida (ver _shared/device-time.ts) */
function resolveTime(input: { at?: string; client_now?: number; clock_skew_ms?: number | null }): ResolvedTime {
    try {
        return resolveDeviceTime(input.at, Date.now(), input.client_now ?? null, input.clock_skew_ms ?? null)
    } catch (e) {
        if (e instanceof DeviceTimeError) throw new AuthError(e.message, 422)
        throw e
    }
}

/** Minutos de descanso entre dos instantes (0–120, lo que admite la tabla) */
function breakMinutesBetween(startIso: string, endIso: string): number {
    const minutes = Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60_000)
    return Math.max(0, Math.min(BREAK_MAX_MINUTES, minutes))
}

/** Lotes de N en paralelo (un lote de 200 secuencial tardaría demasiado) */
const BATCH_CONCURRENCY = 10

serve(async (req) => {
    const preflight = handlePreflight(req)
    if (preflight) return preflight

    const origin = req.headers.get('Origin')

    try {
        const { user, supabase } = await requireRole(req, ['admin', 'manager', 'team_leader'])
        checkRateLimit(user.id)

        const body = await req.json()

        // Keep-alive warmup — retorna inmediatamente para mantener el worker caliente.
        // El auth check de arriba garantiza que solo usuarios autenticados pueden hacer warmup.
        if (body?._warmup === true) {
            return jsonResponse({ status: 'warm', function: 'manage-attendance' }, origin)
        }

        const input = AttendanceInputSchema.parse(body)
        const caller = await loadAttendanceCaller(supabase, user.id)
        // Clave de servicio: ve la ficha de la persona (equipo) y el turno
        // abierto en otro huerto, que quien ficha no ve por RLS
        const admin = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
        )

        /** Guardado con la clave de servicio (la persona era suya a esa hora): el autor queda aquí */
        const noteTeamOfThen = async (writer: unknown, recordId: string, at: string) => {
            if (writer === supabase) return
            const { error } = await writeAudit(supabase, {
                action: 'recorded_before_team_change', table: 'daily_attendance', recordId, userId: user.id,
                newValues: { action: input.action, at, orchard_id: caller.orchardId },
            })
            if (error) console.error(`[Attendance] ${input.action} ${recordId} saved, audit entry failed: ${error.message}`)
        }

        // ── CHECK IN ─────────────────────────────────
        if (input.action === 'check_in') {
            const { picker_id, orchard_id } = input

            // Solo se ficha en el huerto propio (admin en cualquiera), el team
            // leader solo a su equipo o a gente sin equipo, y nunca a uno mismo.
            // Se comprueba ANTES de cerrar el tramo de otro huerto con la clave de servicio.
            if (picker_id === user.id && caller.role !== 'admin') {
                throw new AuthError('You cannot check yourself in', 403)
            }
            // Hora del fichaje: la del servidor; la del móvil corregida si viene de la cola sin red
            const time = resolveTime(input)
            const writer = await attendanceWriter(admin, supabase, caller, { pickerId: picker_id, orchardId: orchard_id },
                input.at ? { at: time.at, date: nzDate(time.at) } : null)
            const serverTime = new Date().toISOString()
            const shift = await checkIn(admin, writer, {
                pickerId: picker_id, orchardId: orchard_id, clientId: input.client_id,
                at: time.at, skewMs: time.skewMs, actorId: user.id,
            })

            if (!shift.alreadyCheckedIn) await noteTeamOfThen(writer, shift.id, time.at)

            // La presencia queda en daily_attendance; pickers.status no cambia al fichar

            console.info(`[Attendance] Check-in: picker=${picker_id}, orchard=${orchard_id}`)

            return jsonResponse({
                picker_id,
                status: 'present',
                id: shift.id,
                already_checked_in: shift.alreadyCheckedIn,
                closed_shift_id: shift.closedShiftId,
                server_time: serverTime,
            }, origin)
        }

        // ── CHECK OUT ────────────────────────────────
        if (input.action === 'check_out') {
            const time = resolveTime(input)
            const nowISO = time.at
            const serverTime = new Date().toISOString()
            const record = await findShift(admin, input.attendance_id, input.picker_id, nowISO)
            const writer = await attendanceWriter(admin, supabase, caller, { pickerId: record.picker_id, orchardId: record.orchard_id },
                input.at ? { at: nowISO, date: record.date, checkIn: record.check_in } : null)

            // Reintento desde la cola (o ya lo cerró otro): no se toca, salvo una
            // salida provisional, que cede ante la real si es anterior
            if (record.check_out && !insideProvisional(record, nowISO)) {
                return jsonResponse({
                    id: record.id,
                    picker_id: record.picker_id,
                    check_out: record.check_out,
                    hours_worked: Math.max(0, Number(record.hours_worked ?? 0)),
                    already_checked_out: true,
                    server_time: serverTime,
                }, origin)
            }
            if (record.check_in && Date.parse(nowISO) <= Date.parse(record.check_in)) {
                throw new AuthError('CHECK_OUT_BEFORE_CHECK_IN: the check-out time is before the check-in.', 422)
            }

            // Descanso empezado y sin terminar: nadie sabe cuánto duró. Se
            // descuentan los 30 min normales (antes, todo hasta la salida: 120 min)
            // y break_end queda NULL: la hoja sale «sin fin de descanso», para revisar.
            const breakUpdate: Record<string, number> = {}
            let breakMinutes = record.break_minutes
            if (record.break_start && !record.break_end) {
                breakMinutes = PAY_RULES.mealBreakMinutes
                breakUpdate.break_minutes = breakMinutes
            }

            // Horas pagables con el cálculo único (descanso de 30 min no pagado)
            let hoursWorked: number | undefined
            if (record.check_in) {
                // Una corrección anterior a esta salida no la cubre (tope de 14 h)
                hoursWorked = shiftHours({
                    checkIn: record.check_in,
                    checkOut: nowISO,
                    breakStart: record.break_start,
                    breakMinutes,
                    corrected: correctionCovers(record.corrected_at, nowISO),
                }).hours
            }

            // Update attendance
            const { data: updated, error: updateErr } = await writer
                .from('daily_attendance')
                .update({
                    check_out: nowISO,
                    check_out_clock_skew_ms: time.skewMs,
                    status: 'present',
                    ...confirmedCheckOut(record),
                    ...breakUpdate,
                    ...(hoursWorked !== undefined ? { hours_worked: hoursWorked } : {}),
                })
                .eq('id', record.id)
                .select('id, picker_id, check_out')
                .single()

            if (updateErr) throw lockedPeriodError(updateErr.message) ?? dbFailure('Failed to update attendance', updateErr)

            await noteTeamOfThen(writer, record.id, nowISO)

            // Fichar la salida no da de baja a nadie: pickers.status no cambia

            console.info(`[Attendance] Check-out: picker=${record.picker_id}, hours=${hoursWorked}`)

            return jsonResponse({
                id: updated.id,
                picker_id: updated.picker_id,
                check_out: updated.check_out,
                hours_worked: hoursWorked ?? 0,
                already_checked_out: false,
                server_time: serverTime,
            }, origin)
        }

        // ── BREAK START / END ────────────────────────
        // Un descanso de comida por tramo, desde el pase de lista
        if (input.action === 'break_start' || input.action === 'break_end') {
            const time = resolveTime(input)
            const nowISO = time.at
            const serverTime = new Date().toISOString()
            const record = await findShift(admin, input.attendance_id, input.picker_id, nowISO)
            const writer = await attendanceWriter(admin, supabase, caller, { pickerId: record.picker_id, orchardId: record.orchard_id },
                input.at ? { at: nowISO, date: record.date, checkIn: record.check_in } : null)
            const reply = (extra: Record<string, unknown>) => jsonResponse({
                id: record.id, picker_id: record.picker_id, server_time: serverTime, ...extra,
            }, origin)

            let update: Record<string, string | number>
            if (input.action === 'break_start') {
                if (record.break_start && !record.break_end) {
                    return reply({ break_start: record.break_start, break_end: null, already: true })
                }
                if (record.break_start) {
                    throw new AuthError('BREAK_ALREADY_RECORDED: this shift already has a meal break. Change it in Timesheet.', 409)
                }
                if (record.check_out && !insideProvisional(record, nowISO)) {
                    throw new AuthError('SHIFT_CLOSED: this person is already checked out.', 409)
                }
                if (record.check_in && Date.parse(nowISO) < Date.parse(record.check_in)) {
                    throw new AuthError('BREAK_BEFORE_CHECK_IN: the break starts before the check-in.', 422)
                }
                update = { break_start: nowISO }
            } else {
                if (!record.break_start) {
                    throw new AuthError('BREAK_NOT_STARTED: there is no break to end.', 409)
                }
                if (record.break_end) {
                    return reply({ break_start: record.break_start, break_end: record.break_end, break_minutes: record.break_minutes, already: true })
                }
                // Fin marcado después de salir: no es el fin real, sigue para revisar
                if (record.check_out && Date.parse(nowISO) > Date.parse(record.check_out)) {
                    return reply({ break_start: record.break_start, break_end: null, break_minutes: record.break_minutes, already: true })
                }
                const end = Date.parse(nowISO) < Date.parse(record.break_start) ? record.break_start : nowISO
                update = { break_end: end, break_minutes: breakMinutesBetween(record.break_start, end) }
                // Ya había salido (anotado después): las horas pagables cambian
                if (record.check_in && record.check_out) {
                    update.hours_worked = shiftHours({
                        checkIn: record.check_in,
                        checkOut: record.check_out,
                        breakStart: record.break_start,
                        breakMinutes: update.break_minutes as number,
                        corrected: correctionCovers(record.corrected_at, record.check_out),
                    }).hours
                }
            }

            const { data: saved, error: breakErr } = await writer
                .from('daily_attendance')
                .update(update)
                .eq('id', record.id)
                .select('id, break_start, break_end, break_minutes')
            if (breakErr) throw lockedPeriodError(breakErr.message) ?? dbFailure('Failed to save the break', breakErr)
            if (!saved || saved.length === 0) throw new AuthError('Not allowed to change this timesheet', 403)

            await writeAudit(supabase, {
                action: input.action,
                table: 'daily_attendance',
                recordId: record.id,
                userId: user.id,
                oldValues: { break_start: record.break_start, break_end: record.break_end, break_minutes: record.break_minutes },
                // Hora del móvil: el desfase aplicado queda en la auditoría
                newValues: time.skewMs !== null ? { ...update, clock_skew_ms: time.skewMs } : update,
            })

            return reply({
                break_start: saved[0].break_start,
                break_end: saved[0].break_end,
                break_minutes: saved[0].break_minutes,
                already: false,
            })
        }

        // ── CORRECT ──────────────────────────────────
        if (input.action === 'correct') {
            await applyCorrection(supabase, admin, caller, input, input.reason)
            return jsonResponse({ success: true, attendance_id: input.attendance_id }, origin)
        }

        // ── CORRECT BATCH ────────────────────────────
        // La misma corrección para varios fichajes (p. ej. «salida a las 16:30
        // para todos»): resultados por índice, una fila de auditoría por
        // fichaje y los errores de una fila no tiran el lote.
        if (input.action === 'correct_batch') {
            const { items, reason } = input
            // Quien llama se cargó una vez; la caché de equipos de `caller` vale para todo el lote
            const results: Array<{ index: number; attendance_id: string; success: boolean; error?: string }> =
                new Array(items.length)

            for (let start = 0; start < items.length; start += BATCH_CONCURRENCY) {
                const chunk = items.slice(start, start + BATCH_CONCURRENCY)
                await Promise.all(chunk.map(async (item, offset) => {
                    const index = start + offset
                    try {
                        await applyCorrection(supabase, admin, caller, item, reason)
                        results[index] = { index, attendance_id: item.attendance_id, success: true }
                    } catch (err) {
                        const message = err instanceof Error ? err.message : String(err)
                        console.warn(`[Attendance] Batch correction failed: id=${item.attendance_id}, by=${user.id}: ${message}`)
                        results[index] = { index, attendance_id: item.attendance_id, success: false, error: message }
                    }
                }))
            }

            const succeeded = results.filter(r => r.success).length
            const failed = results.length - succeeded
            console.info(`[Attendance] Batch correction: ${succeeded}/${results.length} applied, by=${user.id}`)

            return jsonResponse({
                success: failed === 0,
                total: results.length,
                succeeded,
                failed,
                results,
            }, origin)
        }

        // ── ADD A MISSING SHIFT ──────────────────────
        if (input.action === 'add_shift') {
            const target = { pickerId: input.picker_id, orchardId: input.orchard_id }
            await assertCanTouchPicker(admin, caller, target)
            const { alreadyAdded, row } = await addShift(admin, supabase, {
                ...target, id: input.client_id, checkIn: input.check_in, checkOut: input.check_out,
                breakStart: input.break_start, breakMinutes: input.break_minutes, reason: input.reason, actorId: user.id,
            })
            if (!alreadyAdded) {
                const { notes: _notes, ...added } = row
                const { error } = await writeAudit(supabase, {
                    action: 'timesheet_added', table: 'daily_attendance', recordId: input.client_id, userId: user.id, newValues: added, reason: input.reason,
                })
                // El turno está añadido y su motivo va en la fila, que la BD ya auditó
                if (error) console.error(`[Attendance] Shift ${input.client_id} added, audit entry failed: ${error.message}`)
                console.info(`[Attendance] Shift added: id=${input.client_id}, by=${user.id}`)
            }
            return jsonResponse({ success: true, id: input.client_id, already_added: alreadyAdded, hours_worked: row.hours_worked }, origin)
        }

        // ── REMOVE A SHIFT ───────────────────────────
        if (input.action === 'remove_shift') {
            if (caller.role !== 'admin') throw new AuthError('Only an admin can remove a shift', 403)
            const { removed, buckets } = await removeShift(admin, supabase, {
                id: input.attendance_id, reason: input.reason, seenAt: input.current_updated_at, withBuckets: input.with_buckets,
            })
            if (buckets > 0) {
                return jsonResponse({ success: false, reason: 'HAS_BUCKETS', buckets, attendance_id: input.attendance_id }, origin)
            }
            if (removed) {
                const { error } = await writeAudit(supabase, {
                    action: 'timesheet_removed', table: 'daily_attendance', recordId: removed.id, userId: user.id,
                    oldValues: { ...removed }, newValues: { orchard_id: removed.orchard_id, date: removed.date }, reason: input.reason,
                })
                if (error) console.error(`[Attendance] Shift ${removed.id} removed, audit entry failed: ${error.message}`)
                console.info(`[Attendance] Shift removed: id=${removed.id}, by=${user.id}`)
            }
            return jsonResponse({ success: true, attendance_id: input.attendance_id }, origin)
        }

        throw new Error(`Unknown action`)

    } catch (error) {
        return errorResponse(error, origin, 'manage-attendance')
    }
})
