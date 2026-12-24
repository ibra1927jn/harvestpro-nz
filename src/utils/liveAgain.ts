/** Reparto de las recargas: tras reiniciarse el servidor vuelven todos los móviles a la vez */
export const RELOAD_SPREAD_MS = 3000;

/**
 * Para `channel.subscribe(...)`: llama a `reload` cuando el canal vuelve tras un
 * corte. Lo que pasó mientras tanto no se reenvía, y con cobertura débil el móvil
 * no siempre avisa («online») de que perdió la red.
 * La primera apertura no recarga; cerrar el canal a propósito anula lo pendiente.
 */
export function reloadWhenLiveAgain(reload: () => void): (status: string) => void {
    let missed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    return status => {
        clearTimeout(timer);
        if (status !== 'SUBSCRIBED') {
            missed = status !== 'CLOSED';
            return;
        }
        if (missed) timer = setTimeout(reload, Math.random() * RELOAD_SPREAD_MS);
        missed = false;
    };
}
