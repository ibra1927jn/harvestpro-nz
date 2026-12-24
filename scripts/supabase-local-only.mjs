#!/usr/bin/env node
/**
 * Cierra el Supabase local al propio ordenador. Se ejecuta UNA vez:
 *
 *   supabase stop
 *   npm run supabase:local-only
 *   supabase start
 *
 * Por qué: `supabase start` publica la base (postgres/postgres) y la API en todas
 * las redes del ordenador, y sus claves de desarrollo son públicas e iguales en
 * todas las instalaciones: cualquiera de la misma wifi podía leerlo y cambiarlo todo.
 *
 * Cómo: crea de antemano la red de Docker con el nombre que ya usa Supabase, pero
 * publicando solo en 127.0.0.1. `supabase stop`, `start` y `db reset` la respetan.
 * No toca los datos. Para deshacerlo: supabase stop && docker network rm <red>.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const BINDING = 'com.docker.network.bridge.host_binding_ipv4';
const LOCAL = '127.0.0.1';

const project = path.resolve(process.argv[2] ?? '.');
const configFile = path.join(project, 'supabase', 'config.toml');
if (!existsSync(configFile)) fail(`No supabase/config.toml in ${project}. Run this from the project folder.`);

// El mismo nombre que calcula la CLI: project_id o, si no hay, la carpeta
const projectId = /^\s*project_id\s*=\s*"([^"]+)"/m.exec(readFileSync(configFile, 'utf8'))?.[1] ?? path.basename(project);
const network = `supabase_network_${projectId.replace(/[^a-zA-Z0-9_.-]+/g, '_').replace(/^[_.-]+/, '')}`;

const inspected = docker(['network', 'inspect', network]);
if (inspected.status !== 0 && !/not found|no such network/i.test(inspected.stderr)) {
  fail(`Docker did not answer: ${inspected.stderr.trim()}`);
}
const current = inspected.status === 0 ? JSON.parse(inspected.stdout)[0] : null;

if (current?.Options?.[BINDING] === LOCAL) {
  console.log(`Already closed: ${network} only listens on this computer.`);
  process.exit(0);
}
if (current) {
  if (Object.keys(current.Containers ?? {}).length > 0) {
    fail(`Supabase is running and open to the whole network. Run \`supabase stop\` (it keeps your data) and then this command again.`);
  }
  must(['network', 'rm', network]);
}
must(['network', 'create', '-o', `${BINDING}=${LOCAL}`, network]);
console.log(`Done: ${network} only listens on this computer. Now run \`supabase start\` as usual.`);

function docker(args) {
  const r = spawnSync('docker', args, { encoding: 'utf8' });
  if (r.error) fail(`Docker could not be started: ${r.error.message}`);
  return r;
}
function must(args) {
  const r = docker(args);
  if (r.status !== 0) fail(`docker ${args.slice(0, 2).join(' ')} failed: ${r.stderr.trim()}`);
}
function fail(message) {
  console.error(message);
  process.exit(1);
}
