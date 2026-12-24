/**
 * backlog.test.ts — bins pedidos y aún sin recoger, hora a hora.
 */
import { describe, it, expect } from 'vitest';
import { binBacklogSeries, type PickupRun } from './backlog';

const at = (hhmm: string, date = '2026-04-14') => `${date}T${hhmm}:00+12:00`;
const run = (requested: string, completed: string | null, bins = 1): PickupRun => ({
  id: `${requested}-${bins}`, runnerId: 'ru1', runnerName: 'Ana', binsCount: bins,
  requestedAt: requested, completedAt: completed,
  durationSec: completed ? (Date.parse(completed) - Date.parse(requested)) / 1000 : null,
});
const byHour = (runs: PickupRun[], now: string) =>
  Object.fromEntries(binBacklogSeries({ runs, shiftStart: '07:00', now: new Date(now) }).map(p => [p.hour, p.pending]));

describe('binBacklogSeries', () => {
  it('sin solicitudes no hay bins pendientes', () => {
    expect(Object.values(byHour([], at('12:00'))).every(n => n === 0)).toBe(true);
  });

  it('cada bin cuenta desde que se pide hasta que se recoge', () => {
    const series = byHour([
      run(at('08:10'), at('08:40'), 3),   // pedido y recogido dentro de la misma hora
      run(at('08:30'), at('09:30'), 2),
      run(at('10:30'), null, 4),          // sigue esperando
    ], at('11:30'));
    expect(series).toMatchObject({ 7: 0, 8: 2, 9: 0, 10: 4, 11: 4 });
  });

  it('lo que quedó de ayer sin recoger sigue pendiente hoy', () => {
    expect(byHour([run(at('16:00', '2026-04-13'), null, 5)], at('08:30'))).toMatchObject({ 7: 5, 8: 5 });
  });

  it('la hora en curso se mide ahora, no al final de la hora', () => {
    // Recogido a las 9:50 según el servidor; a las 9:20 aún está pendiente
    expect(byHour([run(at('09:05'), at('09:50'), 2)], at('09:20'))).toMatchObject({ 9: 2 });
  });

  it('antes de empezar el turno no hay horas que enseñar', () => {
    expect(binBacklogSeries({ runs: [], shiftStart: '07:00', now: new Date(at('06:00')) })).toEqual([]);
  });
});
