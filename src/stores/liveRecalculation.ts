/**
 * Recálculo de pago, horas y avisos tras los datos que llegan en vivo, agrupado.
 *
 * El cálculo recorre a toda la plantilla (300 personas): repetirlo por cada
 * cubeta congelaba las pantallas de todo el huerto cuando un runner volvía a
 * tener cobertura y subía 50 de golpe. El dato entra en el store al momento; el
 * cálculo, como mucho una vez cada LIVE_RECALC_MS y siempre después del último.
 */
export const LIVE_RECALC_MS = 400;

interface LiveRecalculation {
  /** ¿Siguen siendo los datos de este huerto y esta sesión? */
  isCurrent: () => boolean;
  recalculate: () => void;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let latest: LiveRecalculation | null = null;

/** Si ya hay uno esperando, este cambio entra en él */
export function scheduleLiveRecalculation(next: LiveRecalculation): void {
  latest = next;
  timer ??= setTimeout(flushLiveRecalculation, LIVE_RECALC_MS);
}

/** Hace ya el que está esperando, si lo hay (p. ej. antes de pasar a segundo plano) */
export function flushLiveRecalculation(): void {
  if (timer) clearTimeout(timer);
  const pending = latest;
  timer = null;
  latest = null;
  if (pending?.isCurrent()) pending.recalculate();
}
