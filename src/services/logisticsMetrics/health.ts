/**
 * logisticsMetrics/health.ts — Semáforo de salud logística para el panel del manager.
 *
 * Módulo puro sin React. Se calcula entero con las solicitudes y la hora: sale
 * lo mismo al recargar la página y en cualquier dispositivo.
 */
import { sumBins, waitingAt, type PickupRun } from './backlog';

export const AMBER_RATIO = 1.2; // TODO: ajustar con datos reales de turno
export const RED_RATIO = 1.5;   // TODO: ajustar con datos reales de turno
export const AMBER_SUSTAIN_MINUTES = 10;

const HOUR_MS = 3_600_000;
/** Mínimo para medir el ritmo: al empezar el turno unos minutos no dicen nada */
const MIN_ELAPSED_HOURS = 0.25;

/**
 * Horas que se tardaría en recoger lo pendiente al ritmo de hoy. Si aún no se
 * ha recogido nada no hay ritmo: cuenta lo que lleva esperando la más antigua.
 */
export function backlogHours(runs: ReadonlyArray<PickupRun>, shiftStart: Date, at: Date): number {
  const atMs = at.getTime();
  const waiting = waitingAt(runs, atMs);
  const pending = sumBins(waiting);
  if (pending === 0) return 0;

  const picked = sumBins(runs.filter(r => r.completedAt && Date.parse(r.completedAt) <= atMs));
  if (picked === 0) {
    const oldest = Math.min(...waiting.map(r => Date.parse(r.requestedAt)));
    return (atMs - oldest) / HOUR_MS;
  }
  const elapsed = Math.max(MIN_ELAPSED_HOURS, (atMs - shiftStart.getTime()) / HOUR_MS);
  return pending / (picked / elapsed);
}

/**
 * Rojo:   RED_RATIO horas pendientes o más (inmediato).
 * Ámbar:  AMBER_RATIO horas o más, ahora y hace AMBER_SUSTAIN_MINUTES.
 * Verde:  por debajo, o aún no sostenido.
 */
export function logisticsHealth(input: {
  runs: ReadonlyArray<PickupRun>;
  shiftStart: Date;
  now: Date;
}): 'green' | 'amber' | 'red' {
  const { runs, shiftStart, now } = input;
  const hours = backlogHours(runs, shiftStart, now);
  if (hours >= RED_RATIO) return 'red';
  if (hours < AMBER_RATIO) return 'green';
  const before = new Date(now.getTime() - AMBER_SUSTAIN_MINUTES * 60_000);
  return backlogHours(runs, shiftStart, before) >= AMBER_RATIO ? 'amber' : 'green';
}
