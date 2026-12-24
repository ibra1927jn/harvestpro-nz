/**
 * cycleTime.test.ts — Tests para avgCycleTime
 */
import { describe, it, expect } from 'vitest';
import { avgCycleTime } from './cycleTime';
import type { PickupRun } from './backlog';

// Helpers para construir fixtures
const makeRun = (overrides: Partial<PickupRun> = {}): PickupRun => ({
  id: 'r1',
  runnerId: 'ru1',
  runnerName: 'Ana',
  requestedAt: '2026-04-14T08:00:00+12:00',
  completedAt: '2026-04-14T08:05:00+12:00',
  durationSec: 300,
  binsCount: 1,
  ...overrides,
});

describe('avgCycleTime', () => {
  it('devuelve 0 si no hay runs', () => {
    expect(avgCycleTime([])).toBe(0);
  });

  it('devuelve durationSec cuando hay un solo run completado', () => {
    const runs: PickupRun[] = [makeRun({ durationSec: 300 })];
    expect(avgCycleTime(runs)).toBe(300);
  });

  it('promedia solo los runs completados (ignora durationSec=null)', () => {
    const runs: PickupRun[] = [
      makeRun({ id: 'r1', durationSec: 200 }),
      makeRun({ id: 'r2', durationSec: 400 }),
      makeRun({ id: 'r3', durationSec: null, completedAt: null }), // en progreso
    ];
    // Promedio de 200 y 400 = 300
    expect(avgCycleTime(runs)).toBe(300);
  });

  it('devuelve 0 si todos los runs están en progreso', () => {
    const runs: PickupRun[] = [
      makeRun({ durationSec: null, completedAt: null }),
      makeRun({ durationSec: null, completedAt: null }),
    ];
    expect(avgCycleTime(runs)).toBe(0);
  });
});
