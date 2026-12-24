/**
 * Navegador que niega el almacén: la app se quedaba en el logotipo, sin decir nada.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { replaceRefusedStorage } from './storageFallback';

const real = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
const define = (d: PropertyDescriptor) => Object.defineProperty(window, 'localStorage', { configurable: true, ...d });
const refused = () => { throw new DOMException('Access is denied for this document.', 'SecurityError'); };
afterEach(() => { Object.defineProperty(window, 'localStorage', real); localStorage.clear(); vi.restoreAllMocks(); });

describe('replaceRefusedStorage', () => {
  it.each([
    ['any access is refused', { get: refused }],
    ['it cannot be written (old private browsing)', { value: { length: 0, getItem: () => null, setItem: refused, removeItem: () => undefined } }],
  ])('%s: the app works from memory', (_name, descriptor) => {
    define(descriptor);
    replaceRefusedStorage();
    localStorage.setItem('sb-1', 'a');
    localStorage.setItem('b', '2');
    expect([localStorage.getItem('sb-1'), localStorage.getItem('nothing'), localStorage.length, localStorage.key(1)]).toEqual(['a', null, 2, 'b']);
    // Así busca la app las sesiones guardadas
    expect(Object.keys(localStorage)).toEqual(['sb-1', 'b']);
    localStorage.removeItem('b');
    expect(Object.keys(localStorage)).toEqual(['sb-1']);
    localStorage.clear();
    expect(localStorage.length).toBe(0);
  });

  it('a storage that works, or is only full, is left alone', () => {
    const full = { length: 1, getItem: () => 'session', setItem: refused, removeItem: refused };
    define({ value: full });
    replaceRefusedStorage();
    expect(window.localStorage).toBe(full);
    Object.defineProperty(window, 'localStorage', real);
    const before = window.localStorage;
    replaceRefusedStorage();
    expect(window.localStorage).toBe(before);
    expect(localStorage.length).toBe(0);
  });
});
