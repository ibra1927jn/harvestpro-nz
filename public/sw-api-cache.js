/**
 * Respuestas de la API que el service worker guarda para abrir las pantallas de
 * campo sin señal (Cache Storage, sin cifrar).
 *
 * Lo carga el service worker de Workbox con importScripts (vite.config.ts); la
 * ruta que usa estas reglas está en scripts/pwa/api-cache-route.ts.
 *
 * - Solo se guardan las tablas de OFFLINE_TABLES. RRHH (documentos, contratos,
 *   ausencias), nómina, auditoría, invitaciones, archivos (storage), sesión (auth)
 *   y las personas con correo o teléfono van siempre a la red y no dejan copia.
 *   Una tabla nueva no se guarda hasta que se apunte aquí.
 * - Cada respuesta es de quien la pidió (el `sub` de su sesión va en la clave):
 *   en un móvil compartido, otra persona nunca la recibe.
 * - Caducan a los 7 días, como el perfil guardado para entrar sin señal
 *   (auth-context.repository.ts).
 */
(function () {
    const CACHE_NAME = 'supabase-api-cache';
    const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
    const PERSON_PARAM = '__hp_person';
    const STORED_AT = 'x-hp-stored-at';

    /** Lo que las pantallas de campo leen al abrirse */
    const OFFLINE_TABLES = new Set([
        'orchards', 'harvest_settings', 'harvest_seasons', 'orchard_blocks', 'block_rows',
        'row_assignments', 'piece_rates', 'variety_rates', 'day_setups', 'day_closures',
        'pickers', 'daily_attendance', 'bucket_records', 'rejected_scans', 'qc_inspections',
        'bins', 'fleet_vehicles', 'transport_requests',
        'conversations', 'chat_messages', 'chat_message_reactions', 'broadcasts',
        'users',
    ]);
    /** Columnas de contacto: con ellas (o con todas, «*») la respuesta no se guarda */
    const CONTACT_COLUMN = /(^|[,:])(\*|email|phone)(?=$|,)/;

    /** Datos del token de sesión con el que se pregunta; vacío sin sesión */
    function claimsOf(request) {
        try {
            const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
            return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) || {};
        } catch {
            return {};
        }
    }

    /** Id de la persona que pregunta; '' sin sesión */
    function personOf(request) {
        const { sub } = claimsOf(request);
        return typeof sub === 'string' ? sub : '';
    }

    /** ¿Trae correos o teléfonos? (tabla users, sola o dentro de otra) */
    function hasContactData(table, select) {
        if (table === 'users' && CONTACT_COLUMN.test(select)) return true;
        const embedded = select.match(/users(![a-z_]+)*\(([^()]*)\)/g) || [];
        return embedded.some(part => CONTACT_COLUMN.test(part.slice(part.indexOf('(') + 1, -1)));
    }

    /** ¿Se guarda esta respuesta? Lo que no, va a la red sin pasar por aquí */
    function isStorable(url, request) {
        // Por la clave que manda el cliente de Supabase, no por la dirección: puede ser un
        // Supabase propio. A qué direcciones se puede preguntar lo decide la CSP (scripts/csp.mjs)
        if (!request.headers.has('apikey')) return false;
        const table = (/^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname) || [])[1];
        if (!table || !OFFLINE_TABLES.has(table)) return false;
        const select = (url.searchParams.get('select') || '*').replace(/\s/g, '');
        return !hasContactData(table, select) && personOf(request) !== '';
    }

    /** Clave en la caché: la dirección más la persona */
    async function keyFor({ request }) {
        const url = new URL(request.url);
        url.searchParams.set(PERSON_PARAM, personOf(request));
        return new Request(url.href);
    }

    /** Copia que se guarda, con la hora (la cabecera Date no se puede leer entre orígenes) */
    async function stamp({ response }) {
        return stampedAt(response, Date.now());
    }

    function stampedAt(response, time) {
        if (response.status !== 200) return null;
        const headers = new Headers(response.headers);
        headers.set(STORED_AT, String(time));
        return new Response(response.body, { status: 200, statusText: response.statusText, headers });
    }

    /** ¿Se puede servir todavía? Sin fecha, no */
    function isFresh(time) {
        return time > 0 && Date.now() - time <= MAX_AGE_SECONDS * 1000;
    }

    /** Lo caducado no se sirve ni una vez más y se borra */
    async function freshOnly({ cacheName, request, cachedResponse }) {
        if (!cachedResponse) return null;
        if (isFresh(Number(cachedResponse.headers.get(STORED_AT)))) return cachedResponse;
        await (await caches.open(cacheName)).delete(request);
        return null;
    }

    /**
     * Las versiones anteriores guardaban todo, sin caducidad y sin decir de quién era,
     * pero con la petición entera: el token dice quién preguntó y cuándo (dura 1 h). Lo
     * de campo pasa a esa persona con su fecha; si se borrara, quien se actualiza y sale
     * al huerto sin señal se quedaba ese día sin pase de lista. Lo demás, fuera.
     */
    async function takeOverOldCopies() {
        if (!(await caches.has(CACHE_NAME))) return;
        const cache = await caches.open(CACHE_NAME);
        for (const request of await cache.keys()) {
            const url = new URL(request.url);
            const response = await cache.match(request);
            if (url.searchParams.get(PERSON_PARAM)) {
                if (!isFresh(Number(response?.headers.get(STORED_AT)))) await cache.delete(request);
                continue;
            }
            const askedAt = Number(claimsOf(request).iat) * 1000;
            try {
                if (response && isFresh(askedAt) && isStorable(url, request)) {
                    const key = await keyFor({ request });
                    const owned = stampedAt(response, askedAt);
                    if (owned && !(await cache.match(key))) await cache.put(key, owned);
                }
            } catch { /* sin sitio en el móvil: se pierde esta copia, pero se borra igual */ }
            await cache.delete(request);
        }
    }
    self.addEventListener('activate', event => {
        event.waitUntil(takeOverOldCopies().catch(() => undefined));
    });

    self.hpApiCache = { CACHE_NAME, MAX_AGE_SECONDS, isStorable, keyFor, stamp, freshOnly };
})();
