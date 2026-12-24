/**
 * Política de seguridad de contenido (CSP) de index.html, calculada al servir o construir.
 *
 * Antes era un texto fijo en index.html y fallaba por los dos lados:
 *  - Bloqueaba lo propio: con Supabase en http (el entorno local) no se veían las fotos de
 *    calidad ni del chat, y las notas de voz no sonaban en ningún entorno.
 *  - Dejaba pasar lo ajeno: 'unsafe-inline' ejecuta cualquier script incrustado, y la sesión
 *    vive en localStorage.
 * Ahora sale de la configuración: solo se permite el Supabase de este build y, si están
 * configurados, Sentry y PostHog. Los scripts incrustados propios van por su huella.
 *
 * `frame-ancestors` no funciona en una etiqueta <meta>: el día que la app se publique, quien la
 * sirva tiene que mandar la cabecera `Content-Security-Policy: frame-ancestors 'none'`.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi;
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/;

const originOf = value => {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
};
const wsOf = origin => origin.replace(/^http/, 'ws');

/** Huellas de los scripts incrustados. El navegador pasa CRLF a LF antes de calcularla (Windows). */
export function inlineScriptHashes(html) {
  return [...html.matchAll(INLINE_SCRIPT)].map(
    ([, code]) => `'sha256-${createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')}'`
  );
}

/**
 * @param {{ env: Record<string, string | undefined>, dev?: boolean, hashes?: string[] }} options
 */
export function buildCsp({ env, dev = false, hashes = [] }) {
  const supabase = originOf(env.VITE_SUPABASE_URL);
  const api = supabase ? [supabase, wsOf(supabase)] : ['https://*.supabase.co', 'wss://*.supabase.co'];
  const files = api[0];
  const local = dev || (supabase !== null && LOOPBACK.test(new URL(supabase).hostname));
  // Desarrollo y pruebas: el servidor de Vite y las funciones usan otros puertos de este equipo
  const localPorts = local ? ['localhost', '127.0.0.1'].flatMap(h => [`http://${h}:*`, `ws://${h}:*`]) : [];
  const sentry = originOf(env.VITE_SENTRY_DSN);
  const posthog = env.VITE_POSTHOG_KEY ? ['https://*.posthog.com', originOf(env.VITE_POSTHOG_HOST)] : [];

  const directives = {
    'default-src': ["'self'"],
    // El recargado en caliente de Vite incrusta scripts que cambian: solo en desarrollo
    'script-src': ["'self'", ...(dev ? ["'unsafe-inline'"] : hashes)],
    'style-src': ["'self'", "'unsafe-inline'"],
    'font-src': ["'self'", 'data:'],
    'img-src': ["'self'", 'data:', 'blob:', 'https:', files],
    // Notas de voz: blob al grabarlas, enlace firmado al escucharlas
    'media-src': ["'self'", 'blob:', files],
    'connect-src': ["'self'", ...api, ...localPorts, sentry, ...posthog],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${[...new Set(values.filter(Boolean))].join(' ')}`)
    .join('; ');
}

/** Pone la política lo primero del <head> (después del charset): solo manda sobre lo que va detrás. */
export function withCsp(html, csp) {
  const head = html.replace(/\s*<meta charset=[^>]*>/i, '');
  if (!/<head[^>]*>/i.test(head)) return html;
  return head.replace(
    /<head[^>]*>/i,
    tag => `${tag}\n  <meta charset="UTF-8" />\n  <meta http-equiv="Content-Security-Policy" content="${csp}" />`
  );
}

/** Plugin de Vite. Tiene que ir el ÚLTIMO: calcula la huella de lo que incrustan los demás. */
export function cspPlugin() {
  let config;
  return {
    name: 'csp',
    configResolved(resolved) {
      config = resolved;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        // Storybook usa esta misma configuración con su propia página
        if (!ctx.path.endsWith('/index.html')) return html;
        return withCsp(html, buildCsp({ env: config.env, dev: !ctx.bundle, hashes: inlineScriptHashes(html) }));
      },
    },
    // Si otro plugin incrusta un script después, el navegador lo bloquearía: mejor que falle el build
    writeBundle(options) {
      const file = join(options.dir, 'index.html');
      if (!existsSync(file)) return;
      const html = readFileSync(file, 'utf8');
      const missing = inlineScriptHashes(html).filter(hash => !html.includes(hash));
      if (missing.length) this.error(`CSP: ${missing.length} inline script(s) without hash in index.html`);
    },
  };
}
