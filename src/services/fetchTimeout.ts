/**
 * Plazo para lo que se pide directamente a Supabase (datos, sesión y archivos).
 *
 * Con mala cobertura una petición puede quedarse colgada minutos: ni falla ni
 * responde. La cola sin conexión envía de una en una, así que una sola colgada
 * la paraba entera. Al cortar, el error es «de red» y se reintenta después.
 *
 * Solo cuenta hasta que el servidor empieza a responder: una respuesta grande
 * con señal lenta no se corta. Subir una foto puede tardar de verdad: se le da
 * más tiempo según su tamaño. Fuera quedan las Edge Functions, que tienen su
 * plazo en gateway.service.
 */
export const DATA_TIMEOUT_MS = 30_000;

/** Por debajo de 2 KB por segundo la subida se da por colgada */
const SLOWEST_UPLOAD_BYTES_PER_MS = 2;

const TIMED_PATH = /\/(rest|auth|storage)\/v1\//;

/** Bytes de archivo que lleva la petición (los datos van como texto y no cuentan) */
function fileBytes(body: BodyInit | null | undefined): number {
  if (body instanceof Blob) return body.size;
  if (!(body instanceof FormData)) return 0;
  return Array.from(body.values()).reduce((n, v) => n + (typeof v === 'string' ? 0 : v.size), 0);
}

export function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

export function fetchWithTimeout(base: typeof fetch, timeoutMs: number = DATA_TIMEOUT_MS): typeof fetch {
  return async (input, init) => {
    if (!TIMED_PATH.test(urlOf(input))) return base(input, init);

    const controller = new AbortController();
    // Quien llama también puede cancelar con su propia señal
    const outer = init?.signal;
    if (outer?.aborted) controller.abort(outer.reason);
    else outer?.addEventListener('abort', () => controller.abort(outer.reason), { once: true });

    const timer = setTimeout(
      () => controller.abort(new DOMException('Network timeout: the server did not answer', 'TimeoutError')),
      timeoutMs + fileBytes(init?.body) / SLOWEST_UPLOAD_BYTES_PER_MS
    );
    try {
      return await base(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };
}
