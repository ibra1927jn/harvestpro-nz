/**
 * Un navegador que niega el almacén (cookies bloqueadas, privado antiguo) lanza con solo
 * tocar localStorage: la app se quedaba en el logotipo. Se cambia por uno en memoria y se
 * puede entrar y trabajar hasta cerrar la pestaña.
 * Es el primer import de index.tsx: los demás módulos ya leen el almacén al cargarse.
 */
const memoryMethods = {
  getItem(this: Record<string, string>, key: string) { return Object.prototype.hasOwnProperty.call(this, key) ? this[key] : null; },
  setItem(this: Record<string, string>, key: string, value: string) { this[key] = String(value); },
  removeItem(this: Record<string, string>, key: string) { delete this[key]; },
  clear(this: Record<string, string>) { for (const key of Object.keys(this)) delete this[key]; },
  key(this: Record<string, string>, index: number) { return Object.keys(this)[index] ?? null; },
  get length() { return Object.keys(this).length; },
};

function isRefused(kind: 'localStorage' | 'sessionStorage'): boolean {
  try {
    // Con algo dentro está lleno, no negado: lo guardado (la sesión) sigue valiendo
    if (window[kind].length > 0) return false;
    window[kind].setItem('harvest_probe', '1');
    window[kind].removeItem('harvest_probe');
    return false;
  } catch {
    return true;
  }
}

export function replaceRefusedStorage(): void {
  for (const kind of ['localStorage', 'sessionStorage'] as const) {
    if (!isRefused(kind)) continue;
    // Los datos son propiedades propias, como en el de verdad (Object.keys los lista)
    Object.defineProperty(window, kind, { configurable: true, value: Object.create(memoryMethods) as Storage });
  }
}

replaceRefusedStorage();
