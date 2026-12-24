/**
 * Alguien tocó un aviso del sistema con la app abierta (public/sw-push.js la enfoca
 * y manda la pantalla). Se cambia con el router, sin recargar: lo que estuviera a
 * medio escribir en la pantalla actual no se pierde. Si es la misma pantalla, o la
 * de inicio ('/', los avisos sin pantalla propia), se queda donde está.
 */
interface AppRouter {
    state: { location: { pathname: string } };
    navigate: (to: string) => unknown;
}

export function listenForNotificationTouch(
    router: AppRouter,
    sw: ServiceWorkerContainer | undefined = typeof navigator === 'undefined' ? undefined : navigator.serviceWorker,
): void {
    sw?.addEventListener('message', event => {
        const data = event.data as { type?: string; url?: string } | null;
        if (data?.type !== 'open' || !data.url) return;
        // Sin respuesta, el service worker recarga la página (versiones viejas de la app)
        event.ports[0]?.postMessage('ok');
        const target = new URL(data.url, location.origin);
        if (target.origin !== location.origin || target.pathname === '/' || target.pathname === router.state.location.pathname) return;
        router.navigate(target.pathname + target.search + target.hash);
    });
}
