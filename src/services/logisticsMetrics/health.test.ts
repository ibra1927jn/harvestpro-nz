/**
 * health.test.ts — semáforo de logística con los viajes reales.
 */
import { describe, it, expect } from 'vitest';
import { backlogHours, logisticsHealth, AMBER_RATIO, RED_RATIO, AMBER_SUSTAIN_MINUTES } from './health';
import type { PickupRun } from './backlog';

const at = (hhmm: string) => new Date(`2026-04-14T${hhmm}:00+12:00`);
const START = at('07:00');
let n = 0;
const run = (requested: string, completed: string | null, bins: number): PickupRun => ({
  id: String(n++), runnerId: 'ru1', runnerName: 'Ana', binsCount: bins,
  requestedAt: at(requested).toISOString(), completedAt: completed ? at(completed).toISOString() : null, durationSec: null,
});
const health = (runs: PickupRun[], now: string) => logisticsHealth({ runs, shiftStart: START, now: at(now) });

describe('backlogHours', () => {
  it('sin nada pendiente es 0', () => {
    expect(backlogHours([run('08:00', '08:20', 4)], START, at('09:00'))).toBe(0);
  });

  it('son las horas que se tarda en vaciar lo pendiente al ritmo de hoy', () => {
    // 20 bins recogidos en 2 h = 10 por hora; quedan 5
    expect(backlogHours([run('07:10', '08:00', 20), run('08:50', null, 5)], START, at('09:00'))).toBeCloseTo(0.5);
  });

  it('si aún no se ha recogido nada, lo que lleva esperando la más antigua', () => {
    expect(backlogHours([run('08:00', null, 3), run('08:45', null, 3)], START, at('09:00'))).toBeCloseTo(1);
  });
});

describe('logisticsHealth', () => {
  it('verde sin solicitudes', () => {
    expect(health([], '09:00')).toBe('green');
  });

  it('la primera solicitud del día no enciende el rojo', () => {
    expect(health([run('07:20', null, 2)], '07:25')).toBe('green');
  });

  it('poco después de empezar, con un viaje hecho y dos por hacer, sigue en verde', () => {
    expect(health([run('07:05', '07:15', 4), run('07:15', null, 4), run('07:18', null, 4)], '07:20')).toBe('green');
  });

  it(`rojo cuando lo pendiente son ${RED_RATIO} horas de trabajo o más`, () => {
    // 20 bins en 2 h = 10 por hora; 15 pendientes
    expect(health([run('07:10', '08:00', 20), run('08:55', null, 15)], '09:00')).toBe('red');
  });

  it('rojo si nadie recoge nada durante hora y media', () => {
    expect(health([run('07:30', null, 1)], '09:00')).toBe('red');
  });

  it(`ámbar desde ${AMBER_RATIO} horas, solo si dura ${AMBER_SUSTAIN_MINUTES} minutos`, () => {
    // 1 h 15 min esperando; hace 10 min llevaba 1 h 5 min (aún por debajo)
    expect(health([run('07:45', null, 1)], '09:00')).toBe('green');
    // 1 h 25 min esperando; hace 10 min llevaba 1 h 15 min
    expect(health([run('07:35', null, 1)], '09:00')).toBe('amber');
  });
});
