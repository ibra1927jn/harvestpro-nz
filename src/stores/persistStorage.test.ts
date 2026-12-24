/** Lo que se guarda en el navegador (la plantilla entera) solo se reescribe si cambió */
import { describe, expect, it, vi } from 'vitest';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { writeOnlyChanges } from './persistStorage';

function makeStore() {
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  const useStore = create<{ crew: string[]; clockSkew: number; buckets: number }>()(
    persist(() => ({ crew: ['a'], clockSkew: 0, buckets: 0 }), {
      name: 'k',
      storage: writeOnlyChanges(createJSONStorage(() => localStorage)),
      partialize: s => ({ crew: s.crew, clockSkew: s.clockSkew }) as never,
    })
  );
  setItem.mockClear();
  return { useStore, setItem };
}

describe('writeOnlyChanges', () => {
  it('does not rewrite when only unsaved data changed, and saves every change that matters', () => {
    const { useStore, setItem } = makeStore();
    useStore.setState({ clockSkew: 5 });
    expect(setItem).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 50; i++) useStore.setState({ buckets: i });
    expect(setItem).toHaveBeenCalledTimes(1);
    useStore.setState({ crew: ['a', 'b'] });
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(JSON.parse(localStorage.getItem('k')!).state).toEqual({ crew: ['a', 'b'], clockSkew: 5 });
  });

  it('writes again if the copy was deleted meanwhile', () => {
    const { useStore, setItem } = makeStore();
    useStore.setState({ clockSkew: 5 });
    localStorage.removeItem('k');
    useStore.setState({ buckets: 1 });
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem('k')).not.toBeNull();
  });
});
