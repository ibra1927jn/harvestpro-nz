/**
 * Con la app abierta se instala una versión nueva y los ficheros de la anterior
 * desaparecen: si las reglas de validación no se habían cargado, la cola no enviaba nada
 * hasta reabrir la app. Se cargan en la primera pasada, aunque no haya nada que enviar.
 */
import { describe, it, expect, vi } from 'vitest';

const loaded = vi.hoisted(() => vi.fn());
vi.mock('../sync.schemas', () => { loaded(); return {}; });

import { runQueuePass } from './runQueuePass';

describe('first pass of the queue', () => {
  it('leaves the validation rules loaded even with nothing to send', async () => {
    await runQueuePass({
      getQueue: async () => [],
      categorizeError: () => 'unknown',
      moveToDeadLetter: async () => true,
      setLastSyncTime: async () => undefined,
    });
    await vi.waitFor(() => expect(loaded).toHaveBeenCalled());
  });
});
