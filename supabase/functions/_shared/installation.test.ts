// @vitest-environment node
/**
 * El registro público (provision-orchard) solo crea la PRIMERA empresa. Contaba
 * los huertos sin archivar: al archivar el último, cualquiera sin cuenta podía
 * crear un admin con su propia contraseña y leer toda la empresa.
 */
import { describe, expect, it, vi } from 'vitest';
import { auditProvisioning, isInstallationSetUp } from './installation.ts';

type Row = Record<string, unknown>;

/** Lo justo de supabase-js: count exact + head con filtros, e insert con el CHECK de audit_logs */
function database(tables: Record<string, Row[]>, failing?: string) {
  return {
    inserted: [] as Row[],
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      const error = failing === table ? { code: '57014', message: 'statement timeout', details: null, hint: null } : null;
      const query = {
        select: () => query,
        is: (col: string, value: unknown) => { filters.push(r => (r[col] ?? null) === value); return query; },
        eq: (col: string, value: unknown) => { filters.push(r => r[col] === value); return query; },
        insert: async (row: Row) => {
          if (!['INSERT', 'UPDATE', 'DELETE', 'CUSTOM'].includes(String(row.action))) {
            return { error: { code: '23514', message: 'violates check constraint "audit_logs_action_check"' } };
          }
          this.inserted.push(row);
          return { error };
        },
        then: (ok: (v: unknown) => unknown) => Promise.resolve({
          count: error ? null : (tables[table] ?? []).filter(r => filters.every(f => f(r))).length, error,
        }).then(ok),
      };
      return query;
    },
  };
}

describe('isInstallationSetUp', () => {
  it('is false only on an empty installation', async () => {
    expect(await isInstallationSetUp(database({}))).toBe(false);
    expect(await isInstallationSetUp(database({ orchards: [{ id: 'o1', deleted_at: null }] }))).toBe(true);
  });

  it('stays set up when every orchard is archived', async () => {
    expect(await isInstallationSetUp(database({ orchards: [{ id: 'o1', deleted_at: '2026-12-01T00:00:00Z' }] }))).toBe(true);
  });

  it('stays set up while an admin account exists, active or not', async () => {
    expect(await isInstallationSetUp(database({ users: [{ id: 'u1', role: 'admin', is_active: false }] }))).toBe(true);
    expect(await isInstallationSetUp(database({ users: [{ id: 'u1', role: 'runner' }] }))).toBe(false);
  });

  it.each(['orchards', 'users'])('fails instead of opening the sign-up when %s cannot be read', async table => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(isInstallationSetUp(database({}, table))).rejects.toMatchObject({ status: 503 });
  });
});

describe('auditProvisioning', () => {
  it('leaves a row that audit_logs accepts (the action is CUSTOM, the event has the name)', async () => {
    const db = database({});
    await auditProvisioning(db, { orchardId: 'o1', orchardName: 'Kōwhai', userId: 'u1' });
    expect(db.inserted).toEqual([expect.objectContaining({
      action: 'CUSTOM', table_name: 'orchards', record_id: 'o1', user_id: 'u1',
      new_values: { event: 'orchard_provisioned', orchard_name: 'Kōwhai', source: 'self-signup' },
    })]);
  });

  it('says so in the log when the audit row cannot be written', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await auditProvisioning(database({}, 'audit_logs'), { orchardId: 'o1', orchardName: 'x', userId: 'u1' });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('statement timeout'));
  });
});
