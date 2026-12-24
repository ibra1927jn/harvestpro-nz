// @vitest-environment node
/**
 * supabase-local-only.mjs: crea la red de Docker de Supabase cerrada al propio
 * ordenador. Sin ella, la base y la API (con claves públicas de desarrollo) quedan
 * abiertas a cualquiera de la misma wifi.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = path.resolve(__dirname, 'supabase-local-only.mjs');
const BINDING = 'com.docker.network.bridge.host_binding_ipv4';

describe('scripts/supabase-local-only.mjs', () => {
    let dir: string;
    let calls: string;

    /** docker de mentira: responde a «network inspect» con `network` (o que no existe) */
    const fakeDocker = (network: { ip?: string; containers?: string[] } | null) => {
        const info = network && [{
            Options: network.ip ? { [BINDING]: network.ip } : {},
            Containers: Object.fromEntries((network.containers ?? []).map(name => [name, { Name: name }])),
        }];
        writeFileSync(path.join(dir, 'network.json'), JSON.stringify(info));
        const file = path.join(dir, 'bin', 'docker');
        writeFileSync(file, `#!/usr/bin/env bash
echo "$*" >> "${calls}"
if [ "$1 $2" = "network inspect" ]; then
  [ "$(cat "${dir}/network.json")" = null ] && { echo "Error response from daemon: network $3 not found" >&2; exit 1; }
  cat "${dir}/network.json"
fi
`);
        chmodSync(file, 0o755);
    };
    const run = () => spawnSync(process.execPath, [SCRIPT, path.join(dir, 'my-orchard')], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${path.join(dir, 'bin')}:${process.env.PATH ?? ''}` },
    });
    const changes = () => (existsSync(calls) ? readFileSync(calls, 'utf8').split('\n').filter(l => /network (create|rm)/.test(l)) : []);

    beforeEach(() => {
        dir = mkdtempSync(path.join(tmpdir(), 'supabase-local-'));
        calls = path.join(dir, 'calls.txt');
        mkdirSync(path.join(dir, 'bin'));
        mkdirSync(path.join(dir, 'my-orchard/supabase'), { recursive: true });
        writeFileSync(path.join(dir, 'my-orchard/supabase/config.toml'), '[api]\nport = 54321\n');
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('creates the network that `supabase start` will use, open only to this computer', () => {
        fakeDocker(null);
        const r = run();
        expect(r.status, r.stderr).toBe(0);
        expect(changes()).toEqual([`network create -o ${BINDING}=127.0.0.1 supabase_network_my-orchard`]);
        expect(r.stdout).toContain('supabase start');
    });

    it('uses the project_id of config.toml when there is one', () => {
        writeFileSync(path.join(dir, 'my-orchard/supabase/config.toml'), 'project_id = "harvest"\n[api]\nport = 54321\n');
        fakeDocker(null);
        run();
        expect(changes()[0]).toMatch(/ supabase_network_harvest$/);
    });

    it('does nothing when it is already closed', () => {
        fakeDocker({ ip: '127.0.0.1', containers: ['supabase_db_my-orchard'] });
        expect(run().status).toBe(0);
        expect(changes()).toEqual([]);
    });

    it('with Supabase running on an open network, changes nothing and asks to stop it first', () => {
        fakeDocker({ containers: ['supabase_db_my-orchard'] });
        const r = run();
        expect(r.status).toBe(1);
        expect(r.stderr).toContain('supabase stop');
        expect(changes()).toEqual([]);
    });

    it('replaces an open network that nothing uses', () => {
        fakeDocker({});
        expect(run().status).toBe(0);
        expect(changes().map(l => l.split(' ')[1])).toEqual(['rm', 'create']);
    });

    it('says so when Docker is not running', () => {
        fakeDocker(null);
        writeFileSync(path.join(dir, 'bin/docker'), '#!/usr/bin/env bash\necho "Cannot connect to the Docker daemon" >&2\nexit 1\n');
        const r = run();
        expect(r.status).toBe(1);
        expect(r.stderr).toContain('Cannot connect to the Docker daemon');
    });
});
