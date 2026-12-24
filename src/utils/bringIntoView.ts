/**
 * `ref` de un aviso que sale arriba de una lista larga: al aparecer se trae a la vista (el
 * botón que lo provocó puede estar varias pantallas más abajo). Estable: solo al aparecer.
 */
export const bringIntoView = (el: HTMLElement | null): void => el?.scrollIntoView?.({ block: 'center' });
