/**
 * safeStorage — localStorage con el almacenamiento lleno controlado.
 * El trabajo sin enviar no vive aquí (está en IndexedDB): esto solo guarda una copia de
 * lo que ya tiene el servidor, así que si no cabe se conserva la copia anterior.
 */
import { logger } from '@/utils/logger';

// Lo único que se puede tirar para hacer sitio. Nunca «todo lo demás»: ahí están la sesión,
// el idioma y la suscripción de avisos, y sin señal no se puede volver a entrar.
const DISPOSABLE_PREFIXES = ['ph_', 'harvestpro_qc_alerts_seen_'];

function freeDisposableKeys(): void {
    Object.keys(localStorage)
        .filter(key => DISPOSABLE_PREFIXES.some(prefix => key.startsWith(prefix)))
        .forEach(key => localStorage.removeItem(key));
}

export const safeStorage = {
    getItem: (name: string) => localStorage.getItem(name),
    setItem: (name: string, value: string) => {
        try {
            localStorage.setItem(name, value);
        } catch (e) {
            if (!(e instanceof DOMException && e.name === 'QuotaExceededError')) return;
            logger.warn('[Storage] Storage is full: freeing disposable keys');
            freeDisposableKeys();
            try {
                localStorage.setItem(name, value);
            } catch (retryError) {
                logger.error('[Storage] Still full: the previous copy is kept', retryError);
            }
        }
    },
    removeItem: (name: string) => localStorage.removeItem(name),
};
