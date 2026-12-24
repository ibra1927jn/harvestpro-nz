/**
 * Horas que no pueden ser verdad en una corrección de la hoja (manage-attendance,
 * correct y correct_batch). Antes se guardaban sin avisar: una salida puesta antes
 * de que llegue cerraba el turno (y la real, fichada después, ya no contaba), y un
 * descanso fuera del turno no se descontaba. Solo se mira lo que la corrección cambia.
 */
import { AuthError } from './errors.ts'
import { FUTURE_TOLERANCE_MS } from './device-time.ts'
import { nzDateOf } from './pay-rules.ts'

export interface ShiftTimes {
    check_in?: string | null
    check_out?: string | null
    break_start?: string | null
}

const DAY_MS = 86_400_000
const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : null)
const refuse = (message: string) => new AuthError(message, 422)

export function assertCorrectionTimes(shift: ShiftTimes & { date: string }, change: ShiftTimes, now: number = Date.now()): void {
    const changed = (key: keyof ShiftTimes) => {
        const value = ms(change[key])
        return value !== null && value !== ms(shift[key]) ? value : null
    }
    const newIn = changed('check_in')
    const newOut = changed('check_out')
    const newBreak = changed('break_start')
    const checkIn = newIn ?? ms(shift.check_in)
    const checkOut = newOut ?? ms(shift.check_out)

    if (Math.max(newIn ?? 0, newOut ?? 0) > now + FUTURE_TOLERANCE_MS) {
        throw refuse('TIME_IN_FUTURE: that time has not arrived yet.')
    }
    if (newIn !== null && Math.abs(Date.parse(nzDateOf(new Date(newIn))) - Date.parse(shift.date)) > DAY_MS) {
        throw refuse('CHECK_IN_OTHER_DAY: the check-in is not on the day of this timesheet.')
    }
    if ((newIn !== null || newOut !== null) && checkIn !== null && checkOut !== null) {
        if (checkOut <= checkIn) throw refuse('CHECK_OUT_BEFORE_CHECK_IN: the check-out must be after the check-in.')
        if (newOut !== null && checkOut - checkIn > DAY_MS) throw refuse('SHIFT_TOO_LONG: a shift cannot be longer than 24 hours.')
    }
    if (newBreak !== null && ((checkIn !== null && newBreak < checkIn) || (checkOut !== null && newBreak >= checkOut))) {
        throw refuse('BREAK_OUTSIDE_SHIFT: the break must be inside the shift.')
    }
}

export const timesheetChanged = () =>
    new AuthError('TIMESHEET_CHANGED: someone changed this timesheet meanwhile. Refresh and try again.', 409)

/**
 * La pantalla manda entrada y salida aunque solo se toque una: sobre una hoja que
 * otra persona corrigió después de abrirla, la dejaba como estaba. La misma
 * corrección reenviada (se perdió la respuesta) no cambia nada: no es un conflicto.
 */
export function assertSeenVersion(
    shift: ShiftTimes & { updated_at: string; break_minutes?: number | null },
    change: ShiftTimes & { break_minutes?: number },
    seenAt: string | undefined,
): void {
    if (!seenAt || Date.parse(seenAt) === Date.parse(shift.updated_at)) return
    const times: (keyof ShiftTimes)[] = ['check_in', 'check_out', 'break_start']
    const changes = times.some(key => change[key] !== undefined && ms(change[key]) !== ms(shift[key]))
        || (change.break_minutes !== undefined && change.break_minutes !== shift.break_minutes)
    if (changes) throw timesheetChanged()
}
