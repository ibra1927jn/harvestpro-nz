/**
 * logisticsMetrics/cycleTime.ts — Métricas de tiempo de ciclo para runners.
 *
 * Módulo puro sin React.
 */
import type { PickupRun } from './backlog';

/**
 * avgCycleTime — promedio de segundos desde que se pide la recogida hasta que se completa.
 * Devuelve 0 si no hay runs completados.
 */
export function avgCycleTime(runs: PickupRun[]): number {
  const completed = runs.filter(
    (r): r is PickupRun & { durationSec: number } => r.durationSec !== null
  );

  if (completed.length === 0) return 0;

  const total = completed.reduce((sum, r) => sum + r.durationSec, 0);
  return total / completed.length;
}
