// @vitest-environment node
/**
 * Los datos de ejemplo y los guiones de la base no pueden tocar la de una empresa de
 * verdad. Que cada seed se niegue de verdad lo comprueba scripts/test-local-db.py.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const SEEDS = path.join(ROOT, 'supabase/seeds');
/** Hecha para una base real: solo crea una invitación */
const FOR_REAL = 'seed_production_admin.sql';

describe('example data', () => {
    it.each(readdirSync(SEEDS).filter(f => f.endsWith('.sql') && f !== FOR_REAL))('%s refuses a database with real people before writing', file => {
        const sql = readFileSync(path.join(SEEDS, file), 'utf8');
        const guard = sql.indexOf("current_setting('harvestpro.allow_demo_seed', true)");
        // Todo o nada: sin transacción, psql sigue escribiendo después de la negativa
        expect(guard).toBeGreaterThan(sql.search(/^BEGIN;$/m));
        expect(sql.search(/^BEGIN;$/m)).toBeGreaterThan(-1);
        expect(sql.trimEnd()).toMatch(/\nCOMMIT;$/);
        expect(guard).toBeLessThan(sql.search(/^\s*(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|TRUNCATE)\b/im));
    });

    it('the old scripts that wiped the database or reopened permissions are gone', () => {
        expect(existsSync(path.join(ROOT, 'supabase/archive'))).toBe(false);
        expect(readdirSync(path.join(ROOT, 'scripts')).filter(f => f.endsWith('.sql')))
            .toEqual(['dev-disable-mfa.sql', 'dev-enable-mfa.sql']);
    });
});

describe('scripts/loadsim/reset.sh', () => {
    let dir: string;
    /** psql de mentira: contesta `accounts` cuentas que no son de prueba (o que no hay base) */
    const run = (accounts: string | null, env: Record<string, string> = {}) => {
        const bin = path.join(dir, 'bin');
        mkdirSync(bin, { recursive: true });
        const log = path.join(dir, 'calls');
        writeFileSync(path.join(bin, 'psql'), `#!/usr/bin/env bash\necho "psql $*" >> "${log}"\n${accounts === null ? 'exit 2' : `case "$*" in *count*) echo ${accounts};; esac; exit 0`}\n`);
        // Se para justo después del borrado: el resto necesita una base
        writeFileSync(path.join(bin, 'npx'), `#!/usr/bin/env bash\necho "npx $*" >> "${log}"\nexit 1\n`);
        for (const f of ['psql', 'npx']) chmodSync(path.join(bin, f), 0o755);
        const r = spawnSync('bash', [path.join(ROOT, 'scripts/loadsim/reset.sh')], {
            encoding: 'utf8', env: { ...process.env, ...env, PATH: `${bin}:${process.env.PATH}` },
        });
        return { out: r.stdout + r.stderr, wiped: readFileSync(log, 'utf8').includes('npx supabase db reset') };
    };

    beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'demo-seeds-')); });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('does not wipe a database with accounts that are not demo ones, and says how to go on', () => {
        const r = run('3');
        expect(r.wiped).toBe(false);
        expect(r.out).toMatch(/3 cuentas/);
        expect(r.out).toMatch(/LOADSIM_WIPE=yes/);
    });

    it('does not wipe what it could not look at', () => {
        expect(run(null).wiped).toBe(false);
    });

    it('wipes a database with only demo accounts, or when told to', () => {
        expect(run('0').wiped).toBe(true);
        expect(run('3', { LOADSIM_WIPE: 'yes' }).wiped).toBe(true);
    });
});
