/**
 * Escapado único para lo que sale de la app como HTML o CSV.
 * Los nombres (pickers, equipos, bloques) los escribe la gente: un team leader
 * da de alta pickers, y su texto acaba en informes que abre el manager o RRHH.
 */

/** Texto para meter dentro de HTML (contenido o atributo entre comillas) */
export function escapeHtml(value: unknown): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Marca UTF-8 al principio de los CSV que la gente abre con doble clic: sin ella
 * Excel para Windows estropea Māhina o Núñez. Va al crear el fichero, no en el
 * texto; Xero y PaySauce (se suben tal cual) no la llevan.
 */
export const CSV_BOM = '\ufeff';

/**
 * Celda de CSV: comillas si hace falta y, si el texto empieza como una fórmula,
 * un apóstrofo delante para que Excel o Sheets no la ejecuten. Los números se
 * dejan tal cual (un importe negativo no es una fórmula).
 */
export function escapeCsvCell(value: unknown): string {
    if (typeof value === 'number') return String(value);
    let s = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    if (/[,"\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}
