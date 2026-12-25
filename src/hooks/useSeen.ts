import { useCallback, useState, type RefCallback } from 'react';

/** Al abrir un chat la lista corre sola hasta el final: pasar por delante no es mirar */
export const LOOK_MS = 300;

/** ¿Ha llegado a verse la caja? Para bajar solo las fotos que alguien mira */
export function useSeen(): { box: RefCallback<Element>; seen: boolean } {
  const [seen, setSeen] = useState(false);
  const box = useCallback((el: Element | null) => {
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watcher = new IntersectionObserver(entries => {
      clearTimeout(timer);
      if (entries[entries.length - 1].isIntersecting) timer = setTimeout(() => setSeen(true), LOOK_MS);
    });
    watcher.observe(el);
    return () => {
      clearTimeout(timer);
      watcher.disconnect();
    };
  }, []);
  return { box, seen };
}
