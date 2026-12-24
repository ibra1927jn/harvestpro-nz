import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Guantes y pantalla mojada: los dos toques de uno llegan hasta segundo y pico después */
const REST_MS = 2000;

/**
 * Las tarjetas que acaban de cambiar descansan 2 s DESDE que se ve el cambio (no desde el
 * toque: la respuesta tarda lo que tarda). Al fichar la entrada, el botón de salida
 * aparece justo donde estaba el dedo.
 * @param states tarjeta → lo que hace que cambien sus botones
 */
export function useRestAfterChange(states: ReadonlyMap<string, string>): (id: string) => boolean {
  const seen = useRef(states);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const [resting, setResting] = useState<ReadonlySet<string>>(new Set());

  // Antes de pintar: no hay un momento en que el botón nuevo ya responda
  useLayoutEffect(() => {
    const changed = [...states].filter(([id, s]) => seen.current.has(id) && seen.current.get(id) !== s).map(([id]) => id);
    seen.current = states;
    if (!changed.length) return;
    setResting(prev => new Set([...prev, ...changed]));
    for (const id of changed) {
      clearTimeout(timers.current.get(id));
      timers.current.set(id, setTimeout(() => {
        timers.current.delete(id);
        setResting(prev => new Set([...prev].filter(x => x !== id)));
      }, REST_MS));
    }
  }, [states]);

  useEffect(() => {
    const running = timers.current;
    return () => running.forEach(clearTimeout);
  }, []);

  return useCallback((id: string) => resting.has(id), [resting]);
}
