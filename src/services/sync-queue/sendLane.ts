/**
 * Un carril de envío, igual para las cubetas, la cola de cambios y los mensajes:
 * - Una pasada cada vez. Lo que se pide con una en marcha sale justo detrás.
 * - Si queda algo se repite solo, esperando el doble cada vez hasta 5 minutos: con señal
 *   floja (o un 503) nada avisa de que ya se puede enviar.
 * - Cada carril va a su ritmo: un archivo que no acaba de subir no retiene lo demás.
 */
import { logger } from '@/utils/logger';

export const RETRY_BASE_MS = 15_000;
export const RETRY_MAX_MS = 300_000;
/** Con algo nuevo que enviar no se espera más que esto desde el último intento */
export const NEW_WORK_MS = 30_000;

/** Lo que deja una pasada: cuántos salieron y cuántos esperan a la siguiente */
export interface PassResult {
  sent: number;
  remaining: number;
}

export interface SendLane {
  /** Envía ya, y la espera vuelve a empezar desde abajo. Devuelve cuántos salieron */
  send(): Promise<number>;
  /** Hay algo nuevo: termina una espera larga, sin insistir con cada cosa que llega */
  soon(): void;
  /** Ni un intento más hasta el próximo send */
  stop(): void;
}

export function createSendLane(pass: () => Promise<PassResult>, baseMs = RETRY_BASE_MS): SendLane {
  let running: Promise<number> | null = null;
  let again = false;
  let stopped = false;
  let delay = baseMs;
  // Reloj que no salta (performance.now): al corregir la hora del móvil se paraba todo
  let endedAt = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timerAt = Infinity;

  const cancel = () => {
    clearTimeout(timer);
    timerAt = Infinity;
  };
  const runAt = (at: number) => {
    cancel();
    timerAt = at;
    timer = setTimeout(run, Math.max(0, at - performance.now()));
  };

  const drain = async (): Promise<number> => {
    let sent = 0;
    let remaining = 0;
    do {
      again = false;
      try {
        const result = await pass();
        sent += result.sent;
        remaining = result.remaining;
      } catch (e) {
        // El sistema cierra a veces la base del móvil al volver de segundo plano, o se
        // corta la señal: sin saber qué queda, se vuelve a intentar
        logger.warn('[SendLane] The pass failed, will retry:', e);
        remaining = 1;
      }
    } while (again && !stopped);
    running = null;
    endedAt = performance.now();
    if (remaining > 0 && !stopped) {
      runAt(endedAt + delay);
      delay = Math.min(delay * 2, RETRY_MAX_MS);
    } else {
      delay = baseMs;
    }
    return sent;
  };

  function run(): Promise<number> {
    if (running) {
      again = true;
    } else {
      cancel();
      running = drain();
    }
    return running;
  }

  return {
    send() {
      stopped = false;
      delay = baseMs;
      return run();
    },
    soon() {
      if (stopped) return;
      if (running) {
        again = true;
        return;
      }
      const at = endedAt + Math.min(delay, NEW_WORK_MS);
      if (at < timerAt) runAt(at);
    },
    stop() {
      stopped = true;
      cancel();
    },
  };
}
