/**
 * Tramos de daily_attendance: qué tramo toca cada fichaje de manage-attendance
 * y cómo se abre uno. Una persona puede trabajar en varios huertos el mismo
 * día y los móviles sin red mandan sus fichajes horas después, en cualquier
 * orden respecto a los de otros móviles.
 */
import { AuthError, type DbError, dbFailure } from './errors.ts'
import { lockedPeriodError } from './attendance-access.ts'
import { shiftHours, shiftNeedsReview } from './pay-rules.ts'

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
export function reviewsHours(correction: CorrectedTimes, shift: CorrectedTimes): boolean {
    const checkIn = correction.check_in || shift.check_in
    const checkOut = correction.check_out || shift.check_out
    // Sin cerrar: una corrección de ahora no cubre la salida que venga después (correctionCovers)
    if (!checkIn || !checkOut) return Boolean(correction.check_in || correction.check_out)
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
    if (clientId) {
        const { data: same, error } = await admin.from('daily_attendance').select('id, picker_id, deleted_at').eq('id', clientId).maybeSingle()
        if (error) throw dbFailure('Shift lookup failed', error)
        if (same) {
            if (same.picker_id !== pickerId) throw new AuthError('client_id belongs to another person', 409)
            if (same.deleted_at) throw shiftNotFound()
            return { id: same.id, alreadyCheckedIn: true, closedShiftId: null }
        }
    }

    const { data: person, error: personErr } = await admin.from('pickers')
        .select('id, status, archived_at, deleted_at').eq('id', pickerId).maybeSingle()
    if (personErr) throw dbFailure('Picker lookup failed', personErr)
    if (!person) throw new AuthError('PERSON_NOT_FOUND: this person does not exist.', 404)
    if (hadLeft(person as PersonRow, at)) {
        throw new AuthError('PERSON_ARCHIVED: this person had already left at that time. Ask HR to bring them back first.', 409)
    }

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
