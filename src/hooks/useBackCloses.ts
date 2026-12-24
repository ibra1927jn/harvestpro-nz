/**
 * El botón Atrás (del navegador o de Android) cierra lo que está abierto encima, en vez
 * de sacar a la persona de la pantalla. Mientras está abierto hay una entrada más en el
 * historial; al cerrarse de otra forma se retira.
 */
import { useEffect, useRef } from 'react';

export function useBackCloses(onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  useEffect(() => {
    const layer = Math.random(); // único también tras recargar con esto abierto
    const isTop = () => (window.history.state as { hpLayer?: number } | null)?.hpLayer === layer;
    // Con el estado que había: el router reconoce su entrada
    window.history.pushState({ ...(window.history.state as object | null), hpLayer: layer }, '');
    const onPop = () => { if (!isTop()) onBackRef.current(); };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (isTop()) window.history.back();
    };
  }, []);
}
