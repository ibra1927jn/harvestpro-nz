/**
 * Almacén de `persist` que no reescribe lo que no ha cambiado.
 *
 * persist guarda en localStorage en cada set() del store, cambie lo que cambie:
 * con 300 personas, cada cubeta en vivo reescribía dos veces ~93 KB de plantilla.
 */
import type { PersistStorage, StorageValue } from 'zustand/middleware';

const sameFields = (a: object, b: object): boolean => {
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every(k => Object.is(x[k], y[k]));
};

export function writeOnlyChanges<S>(storage: PersistStorage<S> | undefined): PersistStorage<S> | undefined {
  if (!storage) return storage;
  let last: StorageValue<S> | null = null;
  return {
    ...storage,
    setItem: (name, value) => {
      // Si alguien borró la copia (cambiar de huerto, cerrar sesión) se vuelve a guardar, como siempre
      if (last && last.version === value.version && sameFields(last.state as object, value.state as object) && localStorage.getItem(name) !== null) return;
      last = value;
      return storage.setItem(name, value);
    },
  };
}
