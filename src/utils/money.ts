/**
 * money.ts — Importes escritos a mano (precio por cubeta, tarifa por hora, mínimo).
 *
 * Los campos de dinero son type="text" con inputMode="decimal": con type="number"
 * un navegador en inglés se come la coma antes de que la app vea el texto, y
 * «6,50» se guardaba como 650.
 */

/** Tope del precio por cubeta: por encima es una errata (650 por 6.50). Igual en la BD (20261224090000) */
export const MAX_PIECE_RATE = 100;
/** Tope de una tarifa por hora: 25.50 sin el punto es 2550, y 25.5 es 255. Igual en la BD */
export const MAX_HOURLY_RATE = 200;

/**
 * Lee un importe escrito a mano: punto o coma decimal y como mucho dos decimales.
 * null si no se entiende o tiene dos lecturas («1,234» puede ser 1.234 o 1234):
 * nunca se adivina ni se redondea, y quien llama no guarda.
 */
export function parseMoney(raw: string): number | null {
    const text = raw.trim().replace(/^\$\s*/, '');
    if (!/^(\d+([.,]\d{0,2})?|[.,]\d{1,2})$/.test(text)) return null;
    return Number(text.replace(',', '.'));
}

/**
 * Formatea un número para mostrar en un input monetario.
 * Siempre usa '.' como separador decimal — nunca Intl (que usaría locale).
 */
export function formatMoneyInput(value: number, decimals = 2): string {
    return value.toFixed(decimals);
}
