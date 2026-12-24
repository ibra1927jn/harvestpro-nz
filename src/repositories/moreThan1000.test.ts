/**
 * Listas de más de 1000 filas: el servidor contesta como mucho 1000 por petición
 * (max_rows) y no avisa. Servidor falso que corta igual: sin paginar faltan filas,
 * y sin un orden que no empate las páginas pueden repetir u omitir alguna.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const { tables, requests } = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, requests: [] as string[] }));

vi.mock('@/services/supabase', () => {
  const MAX_ROWS = 1000;
  const from = (table: string) => {
    const orders: { column: string; ascending: boolean }[] = [];
    let range: [number, number] | null = null;
    let rows = [...(tables[table] ?? [])];
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => { rows = rows.filter(r => r[c] === v); return q; },
      is: (c: string, v: unknown) => { rows = rows.filter(r => (r[c] ?? null) === v); return q; },
      not: (c: string) => { rows = rows.filter(r => (r[c] ?? null) !== null); return q; },
      lte: (c: string, v: string) => { rows = rows.filter(r => String(r[c]) <= v); return q; },
      order: (column: string, o?: { ascending?: boolean }) => { orders.push({ column, ascending: o?.ascending ?? true }); return q; },
      range: (a: number, b: number) => { range = [a, b]; return q; },
      then: (ok: (r: unknown) => unknown) => {
        requests.push(table);
        // Los empates salen en un orden distinto en cada petición, como puede pasar en Postgres
        const nth = requests.length;
        const sorted = rows
          .map((r, i) => ({ r, tie: (i * 7919 * nth) % 10007 }))
          .sort((x, y) => {
            for (const { column, ascending } of orders) {
              const [a, b] = [String(x.r[column]), String(y.r[column])];
              if (a !== b) return (a < b ? -1 : 1) * (ascending ? 1 : -1);
            }
            return x.tie - y.tie;
          })
          .map(x => x.r);
        const [a, b] = range ?? [0, Infinity];
        return Promise.resolve({ data: sorted.slice(a, Math.min(b + 1, a + MAX_ROWS)), error: null }).then(ok);
      },
    };
    return q;
  };
  return { supabase: { from } };
});

import { hrDocumentsRepository } from './hr-documents.repository';
import { userRepository2 } from './user.repository';
import { binRepository } from './bin.repository';
import { logisticsRepository } from './logistics.repository';

const id = (prefix: string, i: number) => `${prefix}${String(i).padStart(5, '0')}`;
const many = (n: number, make: (i: number) => Row) => Array.from({ length: n }, (_, i) => make(i));
const ids = (rows: unknown[]) => (rows as { id: string }[]).map(r => r.id);

beforeEach(() => { requests.length = 0; for (const t of Object.keys(tables)) delete tables[t]; });

describe('lists with more than 1000 rows', () => {
  it('HR documents: all of them, each one once, newest first', async () => {
    // 4 por persona, subidos en tandas con la misma hora
    tables.hr_documents = many(2300, i => ({ id: id('d', i), deleted_at: null, uploaded_at: `2026-0${1 + (i % 4)}-01T00:00:00Z` }));
    const docs = await hrDocumentsRepository.listAll();
    expect(new Set(ids(docs)).size).toBe(2300);
    expect(docs).toHaveLength(2300);
    expect(docs.map(d => d.uploaded_at)).toEqual([...docs.map(d => d.uploaded_at)].sort().reverse());
  });

  it('documents of each person: all of them, without the empty files stored before they were refused', async () => {
    tables.hr_documents = many(1100, i => ({ id: id('d', i), deleted_at: null, expires_at: '2025-01-01', file_size_bytes: i === 7 ? 0 : i === 8 ? null : 5 }));
    const docs = await hrDocumentsRepository.listPersonDocuments();
    expect(docs).toHaveLength(1099);
    expect(ids(docs)).not.toContain(id('d', 7));
  });

  it('staff: nobody disappears behind the people of past seasons', async () => {
    tables.pickers = many(1172, i => ({ id: id('p', i), name: `TEST ${i}`, role: 'picker', status: i < 870 ? 'archived' : 'active', picker_id: id('LOC-', i), deleted_at: null }));
    tables.users = many(1050, i => ({ id: id('u', i), full_name: `TEST office ${i}`, email: `t${i}@example.com`, role: 'manager', is_active: true }));
    const staff = await userRepository2.getStaff();
    expect(new Set(ids(staff)).size).toBe(1172 + 1050);
    expect(staff.filter(s => s.source === 'staff' && s.active)).toHaveLength(302);
  });

  it('bins on the runner phone and the logistics counters', async () => {
    tables.bins = many(1300, i => ({ id: id('b', i), bin_code: id('BIN-', i), status: i % 2 ? 'full' : 'empty', orchard_id: 'o1', deleted_at: null }));
    expect(new Set(ids(await binRepository.getByOrchard('o1'))).size).toBe(1300);
    const statuses = await logisticsRepository.getBinStatuses('o1');
    expect(statuses).toHaveLength(1300);
    expect(statuses.filter(b => b.status === 'full')).toHaveLength(650);
  });

  it('a short list is still one request', async () => {
    tables.bins = many(40, i => ({ id: id('b', i), status: 'full', orchard_id: 'o1', deleted_at: null }));
    await binRepository.getByOrchard('o1');
    expect(requests).toEqual(['bins']);
  });
});
