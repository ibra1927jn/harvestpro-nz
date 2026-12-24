/**
 * useLogisticsHealth — el resumen del manager sale de las solicitudes de
 * transporte reales. Antes se inventaban recogidas con las horas de cada
 * runner: el semáforo quedaba en rojo desde el primer bin y el «tiempo de
 * recogida» eran las horas trabajadas.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useLogisticsHealth } from './useLogisticsHealth';
import type { TransportLog, TransportRequest } from '@/services/logistics-dept.service';

vi.mock('@/stores/useHarvestStore', () => ({
  useHarvestStore: (selector: (s: unknown) => unknown) => selector({ settings: { shift_start_time: '07:00' } }),
}));

const at = (hhmm: string) => `2026-04-14T${hhmm}:00+12:00`;
const trip = (id: string, who: string, from: string, to: string, bins: number): TransportLog => ({
  id, requested_by: who, requester_name: who.toUpperCase(), tractor_id: 'v1', tractor_name: 'T1', driver_name: 'Dana',
  from_zone: 'A1', to_zone: 'Warehouse', bins_count: bins, started_at: at(from), completed_at: at(to),
  duration_minutes: Math.round((Date.parse(at(to)) - Date.parse(at(from))) / 60000),
});
const waiting = (id: string, from: string, bins: number, status: TransportRequest['status'] = 'pending'): TransportRequest => ({
  id, requested_by: 'ana', requester_name: 'ANA', zone: 'A1', bins_count: bins, priority: 'normal', status, created_at: at(from),
});
const use = (requests: TransportRequest[], history: TransportLog[]) =>
  renderHook(() => useLogisticsHealth({ requests, history, isLoading: false }));

describe('useLogisticsHealth', () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date(at('09:30')) }); });
  afterEach(() => { vi.useRealTimers(); });

  it('sin solicitudes ni viajes hoy no hay semáforo: no se puede decir que va al día', () => {
    const { result } = use([], []);
    expect(result.current).toMatchObject({ health: 'none', avgPickup: 0, runnerLeaderboard: [], recentEvents: [], isLoading: false });
  });

  it('el tiempo medio va de pedir la recogida a completarla', () => {
    const { result } = use([], [trip('1', 'ana', '08:00', '08:10', 4), trip('2', 'ben', '08:00', '08:20', 4)]);
    expect(result.current.avgPickup).toBe(15 * 60);
  });

  it('el ranking cuenta los bins de los viajes hechos hoy por quien los pidió', () => {
    const { result } = use([waiting('9', '09:20', 50)], [
      trip('1', 'ana', '08:00', '08:10', 4), trip('2', 'ben', '08:00', '08:20', 7), trip('3', 'ana', '09:00', '09:20', 2),
    ]);
    expect(result.current.runnerLeaderboard.map(r => [r.name, r.cyclesToday, r.avgCycleSec])).toEqual([['BEN', 7, 1200], ['ANA', 6, 900]]);
  });

  it('la gráfica enseña los bins pedidos y sin recoger', () => {
    const { result } = use([waiting('9', '09:20', 5, 'assigned')], [trip('1', 'ana', '07:30', '08:10', 4)]);
    expect(Object.fromEntries(result.current.backlogSeries.map(p => [p.hour, p.pending]))).toEqual({ 7: 4, 8: 0, 9: 5 });
  });

  it('el semáforo avanza solo con el paso del tiempo', () => {
    const { result } = use([waiting('9', '09:20', 1)], []);
    expect(result.current.health).toBe('green');
    act(() => { vi.advanceTimersByTime(90 * 60_000); });
    expect(result.current.health).toBe('red');
  });

  it('eventos: las cinco solicitudes más nuevas', () => {
    const { result } = use(['08:00', '08:10', '08:20', '08:30', '08:40', '08:50'].map((h, i) => waiting(String(i), h, 1)), []);
    expect(result.current.recentEvents.map(e => e.id)).toEqual(['5', '4', '3', '2', '1']);
  });
});
