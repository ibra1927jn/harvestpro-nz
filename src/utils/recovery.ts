/**
 * recovery.ts — salir de una pantalla de error sin perder nada (ErrorBoundary y
 * ComponentErrorBoundary).
 */

/** Versión para la que ya se probó a recargar (sessionStorage: solo esta pestaña) */
const RELOADED_KEY = 'harvestpro_reloaded_for';
const STORE_KEY = 'harvest-pro-storage';

/** Chrome, Firefox y Safari, cuando no llega un trozo de la app (import dinámico) */
const MISSING_CHUNK = /dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

export const isMissingChunk = (error: unknown): boolean =>
    error instanceof Error && MISSING_CHUNK.test(error.message);

/**
 * Al publicar una versión, los trozos de la anterior desaparecen: con la app abierta,
 * la siguiente pantalla que se abría daba error y «reintentar» no servía (React.lazy
 * recuerda el fallo). Recargar trae la versión nueva. Una vez por versión: sin señal,
 * o si de verdad falta el archivo, no puede quedarse recargando.
 * @returns true si se está recargando
 */
export function reloadForNewVersion(error: unknown): boolean {
    if (!isMissingChunk(error)) return false;
    const running = Array.from(document.scripts).find(s => s.type === 'module' && s.src)?.src ?? '';
    try {
        if (sessionStorage.getItem(RELOADED_KEY) === running) return false;
        sessionStorage.setItem(RELOADED_KEY, running);
    } catch {
        return false; // sin poder apuntarlo podría recargar sin fin
    }
    window.location.reload();
    return true;
}

/** ¿Responde el servidor? (navigator.onLine dice que sí con una red que no lleva a nada) */
async function serverAnswers(): Promise<boolean> {
    try {
        await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/health`, {
            mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(8000),
        });
        return true;
    } catch {
        return false;
    }
}

/**
 * Tira las copias que la app puede volver a bajar, por si una está rota, y recarga.
 * Nunca la app guardada para abrir sin señal (el service worker no la vuelve a bajar
 * hasta la versión siguiente), ni la sesión, los ajustes o el trabajo sin enviar.
 * Sin señal no toca nada: esas copias son lo único que hay.
 * @returns false si no hay señal
 */
export async function clearCopiesAndReload(): Promise<boolean> {
    if (!(await serverAnswers())) return false;
    try {
        const names = await caches.keys();
        await Promise.all(names.filter(n => !n.includes('precache')).map(n => caches.delete(n)));
    } catch { /* sin Cache Storage: no hay copias */ }
    try {
        localStorage.removeItem(STORE_KEY);
    } catch { /* almacenamiento bloqueado */ }
    window.location.reload();
    return true;
}
