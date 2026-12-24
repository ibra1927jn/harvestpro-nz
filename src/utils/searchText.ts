/** Buscar personas y papeles por texto, escriba como escriba cada uno */

/** Sin tildes ni macrones y en minúsculas: «Pérez» = «perez», «Māhina» = «mahina» */
export const searchable = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Palabras de una búsqueda: los espacios y las comas solo separan */
export const searchWords = (query: string): string[] => query.split(/[\s,]+/).filter(Boolean);

/** ¿Están todas las palabras en alguno de los textos? Sin búsqueda, sí */
export function matchesSearch(query: string, ...texts: (string | null | undefined)[]): boolean {
    const text = searchable(texts.filter(Boolean).join(' '));
    return searchWords(searchable(query)).every(word => text.includes(word));
}
