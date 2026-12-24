import { useEffect } from 'react';

let locks = 0;
let before = '';

/**
 * La página de detrás no se mueve mientras haya una ventana abierta. Una sola cuenta para
 * todas: cada una guardaba lo que encontró, y si dos se cerraban en otro orden la página se
 * quedaba bloqueada hasta recargar.
 */
export function useScrollLock(active = true): void {
    useEffect(() => {
        if (!active) return;
        const style = document.body.style;
        if (locks++ === 0) {
            before = style.overflow;
            style.overflow = 'hidden';
        }
        return () => {
            if (--locks === 0) style.overflow = before;
        };
    }, [active]);
}
