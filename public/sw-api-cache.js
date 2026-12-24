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

    /** Id de la persona que pregunta, de su token de sesión; '' sin sesión */
    function personOf(request) {
        try {
            const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
            const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            const sub = JSON.parse(atob(payload)).sub;
            return typeof sub === 'string' ? sub : '';
        } catch {
            return '';
        }
    }

    /** ¿Trae correos o teléfonos? (tabla users, sola o dentro de otra) */
    function hasContactData(table, select) {
        if (table === 'users' && CONTACT_COLUMN.test(select)) return true;
        const embedded = select.match(/users(![a-z_]+)*\(([^()]*)\)/g) || [];
        return embedded.some(part => CONTACT_COLUMN.test(part.slice(part.indexOf('(') + 1, -1)));
    }

    /** ¿Se guarda esta respuesta? Lo que no, va a la red sin pasar por aquí */
    function isStorable(url, request) {
        if (!url.hostname.endsWith('.supabase.co')) return false;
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
        if (response.status !== 200) return null;
        const headers = new Headers(response.headers);
        headers.set(STORED_AT, String(Date.now()));
        return new Response(response.body, { status: 200, statusText: response.statusText, headers });
    }

    /** Lo caducado no se sirve ni una vez más y se borra */
    async function freshOnly({ cacheName, request, cachedResponse }) {
        if (!cachedResponse) return null;
        const storedAt = Number(cachedResponse.headers.get(STORED_AT));
        if (storedAt && Date.now() - storedAt <= MAX_AGE_SECONDS * 1000) return cachedResponse;
        await (await caches.open(cacheName)).delete(request);
        return null;
    }

    /** Las versiones anteriores guardaban todo, sin dueño ni caducidad: fuera */
    async function dropUnowned() {
        if (!(await caches.has(CACHE_NAME))) return;
        const cache = await caches.open(CACHE_NAME);
        for (const request of await cache.keys()) {
            if (!new URL(request.url).searchParams.get(PERSON_PARAM)) await cache.delete(request);
        }
    }
    self.addEventListener('activate', event => {
        event.waitUntil(dropUnowned().catch(() => undefined));
    });

    self.hpApiCache = { CACHE_NAME, MAX_AGE_SECONDS, isStorable, keyFor, stamp, freshOnly };
})();
