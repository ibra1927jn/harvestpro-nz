// @vitest-environment node
/**
 * backup.sh (copia manual de una base remota): qué guarda, qué deja si falla y
 * por qué no restaura encima de una base con datos.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
        mkdirSync(path.join(dir, 'bin'));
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

    it('writes a dump only its owner can read', () => {
        run();
        const [file] = readdirSync(path.join(dir, 'backups'));
        expect(statSync(path.join(dir, 'backups', file)).mode & 0o077).toBe(0);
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

/** Todos los archivos y carpetas de una carpeta, ella incluida */
const tree = (root: string): string[] =>
    [root, ...readdirSync(root, { recursive: true, encoding: 'utf8' }).map(f => path.join(root, f))];

describe('scripts/backup-local.sh', () => {
    it('leaves a copy that other users of the computer can neither read nor change', () => {
        // En una carpeta aparte: el guion guarda también los .env del proyecto en el que está
        const root = mkdtempSync(path.join(tmpdir(), 'backup-local-'));
        try {
            mkdirSync(path.join(root, 'scripts/backup'), { recursive: true });
            mkdirSync(path.join(root, 'bin'));
            copyFileSync(path.resolve(__dirname, 'backup-local.sh'), path.join(root, 'scripts/backup-local.sh'));
            // docker cp trae los archivos con los permisos del contenedor (666)
            writeFileSync(path.join(root, 'bin/docker'), `#!/usr/bin/env bash
case "$1" in
  cp)
    case "$2" in
      */out/.) cd "$3"; for f in database.dump vault.tsv row-counts.tsv migrations.tsv server.txt; do echo x > $f; done
               : > orphans.tsv; echo status=ok > sanity.txt; chmod 666 * ;;
      *:/mnt/.) mkdir -p "$3/docs"; echo x > "$3/docs/a.pdf"; chmod 777 "$3" "$3/docs"; chmod 666 "$3/docs/a.pdf" ;;
    esac ;;
esac
exit 0
`);
            chmodSync(path.join(root, 'bin/docker'), 0o755);
            const r = spawnSync('bash', [path.join(root, 'scripts/backup-local.sh')], {
                encoding: 'utf8',
                env: { ...process.env, PATH: `${path.join(root, 'bin')}:${process.env.PATH ?? ''}`, DB_CONTAINER: 'supabase_db_test', BACKUP_DIR: path.join(root, 'backups') },
            });
            expect(r.stderr).toContain('Backup ready');
            const [copy] = readdirSync(path.join(root, 'backups'));
            const files = tree(path.join(root, 'backups', copy));
            expect(files.some(f => f.endsWith('database.dump'))).toBe(true);
            expect(files.filter(f => (statSync(f).mode & 0o077) !== 0)).toEqual([]);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});
