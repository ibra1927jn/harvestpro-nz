/**
 * logisticsMetrics/backlog.ts — Bins pedidos y aún sin recoger, por hora de turno.
 *
 * Módulo puro sin React. Los datos son las solicitudes de transporte reales.
 */
import { buildShiftSlotsUntilNow } from '@/utils/time';

// ── Tipos compartidos del módulo ──────────────────────────────────────────────

/** Una solicitud de transporte: pendiente (completedAt null) o ya recogida */
export interface PickupRun {
  id: string;
  /** Quien pidió la recogida */
  runnerId: string;
  runnerName: string;
  requestedAt: string;  // ISO — cuando se solicitó el pickup
  completedAt: string | null; // ISO — null si aún en progreso
  durationSec: number | null; // null si no completado
  binsCount: number;
}

export interface BacklogPoint {
  hour: number;  // 0–23
  pending: number;
}

export interface RunnerStats {
  runnerId: string;
  name: string;
  cyclesToday: number;
  avgCycleSec: number;
}

/** Solicitudes ya hechas y todavía sin recoger en un momento dado */
export function waitingAt(runs: ReadonlyArray<PickupRun>, atMs: number): PickupRun[] {
  return runs.filter(r =>
    Date.parse(r.requestedAt) <= atMs && (!r.completedAt || Date.parse(r.completedAt) > atMs)
  );
}

export function sumBins(runs: ReadonlyArray<PickupRun>): number {
  return runs.reduce((sum, r) => sum + r.binsCount, 0);
}

// ── Función principal ─────────────────────────────────────────────────────────

/** Bins pendientes al acabar cada hora del turno (la hora en curso, ahora mismo) */
export function binBacklogSeries(params: {
  runs: ReadonlyArray<PickupRun>;
  shiftStart: string; // "07:00"
  now: Date;
}): BacklogPoint[] {
  const { runs, shiftStart, now } = params;
  const nowMs = now.getTime();

  // Tramos desde el inicio de turno hasta la hora actual (no hay hora de fin de turno)
  return buildShiftSlotsUntilNow(shiftStart, now)
    .filter(slot => slot.slotStartMs <= nowMs)
    .map(slot => ({
      hour: slot.hour,
      pending: sumBins(waitingAt(runs, Math.min(slot.slotEndMs - 1, nowMs))),
    }));
}
