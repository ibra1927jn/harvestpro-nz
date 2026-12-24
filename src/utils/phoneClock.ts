/**
 * Reloj del móvil: la hora «buena» sale de sumarle el desfase medido contra el
 * servidor (clockSkew del store) cuando es grande.
 */
/** Desfase a partir del cual se corrige la hora y se avisa (como las cubetas) */
export const CLOCK_SKEW_WARN_MS = 2 * 60 * 1000;

/** Corrección que se aplica a la hora del móvil: el desfase medido si es grande */
export function appliedSkew(skewMs: number): number {
    return Math.abs(skewMs) > CLOCK_SKEW_WARN_MS ? skewMs : 0;
}

/** Hora «buena»: la del móvil más el desfase medido si es grande */
export function correctedNow(skewMs: number, nowMs = Date.now()): string {
    return new Date(nowMs + appliedSkew(skewMs)).toISOString();
}
