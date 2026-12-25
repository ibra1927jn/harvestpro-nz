/**
 * Fila sin variedad: la base pone «Unknown», y el mapa lo mismo donde no hay nada. La nómina usa «—»
 * y los móviles que aún no han vuelto a leer las filas, «Desconocida». Ninguna es una variedad.
 */
import type { TFunction } from './index';

export const UNKNOWN_VARIETY = 'Unknown';
const NOT_A_VARIETY = new Set(['', '—', UNKNOWN_VARIETY, 'Desconocida']);

export const isKnownVariety = (variety: string | null | undefined): variety is string =>
    !NOT_A_VARIETY.has((variety ?? '').trim());

/** La variedad como la escribieron, o «sin variedad» en el idioma de la app */
export const varietyLabel = (t: TFunction, variety: string | null | undefined): string =>
    isKnownVariety(variety) ? variety : t('orchardMap.no_variety');
