/**
 * appUpdate.ts — que una app instalada que nunca se cierra llegue a la versión nueva.
 *
 * El navegador solo mira si hay versión nueva al cargar la página, y una app que se
 * retoma cada mañana no vuelve a cargarla. Aquí se pregunta de vez en cuando y, con la
 * nueva ya descargada, se cambia cuando la persona vuelve después de un rato fuera:
 * nunca mientras la usa ni con algo a medias.
 */
import { logger } from './logger';

/** Cada cuánto se pregunta si hay versión nueva */
export const CHECK_EVERY_MS = 60 * 60_000;
/** Tiempo fuera a partir del cual recargar no interrumpe nada */
export const AWAY_MS = 5 * 60_000;
const TICK_MS = 60_000;

const TEXT_FIELDS =
  'textarea, input:not([type]), input[type="text"], input[type="search"], input[type="tel"], input[type="email"], input[type="number"], input[type="password"]';

/** Una ventana abierta (el escáner con un lote, un formulario) o algo escrito sin enviar */
function hasSomethingHalfDone(): boolean {
  if (document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')) return true;
  return Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(TEXT_FIELDS)).some(f => f.value !== '');
}

/** @returns función para dejar de mirar */
export function watchForNewVersion(
  sw: ServiceWorkerContainer | undefined = typeof navigator === 'undefined' ? undefined : navigator.serviceWorker,
  reload: () => void = () => window.location.reload()
): () => void {
  if (!sw) return () => {};
  // La primera instalación también cambia de controlador, y no es una versión nueva
  let hadController = !!sw.controller;
  let outdated = false;
  let checkedAt = Date.now(); // al cargar la página ya lo mira el navegador
  let hiddenAt: number | null = null;

  const check = () => {
    if (!navigator.onLine || Date.now() - checkedAt < CHECK_EVERY_MS) return;
    checkedAt = Date.now();
    sw.getRegistration()
      .then(registration => registration?.update())
      .catch(e => logger.debug('[appUpdate] Could not check for a new version:', e));
  };
  const onControllerChange = () => {
    outdated = hadController;
    hadController = true;
  };
  const onVisibilityChange = () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      return;
    }
    const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
    hiddenAt = null;
    if (outdated && away >= AWAY_MS && !hasSomethingHalfDone()) {
      reload();
      return;
    }
    check();
  };

  sw.addEventListener('controllerchange', onControllerChange);
  document.addEventListener('visibilitychange', onVisibilityChange);
  const timer = setInterval(check, TICK_MS);
  return () => {
    sw.removeEventListener('controllerchange', onControllerChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    clearInterval(timer);
  };
}
