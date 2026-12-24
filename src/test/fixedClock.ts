/**
 * Reloj fijo para tests que calculan la paga de «hoy»: en un festivo de NZ las
 * horas y las cubetas van a 1,5x, así que con el reloj real esos tests fallan
 * cada festivo aunque la app esté bien (pasó el 25-12-2026).
 * Solo se falsea Date: los temporizadores siguen siendo los de verdad.
 */
import { afterEach, beforeEach, vi } from 'vitest';

/** Miércoles laborable normal, 14:00 en Nueva Zelanda (mínimo legal 23,95) */
export const ORDINARY_WORKDAY = '2026-04-15T02:00:00.000Z';
/** Navidad, 14:00 en Nueva Zelanda (NZDT) */
export const CHRISTMAS_DAY = '2026-12-25T01:00:00.000Z';

export function setClock(iso: string): void {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(iso) });
}

/** Llamar en un describe: cada test empieza en esa fecha y al acabar vuelve el reloj real */
export function useFixedClock(iso: string = ORDINARY_WORKDAY): void {
    beforeEach(() => setClock(iso));
    afterEach(() => {
        vi.useRealTimers();
    });
}
