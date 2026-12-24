/**
 * Quién puede fichar / corregir a quién: UNA sola regla para check_in,
 * check_out, correct y correct_batch de manage-attendance. Misma regla que la
 * política RLS "Manage attendance" (migración 20261023011000_attendance_team_scope):
 *
 * - admin: cualquier persona en cualquier huerto
 * - manager: su huerto
 * - team_leader: su huerto, y la persona es de SU equipo o no tiene equipo
 *   (regla del 16-10: puede coger a gente sin equipo); nunca otro equipo
 * - nadie salvo admin toca su propio fichaje
 *
 * El servidor lo comprueba antes de escribir para responder 403 con un
 * mensaje claro (RLS solo dejaría la fila sin tocar) y antes de usar la clave
 * de servicio (check_in cierra con ella el turno abierto en otro huerto).
 */
import { AuthError, dbErrorKind, dbFailure } from './errors.ts'

export interface AttendanceCaller {
    id: string
    role: string
    orchardId: string | null
    /** Caché persona → fila de pickers (null = no existe) para no repetir la búsqueda en un lote */
    teamCache?: Map<string, PickerTeam | null>
}

export interface PickerTeam {
    id: string
    team_leader_id: string | null
}

// deno-lint-ignore no-explicit-any
type Db = { from: (table: string) => any }
// deno-lint-ignore no-explicit-any
type RpcDb = Db & { rpc: (fn: string, args: Record<string, unknown>) => any }

/** Rol y huerto de quien llama (la fila propia de users se lee con su sesión) */
export async function loadAttendanceCaller(db: Db, userId: string): Promise<AttendanceCaller> {
    const { data, error } = await db.from('users').select('role, orchard_id').eq('id', userId).single()
    // Sin fila (PGRST116) = cuenta inexistente; un corte de la BD no es un rechazo
    if (error && dbErrorKind(error) !== 'refused') throw dbFailure('Account lookup failed', error)
    if (error || !data) throw new AuthError('Account not found', 403)
    return {
        id: userId,
        role: String(data.role ?? ''),
        orchardId: (data.orchard_id as string | null) ?? null,
        teamCache: new Map(),
    }
}

/**
 * Regla pura (sin red): null si puede, o el motivo del 403.
 * `picker` = fila de pickers de la persona (null si no existe).
 */
export function attendanceDenialReason(
    caller: AttendanceCaller,
    picker: PickerTeam | null,
    orchardId: string,
    pickerId?: string,
): string | null {
    if (caller.role === 'admin') return null
    if ((pickerId ?? picker?.id) === caller.id) return 'You cannot change your own attendance'
    if (!caller.orchardId || caller.orchardId !== orchardId) {
        return 'You can only manage attendance in your own orchard'
    }
    if (caller.role === 'manager') return null
    if (caller.role === 'team_leader') {
        if (!picker) return 'Person not found in this orchard'
        if (picker.team_leader_id === null || picker.team_leader_id === caller.id) return null
        return 'You can only change attendance of your own team or of people without a team'
    }
    return 'Not allowed to manage attendance'
}

/** Motivo del 403 con el equipo de AHORA, o null. `db` debe ver la fila de pickers (clave de servicio). */
async function denialNow(db: Db, caller: AttendanceCaller, target: { pickerId: string; orchardId: string }): Promise<string | null> {
    let picker: PickerTeam | null = null
    if (caller.role === 'team_leader' && target.pickerId !== caller.id) {
        const cached = caller.teamCache?.get(target.pickerId)
        if (cached !== undefined) {
            picker = cached
        } else {
            const { data, error } = await db.from('pickers')
                .select('id, team_leader_id')
                .eq('id', target.pickerId)
                .maybeSingle()
            if (error) throw dbFailure('Picker lookup failed', error)
            picker = (data as PickerTeam | null) ?? null
            caller.teamCache?.set(target.pickerId, picker)
        }
    }
    return attendanceDenialReason(caller, picker, target.orchardId, target.pickerId)
}

/**
 * Lanza AuthError 403 si quien llama no puede tocar los fichajes de esta
 * persona en este huerto. `db` debe ver la fila de pickers (clave de servicio).
 */
export async function assertCanTouchPicker(
    db: Db,
    caller: AttendanceCaller,
    target: { pickerId: string; orchardId: string },
): Promise<void> {
    const reason = await denialNow(db, caller, target)
    if (reason) throw new AuthError(reason, 403)
}

/** Fichaje guardado sin señal: su hora, y el día y la entrada del turno al que pertenece */
export interface PastEntry {
    at: string
    date: string
    /** Salida o descanso: cuándo empezó el turno */
    checkIn?: string | null
}

/**
 * Con qué cliente se escribe un fichaje: la sesión de quien ficha (RLS). RLS solo
 * conoce el equipo de hoy, y RRHH pudo mover a la persona antes de que llegara lo
 * que su líder fichó sin señal. Entonces decide la misma regla con el equipo que
 * tenía a esa hora (o si el turno empezó siendo suya), y se escribe con la clave de
 * servicio; el día cerrado, que con ella no se mira, se comprueba aquí.
 */
export async function attendanceWriter<T extends RpcDb>(
    admin: T,
    asUser: T,
    caller: AttendanceCaller,
    target: { pickerId: string; orchardId: string },
    past: PastEntry | null,
): Promise<T> {
    const reason = await denialNow(admin, caller, target)
    if (!reason) return asUser
    if (!past || !caller.teamCache?.get(target.pickerId)) throw new AuthError(reason, 403)

    const ask = async (fn: string, args: Record<string, unknown>) => {
        const { data, error } = await admin.rpc(fn, args)
        if (error) throw dbFailure(`${fn} failed`, error)
        return data
    }
    const leaderAt = (at: string) => ask('picker_team_leader_at', { p_picker_id: target.pickerId, p_at: at }) as Promise<string | null>
    const then = { id: target.pickerId, team_leader_id: await leaderAt(past.at) }
    const allowed = !attendanceDenialReason(caller, then, target.orchardId, target.pickerId)
        || (caller.orchardId === target.orchardId && !!past.checkIn && await leaderAt(past.checkIn) === caller.id)
    if (!allowed) throw new AuthError(reason, 403)
    if (await ask('is_attendance_day_closed', { p_orchard_id: target.orchardId, p_date: past.date })) {
        throw lockedPeriodError('DAY_CLOSED')!
    }
    return admin
}

/**
 * Errores de la BD que tienen respuesta propia: día cerrado (B3) y semana de
 * pago cerrada, o persona ya de baja → 409 con el código delante para que la app
 * lo reconozca;
 * semana cerrándose → 503.
 */
export function lockedPeriodError(message: string | undefined): AuthError | null {
    if (!message) return null
    if (message.includes('DAY_CLOSED')) {
        return new AuthError('DAY_CLOSED: this day is closed. Only an admin can change its timesheets.', 409)
    }
    if (message.includes('PAY_WEEK_CLOSED')) {
        return new AuthError('PAY_WEEK_CLOSED: the pay week of this timesheet is closed. Reopen it to change timesheets.', 409)
    }
    if (message.includes('PERSON_LEFT')) {
        return new AuthError('PERSON_LEFT: this person had already left on that day. Ask HR to bring them back first.', 409)
    }
    // Nómina la está cerrando AHORA: dura unos segundos, el móvil reintenta (503)
    if (message.includes('PAY_WEEK_CLOSING')) {
        return new AuthError('PAY_WEEK_CLOSING: payroll is closing this pay week right now. Try again in a minute.', 503)
    }
    return null
}
