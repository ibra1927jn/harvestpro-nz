/**
 * Tramos de daily_attendance: qué tramo toca cada fichaje de manage-attendance
 * y cómo se abre uno. Una persona puede trabajar en varios huertos el mismo
 * día y los móviles sin red mandan sus fichajes horas después, en cualquier
 * orden respecto a los de otros móviles.
 */
import { AuthError, type DbError, dbFailure } from './errors.ts'
import { lockedPeriodError } from './attendance-access.ts'
import { assertCorrectionTimes, timesheetChanged } from './correction-times.ts'
import { correctedBreak } from './meal-break.ts'
import { PAY_RULES, shiftHours, shiftNeedsReview } from './pay-rules.ts'

// deno-lint-ignore no-explicit-any
type Db = { from: (table: string) => any; rpc: (fn: string, args: Record<string, unknown>) => any }

export interface ShiftRow {
    id: string
    picker_id: string
    orchard_id: string
    date: string
    check_in: string | null
    check_out: string | null
    /** La salida la puso el servidor (entró en otro sitio): la real la sustituye */
    check_out_provisional: boolean
    break_start: string | null
    break_end: string | null
    break_minutes: number | null
    hours_worked: number | null
    corrected_at: string | null
    notes: string | null
}

export const SHIFT_COLUMNS = 'id, picker_id, orchard_id, date, check_in, check_out, check_out_provisional, break_start, break_end, break_minutes, hours_worked, corrected_at, notes'

/** Nota del tramo que llega tarde y se guarda ya terminado */
export const EARLIER_SHIFT_NOTE = 'Auto-closed: sent late, ends at the next check-in of the day. Review check-out time.'

/** Día en Nueva Zelanda de un instante */
export function nzDate(iso: string): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date(iso))
}

const ms = (iso: string) => Date.parse(iso)
const DAY_MS = 86_400_000
const dayBefore = (iso: string) => nzDate(new Date(ms(iso) - DAY_MS).toISOString())

/** Turno que no existe o está borrado: definitivo, y quien fichó lo ve en sus fallidos */
export const shiftNotFound = () => new AuthError('SHIFT_NOT_FOUND: this check-in was not found (it may have been deleted).', 404)

/** ¿Cae `at` dentro de un tramo cuya salida puso el servidor? Entonces aún admite descansos y su salida real */
export function insideProvisional(shift: ShiftRow, at: string): boolean {
    return shift.check_out_provisional && shift.check_out !== null && ms(at) < ms(shift.check_out)
}

/** Columnas al fichar la salida real: deja de ser provisional y se quita la nota automática */
export function confirmedCheckOut(shift: ShiftRow): Record<string, unknown> {
    return {
        check_out_provisional: false,
        ...(shift.notes?.startsWith('Auto-closed:') ? { notes: null } : {}),
    }
}

/**
 * Tramo de una salida o un descanso. Se busca con la clave de servicio: el
 * alcance lo comprueba después assertCanTouchPicker (403) y la escritura va
 * con el JWT de quien llama (RLS).
 *
 * El tramo por id (borrado = no existe). Si terminó de forma provisional porque
 * la persona ya estaba fichada en ESE huerto (dos móviles), lo posterior es del
 * tramo que sigue. Si el id no existe y viene pickerId (la entrada sin red se
 * encontró con un tramo ya abierto y no creó el suyo), el tramo abierto de esa
 * persona ese día, nunca uno que empezó después de `at`.
 */
export async function findShift(db: Db, id: string, pickerId: string | undefined, at: string): Promise<ShiftRow> {
    const { data, error } = await db.from('daily_attendance').select(SHIFT_COLUMNS).eq('id', id).is('deleted_at', null).maybeSingle()
    if (error) throw dbFailure('Shift lookup failed', error)
    const byId = data as ShiftRow | null
    const goesOn = byId !== null && byId.check_out_provisional && !insideProvisional(byId, at)
    if (byId && !goesOn) return byId

    const person = byId?.picker_id ?? pickerId
    if (person) {
        // Como mucho hay uno abierto por persona y día (índice único)
        const { data, error: openErr } = await db.from('daily_attendance').select(SHIFT_COLUMNS)
            .eq('picker_id', person).eq('date', byId?.date ?? nzDate(at)).is('check_out', null).is('deleted_at', null)
            .lte('check_in', at).order('check_in', { ascending: false }).limit(1).maybeSingle()
        if (openErr) throw dbFailure('Shift lookup failed', openErr)
        const open = data as ShiftRow | null
        if (open && (!byId || open.orchard_id === byId.orchard_id)) return open
        // Entró tarde delante de un turno ya cerrado: nada más va a recoger lo que
        // hizo después, así que para su móvil sigue abierto (el solape se paga una vez)
        if (!open && byId?.notes === EARLIER_SHIFT_NOTE) return { ...byId, check_out: null }
    }
    if (byId) return byId
    throw shiftNotFound()
}

export interface PersonRow {
    id: string
    status: string | null
    archived_at: string | null
    deleted_at: string | null
}

/**
 * ¿RRHH ya la había dado de baja (o borrado) a esa hora? Lo que trabajó antes
 * y llega tarde sí se guarda. De baja sin fecha: no se sabe, no se ficha. Misma
 * regla que la política «No check-in after the person left» de la BD.
 */
export function hadLeft(person: PersonRow, at: string): boolean {
    if (person.deleted_at && ms(person.deleted_at) <= ms(at)) return true
    if (person.status !== 'archived' && person.status !== 'inactive') return false
    return !person.archived_at || ms(person.archived_at) <= ms(at)
}

interface CorrectedTimes {
    check_in?: string | null
    check_out?: string | null
    break_start?: string | null
    break_minutes?: number | null
}

/** La misma hora para quien corrige: la hoja trabaja en minutos (manda 06:30:00 por 06:30:20) */
const sameMinute = (a: string | null | undefined, b: string | null | undefined) =>
    a && b ? Math.floor(ms(a) / 60_000) === Math.floor(ms(b) / 60_000) : !a && !b

/**
 * ¿Esta corrección da por revisadas las horas (corrected_at)? En un tramo que se
 * queda en más de 14 h (salida olvidada) quita el tope y deja aprobarlo, así que
 * solo vale si alguien ha mirado la salida:
 * - tiene que traerla. Un lote que solo anota el descanso o la entrada, no;
 * - los editores de antes mandan siempre las horas que enseñan (el de ahora, solo
 *   lo que cambia): si llegan igual y lo que cambia es el descanso, es una
 *   corrección del descanso. Guardar la hoja tal cual sí la confirma.
 * Si no vale, quien corrigió queda en audit_logs y no en la hoja.
 */
export function reviewsHours(correction: CorrectedTimes, shift: CorrectedTimes, now: number = Date.now()): boolean {
    const checkIn = correction.check_in || shift.check_in
    const checkOut = correction.check_out || shift.check_out
    // Sin cerrar: una corrección de ahora no cubre la salida que venga después
    // (correctionCovers). Una de antes que llegue tarde, sí: el descanso solo firma
    // mientras esa salida no pueda pasar de las 14 h
    if (!checkIn || !checkOut) {
        return Boolean(correction.check_in || correction.check_out)
            || (!!checkIn && now - ms(checkIn) <= PAY_RULES.maxUnreviewedShiftHours * 3_600_000)
    }
    if (!shiftNeedsReview({ checkIn, checkOut })) return true
    if (!correction.check_out) return false
    const timesKept = sameMinute(checkIn, shift.check_in) && sameMinute(checkOut, shift.check_out)
    const breakChanged = (correction.break_start !== undefined && !sameMinute(correction.break_start, shift.break_start))
        || (correction.break_minutes != null && correction.break_minutes !== shift.break_minutes)
    return !(timesKept && breakChanged)
}

export interface CheckInInput {
    pickerId: string
    orchardId: string
    /** Id del tramo generado en el móvil: reintentar no lo duplica */
    clientId?: string
    at: string
    skewMs: number | null
    /** Quien ficha */
    actorId: string
}

export interface CheckInResult {
    id: string
    alreadyCheckedIn: boolean
    /** Tramo de otro huerto que se ha cerrado */
    closedShiftId: string | null
}

/** ¿Ese tramo, con el id que puso el móvil, ya se guardó? (reintento) */
async function alreadySaved(admin: Db, clientId: string, pickerId: string): Promise<boolean> {
    const { data: same, error } = await admin.from('daily_attendance').select('id, picker_id, deleted_at').eq('id', clientId).maybeSingle()
    if (error) throw dbFailure('Shift lookup failed', error)
    if (!same) return false
    if (same.picker_id !== pickerId) throw new AuthError('client_id belongs to another person', 409)
    if (same.deleted_at) throw shiftNotFound()
    return true
}

/** A nadie se le apunta un turno de cuando RRHH ya le había dado de baja */
async function assertWorkedThen(admin: Db, pickerId: string, at: string): Promise<void> {
    const { data: person, error: personErr } = await admin.from('pickers')
        .select('id, status, archived_at, deleted_at').eq('id', pickerId).maybeSingle()
    if (personErr) throw dbFailure('Picker lookup failed', personErr)
    if (!person) throw new AuthError('PERSON_NOT_FOUND: this person does not exist.', 404)
    if (hadLeft(person as PersonRow, at)) {
        throw new AuthError('PERSON_ARCHIVED: this person had already left at that time. Ask HR to bring them back first.', 409)
    }
}

/** Dos entradas con menos de esto entre ellas son la misma (doble toque, dos móviles a la vez) */
const SAME_CHECK_IN_MS = 60_000

/** Otro fichaje de la misma persona se cruzó: volver a mirar y decidir de nuevo (PT409: SHIFT_CHANGED) */
const isRace = (error: DbError) => error.code === '23505' || error.code === '40001' || error.code === 'PT409'

/**
 * Abre un tramo. `admin` (clave de servicio) ve los tramos de otros huertos,
 * que quien ficha no ve por RLS; `asUser` es la sesión de quien ficha.
 * El alcance (huerto, equipo) ya está comprobado.
 */
export async function checkIn(admin: Db, asUser: Db, input: CheckInInput, retry = true): Promise<CheckInResult> {
    const { pickerId, orchardId, clientId, at } = input

    // Reintento desde la cola: ese tramo ya se creó
    if (clientId && await alreadySaved(admin, clientId, pickerId)) {
        return { id: clientId, alreadyCheckedIn: true, closedShiftId: null }
    }
    await assertWorkedThen(admin, pickerId, at)

    const date = nzDate(at)
    const { data: today, error: todayErr } = await admin.from('daily_attendance')
        .select('id, orchard_id, check_in, check_out')
        .eq('picker_id', pickerId).eq('date', date).is('deleted_at', null).order('check_in')
    if (todayErr) throw dbFailure('Shift lookup failed', todayErr)
    const shifts = today as Pick<ShiftRow, 'id' | 'orchard_id' | 'check_in' | 'check_out'>[]
    // Móvil antiguo sin client_id que reintenta: el mismo fichaje, no otro
    const repeated = shifts.find(s => s.orchard_id === orchardId && s.check_in && ms(s.check_in) === ms(at))
    if (repeated) return { id: repeated.id, alreadyCheckedIn: true, closedShiftId: null }

    // Como mucho un tramo abierto por día (índice único)
    const open = shifts.find(s => !s.check_out)
    const openedLater = Boolean(open?.check_in && ms(open.check_in) - ms(at) > SAME_CHECK_IN_MS)
    if (open && !openedLater && open.orchard_id === orchardId) {
        // Ya está trabajando aquí. La presencia sale de daily_attendance: no se toca
        // pickers.status (situación laboral), así no se reactiva a nadie archivado
        return { id: open.id, alreadyCheckedIn: true, closedShiftId: null }
    }

    if (open && !openedLater) {
        if (open.check_in && ms(open.check_in) >= ms(at)) {
            throw new AuthError('CHECK_IN_CONFLICT: this person was checked in at another orchard at that same time.', 409)
        }
        // Sigue abierto en otro huerto: se cierra (para revisar la salida real) y se
        // abre aquí en una sola transacción. Si algo se rechaza, no cambia nada.
        const { data: id, error } = await admin.rpc('check_in_from_other_orchard', {
            p_actor: input.actorId,
            p_open_shift_id: open.id,
            p_shift_id: clientId ?? null,
            p_picker_id: pickerId,
            p_orchard_id: orchardId,
            p_at: at,
            p_clock_skew_ms: input.skewMs,
        })
        if (error && retry && isRace(error)) return checkIn(admin, asUser, input, false)
        if (error) throw lockedPeriodError(error.message) ?? dbFailure('Failed to check in from another orchard', error)
        return { id: id as string, alreadyCheckedIn: false, closedShiftId: open.id }
    }

    // Hay un tramo (abierto o ya cerrado) que empezó DESPUÉS de esta hora: este
    // fichaje llega tarde. No se toca aquel; este entra terminado donde empieza el
    // siguiente, hasta que llegue su salida (findShift / check_out).
    const next = shifts.find(s => s.check_in && ms(s.check_in) > ms(at))
    const { data: created, error } = await asUser.from('daily_attendance').insert({
        ...(clientId ? { id: clientId } : {}),
        picker_id: pickerId,
        orchard_id: orchardId,
        date,
        check_in: at,
        check_in_clock_skew_ms: input.skewMs,
        status: 'present',
        // Quien ficha queda como recorded_by (el verified_by del cuerpo no cuenta).
        // verified_by es la APROBACIÓN de nómina/manager (approve-timesheet): antes
        // se ponía aquí y toda hoja de horas nacía aprobada, sin nada pendiente.
        recorded_by: input.actorId,
        ...(next ? {
            check_out: next.check_in,
            check_out_provisional: true,
            hours_worked: shiftHours({ checkIn: at, checkOut: next.check_in }).hours,
            notes: EARLIER_SHIFT_NOTE,
        } : {}),
    }).select('id').single()
    if (error && retry && isRace(error)) return checkIn(admin, asUser, input, false)
    if (error) throw lockedPeriodError(error.message) ?? dbFailure('Failed to create attendance', error)
    return { id: created.id, alreadyCheckedIn: false, closedShiftId: null }
}

export interface AddShiftInput {
    /** Id generado en la pantalla: repetir el envío no añade dos */
    id: string
    pickerId: string
    orchardId: string
    checkIn: string
    checkOut: string
    breakStart?: string
    breakMinutes?: number
    reason: string
    /** Quien lo añade */
    actorId: string
}

/** ¿Tiene ya un turno a esas horas, en cualquier huerto? Uno sin cerrar llega, como mucho, a las 14 h */
async function overlapsAnother(admin: Db, { pickerId, checkIn: from, checkOut: to }: AddShiftInput): Promise<boolean> {
    const { data, error } = await admin.from('daily_attendance').select('check_in, check_out')
        .eq('picker_id', pickerId).is('deleted_at', null).gte('date', dayBefore(from)).lte('date', nzDate(to))
    if (error) throw dbFailure('Shift lookup failed', error)
    return (data as Pick<ShiftRow, 'check_in' | 'check_out'>[]).some(s => {
        if (!s.check_in) return false
        const end = s.check_out ? ms(s.check_out) : ms(s.check_in) + PAY_RULES.maxUnreviewedShiftHours * 3_600_000
        return ms(s.check_in) < ms(to) && end > ms(from)
    })
}

/**
 * Añade un turno ya terminado que nadie fichó (Hoja de horas). El alcance ya está
 * comprobado; se escribe con la sesión de quien lo añade, así que el día cerrado, la
 * semana cerrada y «sin aprobar» los pone la BD. El motivo va también en la fila.
 */
export async function addShift(admin: Db, asUser: Db, input: AddShiftInput, retry = true): Promise<{ alreadyAdded: boolean; row: Record<string, unknown> }> {
    const date = nzDate(input.checkIn)
    const times = { check_in: input.checkIn, check_out: input.checkOut, break_start: input.breakStart }
    assertCorrectionTimes({ date }, times)
    const mealBreak = correctedBreak({}, { break_start: input.breakStart, break_minutes: input.breakMinutes })
    if (!mealBreak) throw new AuthError('BREAK_NOT_RECORDED: this shift has no meal break. Enter when the break started.', 422)
    const row = {
        id: input.id,
        picker_id: input.pickerId,
        orchard_id: input.orchardId,
        date,
        check_in: input.checkIn,
        check_out: input.checkOut,
        ...mealBreak.update,
        hours_worked: shiftHours({ checkIn: input.checkIn, checkOut: input.checkOut, breakStart: mealBreak.start, breakMinutes: mealBreak.minutes }).hours,
        status: 'present',
        recorded_by: input.actorId,
        notes: `Added later: ${input.reason}`,
    }
    if (await alreadySaved(admin, input.id, input.pickerId)) return { alreadyAdded: true, row }
    await assertWorkedThen(admin, input.pickerId, input.checkIn)
    if (await overlapsAnother(admin, input)) {
        throw new AuthError('SHIFT_OVERLAP: this person already has a shift at that time, here or in another orchard. Correct that one instead.', 409)
    }
    const { error } = await asUser.from('daily_attendance').insert(row).select('id').single()
    if (error?.code === '23505' && retry) return addShift(admin, asUser, input, false)
    if (error) throw lockedPeriodError(error.message) ?? dbFailure('Failed to add the shift', error)
    return { alreadyAdded: false, row }
}

/** Cubetas que se quedarían sin turno al quitar este; con otro turno ese día, ninguna */
async function bucketsLeftAlone(admin: Db, shift: ShiftRow): Promise<number> {
    const { data: sameDay, error } = await admin.from('daily_attendance').select('id')
        .eq('picker_id', shift.picker_id).eq('date', shift.date).is('deleted_at', null)
    if (error) throw dbFailure('Shift lookup failed', error)
    if ((sameDay as { id: string }[]).some(s => s.id !== shift.id)) return 0
    // De víspera a pasado mañana en UTC cabe el día NZ entero y lo de después de medianoche
    const noon = ms(`${shift.date}T12:00:00Z`)
    const { data, error: bucketErr } = await admin.from('bucket_records').select('scanned_at')
        .eq('picker_id', shift.picker_id).is('deleted_at', null)
        .gte('scanned_at', new Date(noon - 2 * DAY_MS).toISOString()).lte('scanned_at', new Date(noon + 2 * DAY_MS).toISOString())
    if (bucketErr) throw dbFailure('Bucket lookup failed', bucketErr)
    return (data as { scanned_at: string }[]).filter(b => nzDate(b.scanned_at) === shift.date
        || (shift.check_in && shift.check_out && ms(b.scanned_at) >= ms(shift.check_in) && ms(b.scanned_at) <= ms(shift.check_out))).length
}

export interface RemoveShiftInput {
    id: string
    reason: string
    /** updated_at de la hoja que se vio */
    seenAt?: string
    /** Ya avisado de que tiene cubetas ese día */
    withBuckets?: boolean
}

/**
 * Quita un turno que no existió (se tocó otro nombre): deleted_at, nunca se borra.
 * Solo admin, comprobado antes y otra vez en la BD. Sin turno, sus cubetas de ese día
 * no dejan cerrar la semana: se avisa antes (`buckets`, sin quitar nada).
 */
export async function removeShift(admin: Db, asUser: Db, input: RemoveShiftInput): Promise<{ removed: ShiftRow | null; buckets: number }> {
    const { data, error } = await admin.from('daily_attendance').select(`${SHIFT_COLUMNS}, deleted_at, updated_at`).eq('id', input.id).maybeSingle()
    if (error) throw dbFailure('Shift lookup failed', error)
    const shift = data as (ShiftRow & { deleted_at: string | null; updated_at: string }) | null
    if (!shift) throw shiftNotFound()
    if (shift.deleted_at) return { removed: null, buckets: 0 }
    if (input.seenAt && ms(input.seenAt) !== ms(shift.updated_at)) throw timesheetChanged()

    const buckets = input.withBuckets ? 0 : await bucketsLeftAlone(admin, shift)
    if (buckets > 0) return { removed: null, buckets }

    const { data: hidden, error: hideErr } = await asUser.from('daily_attendance')
        .update({ deleted_at: new Date().toISOString(), notes: `Removed: ${input.reason}` })
        .eq('id', shift.id).eq('updated_at', shift.updated_at).select('id')
    if (hideErr) throw lockedPeriodError(hideErr.message) ?? dbFailure('Failed to remove the shift', hideErr)
    if (!hidden || hidden.length === 0) throw timesheetChanged()
    return { removed: shift, buckets: 0 }
}
