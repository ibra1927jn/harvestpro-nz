/**
 * Fotos privadas en los tests: Cache Storage en memoria (las entradas salen en el orden en
 * que se guardaron, como en el navegador) y un almacén que cuenta cada foto que se baja.
 */
import { Blob as NodeBlob } from 'node:buffer';
import { vi } from 'vitest';
import { supabase } from '@/services/supabase';
import { fakeSession, SESSION_KEY, TAB, type FakeUser } from './authBackend';

export function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const urlOf = (r: RequestInfo | URL) => new URL(r instanceof Request ? r.url : r, 'http://localhost').href;
  const open = vi.fn(async (name: string) => {
    const rows = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, rows);
    return {
      put: async (r: RequestInfo | URL, response: Response) => { rows.delete(urlOf(r)); rows.set(urlOf(r), response); },
      match: async (r: RequestInfo | URL) => rows.get(urlOf(r))?.clone(),
      keys: async () => [...rows.keys()].map(url => new Request(url)),
      delete: async (r: RequestInfo | URL) => rows.delete(urlOf(r)),
    };
  });
  return { stores, open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) };
}

/** Quién tiene la sesión abierta en este móvil (null: nadie) */
export function signedIn(id: string | null): void {
  sessionStorage.setItem('harvestpro_tab_id', TAB);
  if (id) localStorage.setItem(SESSION_KEY, JSON.stringify(fakeSession({ id, email: `${id}@test.nz`, role: 'runner' } as FakeUser, 'aal1', 9e9)));
  else localStorage.removeItem(SESSION_KEY);
}

/** Almacén privado. Cada enlace firmado es distinto, como en el de verdad (lleva la hora) */
export function installPhotos(bytes = 1000) {
  vi.stubGlobal('Blob', NodeBlob);
  const cacheStorage = fakeCaches();
  vi.stubGlobal('caches', cacheStorage);
  let links = 0;
  const shown = new Map<string, Blob>();
  vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => {
    const url = `blob:http://localhost/${++links}`;
    shown.set(url, blob as Blob);
    return url;
  });
  const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(url => { shown.delete(url); });
  const photo = () => new NodeBlob([new Uint8Array(bytes)], { type: 'image/jpeg' }) as unknown as Blob;
  const download = vi.fn(async (_path: string): Promise<{ data: Blob | null; error: { message: string } | null }> => ({ data: photo(), error: null }));
  const createSignedUrl = vi.fn(async (path: string) => ({ data: { signedUrl: `https://x/${path}?token=${++links}` }, error: null }));
  const upload = vi.fn(async (path: string) => ({ data: { path }, error: null }));
  vi.spyOn(supabase.storage, 'from').mockReturnValue({ download, createSignedUrl, upload } as never);
  return { cacheStorage, shown, revoked, photo, download, createSignedUrl, upload };
}
