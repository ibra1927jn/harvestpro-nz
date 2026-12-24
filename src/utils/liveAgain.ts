/** Reparto de las recargas: tras reiniciarse el servidor vuelven todos los móviles a la vez */
export const RELOAD_SPREAD_MS = 3000;

/**
 * Para `channel.subscribe(...)`: llama a `reload` cuando el canal vuelve tras un
 * corte. Lo que pasó mientras tanto no se reenvía, y con cobertura débil el móvil
 * no siempre avisa («online») de que perdió la red.
 * La primera apertura no recarga (solo llama a `afterOpening`, si se da: lo que pasó
 * entre la carga y la apertura); cerrar el canal a propósito anula lo pendiente.
 */
export function reloadWhenLiveAgain(reload: () => void, afterOpening?: () => void): (status: string) => void {
    let missed = false;
    let opened = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    return status => {
        clearTimeout(timer);
        if (status !== 'SUBSCRIBED') {
            missed = status !== 'CLOSED';
            return;
        }
        const next = missed ? reload : opened ? undefined : afterOpening;
        if (next) timer = setTimeout(next, Math.random() * RELOAD_SPREAD_MS);
        missed = false;
        opened = true;
    };
}
