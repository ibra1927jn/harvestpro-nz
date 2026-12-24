/**
 * Descanso de comida de un fichaje tras una corrección (manage-attendance):
 * inicio, duración y fin siempre coherentes entre sí.
 */
import { PAY_RULES } from './pay-rules.ts'

/** Máximo de break_minutes (CHECK de daily_attendance) */
export const BREAK_MAX_MINUTES = 120

export interface RecordedBreak {
    break_start?: string | null
    break_minutes?: number | null
}

/**
 * Descanso que queda: `start` y `minutes` para calcular las horas y `update`
 * con las columnas a escribir (vacío si la corrección no toca el descanso).
 * - Duración: la corregida; si no, la que tenía; en un descanso nuevo, 30.
 * - Quitado: sin fin y otra vez 30, para que uno anotado después no herede
 *   los minutos del borrado.
 * `null` si llega una duración sin ningún descanso anotado.
 */
export function correctedBreak(
    existing: RecordedBreak,
    correction: RecordedBreak,
): { start: string | null; minutes: number; update: Record<string, string | number | null> } | null {
    const start = correction.break_start !== undefined ? correction.break_start : existing.break_start ?? null
    const given = correction.break_minutes ?? undefined
    if (correction.break_start === undefined && given === undefined) {
        return { start, minutes: existing.break_minutes ?? PAY_RULES.mealBreakMinutes, update: {} }
    }
    if (!start) {
        if (given !== undefined) return null
        return {
            start: null,
            minutes: PAY_RULES.mealBreakMinutes,
            update: { break_start: null, break_end: null, break_minutes: PAY_RULES.mealBreakMinutes },
        }
    }
    const kept = existing.break_start ? existing.break_minutes : null
    const minutes = given ?? kept ?? PAY_RULES.mealBreakMinutes
    return {
        start,
        minutes,
        // El fin es inicio + minutos: sin él, el pase de lista lo daría por «en descanso»
        update: { break_start: start, break_minutes: minutes, break_end: new Date(Date.parse(start) + minutes * 60_000).toISOString() },
    }
}
