/**
 * Lee TODAS las filas de una consulta siguiendo por la última leída, no por
 * posición (fetch-all-rows.ts). Para tablas donde se escribe mientras se lee: si
 * entre dos páginas entra una fila anterior, por posición se repite otra ya leída
 * (una cubeta pagada dos veces). También es más rápido: cada página empieza donde
 * acabó la anterior (con una temporada, la página 50 de cubetas: 47 ms → 1 ms).
 *
 * `page(last)` construye la consulta con su orden y, si hay `last`, solo lo que
 * va después de esa fila; termina en `.limit(1000)`.
 */
const PAGE_SIZE = 1000

export async function fetchAllAfter<T>(
    page: (last: T | undefined) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
    const rows: T[] = []
    for (;;) {
        const { data, error } = await page(rows.at(-1))
        if (error) throw error
        rows.push(...(data ?? []))
        if (!data || data.length < PAGE_SIZE) return rows
    }
}

/** Filas de `query` (orden: scanned_at, id) que van después de `last` */
export function afterScan<Q extends { gte(col: string, v: string): Q; or(filter: string): Q }>(query: Q, last: { scanned_at: string; id: string } | undefined): Q {
    if (!last) return query
    // scanned_at tal cual llegó: pasarla por Date pierde los microsegundos. El gte
    // sobra para el resultado, pero hace que el índice empiece ahí
    const at = last.scanned_at
    return query.gte('scanned_at', at).or(`scanned_at.gt."${at}",and(scanned_at.eq."${at}",id.gt.${last.id})`)
}
