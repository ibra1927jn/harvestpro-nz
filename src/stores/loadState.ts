/**
 * ¿Se pudo leer? Por partes de lo que carga storeSync. Sin esto una lista vacía
 * porque el servidor no contestó se enseñaba igual que una vacía de verdad.
 *  - (sin poner) aún no se ha leído en esta sesión
 *  - ok       lo que hay es lo del servidor
 *  - stale    la última lectura falló, o la contestó la copia del service worker: queda lo último que se leyó
 *  - failed   no se ha podido leer nunca en esta sesión (si hay algo, es de otra)
 */
import { savedCopyAt } from '@/services/savedCopy';

/** presence: quién está fichado, para quien no lee los fichajes (runner, QC, logística) */
export type LoadPart = 'team' | 'rows' | 'bins' | 'blocks' | 'presence';
export type LoadState = Partial<Record<LoadPart, 'ok' | 'stale' | 'failed'>>;

export const ALL_READ: LoadState = { team: 'ok', rows: 'ok', bins: 'ok', blocks: 'ok', presence: 'ok' };

const TABLES: Record<LoadPart, string[]> = {
  team: ['pickers', 'bucket_records'], rows: ['row_assignments'], bins: ['bins'], blocks: ['orchard_blocks', 'block_rows'], presence: [],
};

type WithLoadState = { loadState: LoadState };
type Setter = (fn: (state: WithLoadState) => WithLoadState) => void;

export function markLoad(set: Setter, ok: boolean, ...parts: LoadPart[]): void {
  set(state => {
    const next = { ...state.loadState };
    for (const p of parts) next[p] = ok ? (savedCopyAt(...TABLES[p]) ? 'stale' : 'ok') : next[p] && next[p] !== 'failed' ? 'stale' : 'failed';
    // Sin cambios no se avisa a nadie (se marca en cada sincronización)
    return parts.every(p => next[p] === state.loadState[p]) ? state : { loadState: next };
  });
}
