/**
 * De quién (o de qué bin) es un código leído o escrito a mano, y lo que el escáner
 * enseña de cada uno.
 */

/** Una pegatina del lote en curso. Cada cubeta ya está en el móvil: esto es solo la lista */
export interface BatchRow {
  code: string;
  /** Sin nombre: nadie en este móvil tiene ese ID (se guarda igual, para revisar) */
  name?: string;
  /** Cubetas apuntadas a este código en el lote */
  count: number;
  /** Las que el móvil no pudo guardar: hay que volver a escanear */
  failed: number;
  /** Leído otra vez: no se suma solo (la cámara lee la misma pegatina muchas veces) */
  repeat: boolean;
}

/** Qué ha pasado con un código */
export type ScanVerdict =
  | { state: 'added'; code: string; known: boolean; n: number }
  | { state: 'repeat'; code: string }
  /** Bin activo: el escáner se cierra */
  | { state: 'done' }
  | { state: 'refused'; message: string; action?: { label: string; run: () => void } };

const loose = (s: string) => s.trim().toLowerCase();

/**
 * Quién tiene ese código: el texto exacto y, si no lo tiene nadie, sin mirar mayúsculas
 * ni espacios. Más de uno = no se elige: lo decide quien escanea.
 */
export function matchCode<T>(list: ReadonlyArray<T>, code: string, codesOf: (x: T) => (string | undefined)[]): T[] {
  const exact = list.find(x => codesOf(x).includes(code));
  if (exact) return [exact];
  const wanted = loose(code);
  return list.filter(x => codesOf(x).some(c => !!c && loose(c) === wanted));
}

/** Un cartel con una dirección web, o un texto larguísimo (la BD admite 100 letras) */
export const isForeignCode = (code: string): boolean => code.length > 100 || code.includes('://');

/** P101001 → P#, BIN-07 → BIN-# */
const shapeOf = (code: string) => loose(code).replace(/\d+/g, '#');

/** ¿Tiene la forma de los ID de la gente y no la de ningún bin? Puede ser alguien nuevo */
export function looksLikePerson(code: string, people: ReadonlyArray<string>, bins: ReadonlyArray<string>): boolean {
  const shape = shapeOf(code);
  return people.some(p => shapeOf(p) === shape) && !bins.some(b => shapeOf(b) === shape);
}
