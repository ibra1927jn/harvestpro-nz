/**
 * Un carril de envío, igual para las cubetas, la cola de cambios y los mensajes:
 * - Una pasada cada vez. Lo que se pide con una en marcha sale justo detrás.
 * - Si queda algo se repite solo, esperando el doble cada vez hasta 5 minutos: con señal
 *   floja (o un 503) nada avisa de que ya se puede enviar.
 * - Tras un intento fallido siempre hay una pausa: sin señal cada uno tarda medio minuto,
 *   y uno detrás de otro la radio no descansaría.
 * - Cada carril va a su ritmo: un archivo que no acaba de subir no retiene lo demás.
 */
import { logger } from '@/utils/logger';

export const RETRY_BASE_MS = 15_000;
export const RETRY_MAX_MS = 300_000;
/** Con algo nuevo que enviar no se espera más que esto desde el último envío */
export const NEW_WORK_MS = 30_000;

/** Lo que deja una pasada: cuántos salieron y cuántos esperan a la siguiente */
export interface PassResult {
  sent: number;
  remaining: number;
  /** Algo no pasó (sin señal, servidor caído) */
  failed?: boolean;
}

export interface SendLane {
  /** Envía ya, y la espera vuelve a empezar desde abajo. Devuelve cuántos salieron */
  send(): Promise<number>;
  /** Hay algo nuevo: termina una espera larga, sin insistir con cada cosa que llega */
  soon(): void;
  /** Ni un intento más, se pida como se pida, hasta el próximo start */
  stop(): void;
  start(): void;
}

export function createSendLane(pass: () => Promise<PassResult>, baseMs = RETRY_BASE_MS): SendLane {
  let running: Promise<number> | null = null;
  let again = false;
  let stopped = false;
  let delay = baseMs;
  // Reloj que no salta (performance.now): al corregir la hora del móvil se paraba todo
  let triedAt = -Infinity;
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
    let result: PassResult;
    do {
      again = false;
      try {
        result = await pass();
      } catch (e) {
        // El sistema cierra a veces la base del móvil al volver de segundo plano, o se
        // corta la señal: sin saber qué queda, se vuelve a intentar
        logger.warn('[SendLane] The pass failed, will retry:', e);
        result = { sent: 0, remaining: 1, failed: true };
      }
      sent += result.sent;
    } while (again && !result.failed && !stopped);
    running = null;
    const now = performance.now();
    if (sent > 0 || result.failed) triedAt = now;
    if ((again || result.remaining > 0) && !stopped) {
      runAt(now + (again ? Math.min(delay, NEW_WORK_MS) : delay));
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

  const send = async (): Promise<number> => {
    if (stopped) return 0;
    delay = baseMs;
    return run();
  };

  return {
    send,
    soon() {
      if (stopped) return;
      if (running) {
        again = true;
        return;
      }
      const at = triedAt + Math.min(delay, NEW_WORK_MS);
      if (at < timerAt) runAt(at);
    },
    stop() {
      stopped = true;
      cancel();
    },
    start() {
      stopped = false;
      triedAt = -Infinity;
      void send();
    },
  };
}
