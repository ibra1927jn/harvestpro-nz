// @vitest-environment node
/**
 * backup.sh (copia manual de una base remota): qué guarda, qué deja si falla y
 * por qué no restaura encima de una base con datos.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = path.resolve(__dirname, 'backup.sh');

describe('scripts/backup.sh', () => {
    let dir: string;
    let calls: string;

    /** pg_dump y pg_restore de mentira: apuntan con qué se les llama */
    const fake = (name: string, body: string) => {
        const file = path.join(dir, 'bin', name);
        writeFileSync(file, `#!/usr/bin/env bash\necho "${name} $*" >> "${calls}"\n${body}\n`);
        chmodSync(file, 0o755);
    };
    const run = (args: string[] = [], input = '') =>
        spawnSync('bash', [SCRIPT, ...args], {
            encoding: 'utf8',
            input,
            env: {
                ...process.env,
                PATH: `${path.join(dir, 'bin')}:${process.env.PATH ?? ''}`,
                BACKUP_DIR: path.join(dir, 'backups'),
                DATABASE_URL: 'postgresql://u@127.0.0.1:1/test',
            },
        });
    const called = () => (existsSync(calls) ? readFileSync(calls, 'utf8') : '');

    beforeEach(() => {
        dir = mkdtempSync(path.join(tmpdir(), 'backup-sh-'));
        calls = path.join(dir, 'calls.txt');
        spawnSync('mkdir', ['-p', path.join(dir, 'bin')]);
        fake('pg_restore', 'exit 0');
        fake('pg_dump', 'for a in "$@"; do case "$a" in --file=*) echo data > "${a#--file=}";; esac; done');
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('keeps owners and permissions in the dump', () => {
        const r = run();
        expect(r.status).toBe(0);
        expect(called()).toContain('pg_dump');
        expect(called()).not.toMatch(/--no-acl|--no-owner/);
        expect(readdirSync(path.join(dir, 'backups'))).toEqual([expect.stringMatching(/^harvestpro_\d{8}_\d{6}\.dump$/)]);
    });

    it('leaves no file that looks like a backup when pg_dump fails', () => {
        fake('pg_dump', 'for a in "$@"; do case "$a" in --file=*) : > "${a#--file=}";; esac; done; exit 1');
        const r = run();
        expect(r.status).not.toBe(0);
        expect(readdirSync(path.join(dir, 'backups'))).toEqual([]);
    });

    it('leaves no file that looks like a backup when the dump cannot be read back', () => {
        fake('pg_restore', 'exit 1');
        const r = run();
        expect(r.status).not.toBe(0);
        expect(readdirSync(path.join(dir, 'backups'))).toEqual([]);
    });

    it('refuses to restore on top of a database and says which way is safe', () => {
        const dump = path.join(dir, 'a.dump');
        writeFileSync(dump, 'data');
        const r = run(['--restore', dump], 'RESTORE\n');
        expect(r.status).not.toBe(0);
        expect(called()).toBe('');
        expect(r.stderr).toContain('--fresh-stack');
    });
});
