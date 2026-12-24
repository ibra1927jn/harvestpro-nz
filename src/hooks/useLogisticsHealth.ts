/**
 * useLogisticsHealth — Resumen de logística del manager (semáforo, bins por
 * recoger, tiempo de recogida, ranking), calculado con las solicitudes de
 * transporte reales: las activas y los viajes completados hoy.
 *
 * Recibe los datos de `useLogistics` en vez de pedirlos: la pantalla los carga
 * una sola vez y abre un solo canal en vivo (dos iguales se anulan).
 */
import { useEffect, useMemo, useState } from 'react';
import { useHarvestStore } from '@/stores/useHarvestStore';
import type { UseLogisticsResult } from '@/hooks/useLogistics';
import { binBacklogSeries, avgCycleTime, logisticsHealth, runnerLeaderboard } from '@/services/logisticsMetrics';
import type { BacklogPoint, PickupRun, RunnerStats } from '@/services/logisticsMetrics';
import { buildShiftSlotsUntilNow } from '@/utils/time';

const DEFAULT_SHIFT_START = '07:00';
/** El semáforo depende del tiempo que llevan esperando las solicitudes */
const CLOCK_MS = 60_000;

export interface RecentEvent {
  id: string;
  type: 'pickup_requested' | 'row_blocked' | 'alert';
  label: string;
  at: string; // ISO
}

export interface LogisticsHealthData {
  /** 'none': hoy no se ha pedido ninguna recogida, no hay nada que juzgar */
  health: 'green' | 'amber' | 'red' | 'none';
  backlogSeries: BacklogPoint[];
  avgPickup: number;  // segundos desde que se pide hasta que se completa
  runnerLeaderboard: RunnerStats[];
  recentEvents: RecentEvent[];
  isLoading: boolean;
}

export function useLogisticsHealth(
  { requests, history, isLoading }: Pick<UseLogisticsResult, 'requests' | 'history' | 'isLoading'>
): LogisticsHealthData {
  const shiftStart = useHarvestStore(s => s.settings)?.shift_start_time ?? DEFAULT_SHIFT_START;

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), CLOCK_MS);
    return () => clearInterval(id);
  }, []);

  const trips = useMemo((): PickupRun[] => history.map(h => ({
    id: h.id,
    runnerId: h.requested_by,
    runnerName: h.requester_name,
    requestedAt: h.started_at,
    completedAt: h.completed_at,
    durationSec: Math.max(0, (Date.parse(h.completed_at) - Date.parse(h.started_at)) / 1000),
    binsCount: h.bins_count,
  })), [history]);

  const runs = useMemo((): PickupRun[] => [
    ...trips,
    ...requests.map((r): PickupRun => ({
      id: r.id,
      runnerId: r.requested_by,
      runnerName: r.requester_name,
      requestedAt: r.created_at,
      completedAt: null,
      durationSec: null,
      binsCount: r.bins_count,
    })),
  ], [trips, requests]);

  const { backlogSeries, health } = useMemo(() => {
    // Lo recién llegado puede ser posterior al último tic del reloj
    const at = new Date(Math.max(now.getTime(), ...runs.map(r => Date.parse(r.completedAt ?? r.requestedAt))));
    const firstSlot = buildShiftSlotsUntilNow(shiftStart, at)[0];
    return {
      backlogSeries: binBacklogSeries({ runs, shiftStart, now: at }),
      health: runs.length === 0 ? 'none' as const : logisticsHealth({ runs, shiftStart: firstSlot ? new Date(firstSlot.slotStartMs) : at, now: at }),
    };
  }, [runs, shiftStart, now]);

  const recentEvents = useMemo((): RecentEvent[] => [...requests]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 5)
    .map((req): RecentEvent => ({
      id: req.id,
      type: 'pickup_requested',
      label: req.requester_name,
      at: req.created_at,
    })), [requests]);

  return {
    health,
    backlogSeries,
    avgPickup: useMemo(() => avgCycleTime(trips), [trips]),
    runnerLeaderboard: useMemo(() => runnerLeaderboard(trips), [trips]),
    recentEvents,
    isLoading,
  };
}
