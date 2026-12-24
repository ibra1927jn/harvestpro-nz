/**
 * ¿Nómina está cerrando esa semana AHORA mismo? (PAY_WEEK_CLOSING, de la base de
 * datos o de una función). Dura unos segundos: se pide probar otra vez, en vez de
 * enseñar un fallo cualquiera o el texto de la base de datos.
 */
export const isPayWeekClosing = (error: unknown): boolean =>
    (error instanceof Error ? error.message : String(error ?? '')).includes('PAY_WEEK_CLOSING');
