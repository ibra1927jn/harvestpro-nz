/**
 * Plazo para las lecturas y escrituras directas a Supabase (datos y sesión).
 *
 * Con mala cobertura una petición puede quedarse colgada minutos: ni falla ni
 * responde. La cola sin conexión envía de una en una, así que una sola colgada
 * la paraba entera. Al cortar, el error es «de red» y se reintenta después.
 *
 * Solo cuenta hasta que el servidor empieza a responder: una respuesta grande
 * con señal lenta no se corta. Fuera quedan los archivos (una foto puede tardar
 * de verdad) y las Edge Functions, que tienen su plazo en gateway.service.
 */
export const DATA_TIMEOUT_MS = 30_000;

const DATA_PATH = /\/(rest|auth)\/v1\//;

export function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

export function fetchWithTimeout(base: typeof fetch, timeoutMs: number = DATA_TIMEOUT_MS): typeof fetch {
  return async (input, init) => {
    if (!DATA_PATH.test(urlOf(input))) return base(input, init);

    const controller = new AbortController();
    // Quien llama también puede cancelar con su propia señal
    const outer = init?.signal;
    if (outer?.aborted) controller.abort(outer.reason);
    else outer?.addEventListener('abort', () => controller.abort(outer.reason), { once: true });

    const timer = setTimeout(
      () => controller.abort(new DOMException('Network timeout: the server did not answer', 'TimeoutError')),
      timeoutMs
    );
    try {
      return await base(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };
}
