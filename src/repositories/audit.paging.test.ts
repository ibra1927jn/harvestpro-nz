/**
 * Registro de cambios: se puede llegar a cualquier fecha. En temporada hay más de
 * 1000 cambios al día y muchos comparten la hora exacta (una misma transacción).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { id: string; created_at: string; action: string; table_name: string };
const { db, requests } = vi.hoisted(() => ({ db: { rows: [] as unknown[] }, requests: [] as { select: string; or?: string }[] }));

vi.mock('@/services/supabase', () => {
  // La hora se compara como la compara Postgres (con microsegundos), no con Date
  const micros = (iso: string) => { const [, s, f = ''] = /^(.*?:\d\d:\d\d)(?:\.(\d+))?/.exec(iso)!; const zone = /[+-]\d\d:\d\d$|Z$/.exec(iso)![0]; return Date.parse(s + zone) * 1000 + Number(f.padEnd(6, '0')); };
  const from = () => {
    let rows = [...db.rows] as Row[];
    let limit = 1000;
    const request: { select: string; or?: string } = { select: '' };
    const q = {
      select: (c: string) => { request.select = c; return q; },
      eq: (c: keyof Row, v: string) => { rows = rows.filter(r => r[c] === v); return q; },
      gte: (_c: string, v: string) => { rows = rows.filter(r => micros(r.created_at) >= micros(v)); return q; },
      lt: (_c: string, v: string) => { rows = rows.filter(r => micros(r.created_at) < micros(v)); return q; },
      lte: (_c: string, v: string) => { rows = rows.filter(r => micros(r.created_at) <= micros(v)); return q; },
      or: (f: string) => {
        request.or = f;
        const m = /^created_at\.lt\."([^"]+)",and\(created_at\.eq\."([^"]+)",id\.lt\.([^)]+)\)$/.exec(f)!;
        rows = rows.filter(r => micros(r.created_at) < micros(m[1]) || (micros(r.created_at) === micros(m[2]) && r.id < m[3]));
        return q;
      },
      order: () => q,
      limit: (n: number) => { limit = Math.min(n, 1000); return q; },
      then: (ok: (r: unknown) => unknown) => {
        requests.push(request);
        const sorted = rows.sort((a, b) => micros(b.created_at) - micros(a.created_at) || (a.id < b.id ? 1 : -1));
        return Promise.resolve({ data: sorted.slice(0, limit), error: null }).then(ok);
      },
    };
    return q;
  };
  return { supabase: { from } };
});

import { AUDIT_EXPORT_MAX, auditRepository, type AuditRow } from './audit.repository';

/** n cambios hacia atrás desde el 18 de diciembre a las 17:00 (NZ), de siete en siete con la misma hora */
const changes = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: `id-${String((i * 7919) % 100003).padStart(6, '0')}`,
  created_at: new Date(Date.parse('2026-12-18T04:00:00Z') - Math.floor(i / 7) * 60_000).toISOString().replace('.000Z', '.123456+00:00'),
  action: 'UPDATE', table_name: i % 3 ? 'daily_attendance' : 'pickers',
}));
const all = { fromDay: undefined, toDay: undefined };

beforeEach(() => { requests.length = 0; db.rows = changes(2500); });

describe('audit log pages', () => {
  it('goes on after the last row without skipping or repeating the ones with the same time', async () => {
    const seen: AuditRow[] = [];
    let cursor: Pick<AuditRow, 'id' | 'created_at'> | undefined;
    for (let page = 0; page < 5; page++) {
      const rows = await auditRepository.queryPage(all, { limit: 100, after: cursor });
      expect(rows).toHaveLength(100);
      seen.push(...rows);
      cursor = rows.at(-1);
    }
    expect(new Set(seen.map(r => r.id)).size).toBe(500);
    // la hora vuelve tal cual llegó: pasarla por Date perdería los microsegundos
    expect(requests[1].or).toContain('.123456+00:00');
  });

  it('the days are New Zealand days, both included whole', async () => {
    db.rows = [
      ['before', '2026-12-16T10:59:59.900000+00:00'], // 23:59:59 del día 16 en NZ
      ['morning', '2026-12-16T18:30:00.000000+00:00'], // 07:30 del 17
      ['night', '2026-12-17T10:59:59.900000+00:00'], // 23:59:59 del 17
      ['after', '2026-12-17T11:00:00.000000+00:00'], // 00:00 del 18
    ].map(([id, created_at]) => ({ id, created_at, action: 'UPDATE', table_name: 'pickers' }));
    const rows = await auditRepository.queryPage({ fromDay: '2026-12-17', toDay: '2026-12-17' }, { limit: 100 });
    expect(rows.map(r => r.id)).toEqual(['night', 'morning']);
  });

  it('the export has every change of the filters, and asks only for the columns of the file', async () => {
    const progress: number[] = [];
    const { rows, truncated } = await auditRepository.queryAll({ ...all, tableName: 'daily_attendance' }, n => progress.push(n));
    expect(rows).toHaveLength(changes(2500).filter(c => c.table_name === 'daily_attendance').length);
    expect(new Set(rows.map(r => r.id)).size).toBe(rows.length);
    expect(truncated).toBe(false);
    expect(progress).toEqual([1000, rows.length]);
    expect(requests.every(r => !/\*|values/.test(r.select))).toBe(true);
  });

  it('a huge export stops at the maximum and says so', async () => {
    expect(AUDIT_EXPORT_MAX).toBeGreaterThanOrEqual(10_000); // una semana de temporada
    expect(await auditRepository.queryAll(all, undefined, 2499)).toMatchObject({ truncated: true, rows: { length: 2499 } });
    expect(await auditRepository.queryAll(all, undefined, 2500)).toMatchObject({ truncated: false, rows: { length: 2500 } });
  });
});
