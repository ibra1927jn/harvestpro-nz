import { useCallback, useEffect, useRef, useState } from 'react';

/** Mala señal sin llegar a «sin conexión»: unos pocos intentos y se deja (puede no existir) */
const RETRY_MS = [3_000, 15_000, 60_000, 120_000, 300_000];

export interface SignedUrl {
  url: string | null;
  /** onError de la imagen o el audio: el enlace no sirve (caducado o cortado), pide otro */
  onError: () => void;
}

/**
 * Enlace firmado de un archivo privado. Si no llega se vuelve a pedir, y en cuanto vuelve
 * la señal: antes la foto se quedaba en gris hasta salir y entrar de la pantalla.
 * `sign` tiene que ser estable; `fresh` = no vale el que se tuviera guardado.
 */
export function useSignedUrl(path: string | null, sign: (path: string, fresh: boolean) => Promise<string | null>): SignedUrl {
  const [url, setUrl] = useState<string | null>(null);
  const broken = useRef<() => void>(() => undefined);

  useEffect(() => {
    setUrl(null);
    if (!path) return;
    let current = true;
    let ready = false;
    let tries = 0;
    let fresh = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      clearTimeout(timer);
      const signed = await sign(path, fresh).catch(() => null);
      if (!current || ready) return;
      if (signed) {
        ready = true;
        setUrl(signed);
      } else {
        retryLater();
      }
    };
    // Sin conexión no gasta intentos: espera al evento 'online'
    const retryLater = () => {
      clearTimeout(timer);
      if (navigator.onLine && tries < RETRY_MS.length) timer = setTimeout(load, RETRY_MS[tries++]);
    };
    const onOnline = () => {
      if (ready) return;
      tries = 0;
      void load();
    };
    broken.current = () => {
      if (!current || !ready) return;
      ready = false;
      fresh = true;
      setUrl(null);
      retryLater();
    };

    void load();
    window.addEventListener('online', onOnline);
    return () => {
      current = false;
      clearTimeout(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [path, sign]);

  return { url, onError: useCallback(() => broken.current(), []) };
}
