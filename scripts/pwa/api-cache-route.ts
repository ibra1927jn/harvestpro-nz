/**
 * Ruta de Workbox para la API (vite.config.ts, runtimeCaching). Las reglas están en
 * public/sw-api-cache.js, que el service worker carga con importScripts.
 *
 * Workbox copia el TEXTO de estas funciones dentro de sw.js: solo pueden usar sus
 * argumentos y `self` (nada importado ni declarado aquí).
 */
interface CacheRules {
  isStorable(url: URL, request: Request): boolean;
  keyFor(args: { request: Request }): Promise<Request>;
  stamp(args: { response: Response }): Promise<Response | null>;
  freshOnly(args: { cacheName: string; request: Request; cachedResponse?: Response | null }): Promise<Response | null>;
}
declare const self: { hpApiCache: CacheRules };

export const apiCacheRoute = {
  // Lo que no se guarda no entra en la ruta: va directo a la red (sin copia ni espera)
  urlPattern: ({ url, request }: { url: URL; request: Request }) => self.hpApiCache.isStorable(url, request),
  handler: 'NetworkFirst' as const,
  options: {
    cacheName: 'supabase-api-cache',
    networkTimeoutSeconds: 5,
    // Antes que expiration: así lo caducado no renueva su fecha al leerlo
    plugins: [
      {
        cacheKeyWillBeUsed: (args: { request: Request }) => self.hpApiCache.keyFor(args),
        cacheWillUpdate: (args: { response: Response }) => self.hpApiCache.stamp(args),
        cachedResponseWillBeUsed: (args: { cacheName: string; request: Request; cachedResponse?: Response | null }) =>
          self.hpApiCache.freshOnly(args),
      },
    ],
    // Sin maxEntries: las consultas con hora (cada minuto) echarían la plantilla de la mañana
    expiration: { maxAgeSeconds: 60 * 60 * 24 * 7, purgeOnQuotaError: true },
  },
};
