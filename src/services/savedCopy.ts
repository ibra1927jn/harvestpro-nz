/**
 * ¿Lo último que se leyó de una tabla salió del servidor, o de la copia que guarda el
 * service worker (public/sw-api-cache.js) para abrir sin señal? Contesta 200 en los dos
 * casos; en la copia va la hora a la que se guardó.
 */
import { urlOf } from './fetchTimeout';

/** tabla → hora (ms) de la copia con la que se contestó la última lectura */
const copies = new Map<string, number>();

export function noteSavedCopies(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await base(input, init);
    const table = /\/rest\/v1\/(\w+)(\?|$)/.exec(urlOf(input))?.[1];
    if (table && (init?.method ?? 'GET') === 'GET') {
      const at = Number(response.headers?.get('x-hp-stored-at'));
      if (at) copies.set(table, at);
      else copies.delete(table);
    }
    return response;
  };
}

/** Hora de la copia más vieja de estas tablas; null si todas las contestó el servidor */
export function savedCopyAt(...tables: string[]): number | null {
  const times = tables.flatMap(t => copies.get(t) ?? []);
  return times.length ? Math.min(...times) : null;
}
