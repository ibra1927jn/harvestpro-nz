/**
 * Una empresa de prueba aparte: su huerto, su temporada, sus filas y una cuenta de cada rol. Las
 * pruebas que cierran el día, cambian precios o aprueban todas las hojas no pueden hacerlo en el
 * huerto de la demo. Al terminar se borra entera, siguiendo las claves ajenas.
 */
import { cleanupShared, lit, sql } from '../../fresh-company/db';
import { PASSWORD, type RoleKey } from '../helpers';

/** Rol de la base de cada cuenta. `otherLead` tiene su propio equipo; `leaver` es a quien se da de baja */
const ACCOUNTS = {
  runner: 'runner',
  lead: 'team_leader',
  qc: 'qc_inspector',
  manager: 'manager',
  hr: 'hr_admin',
  payroll: 'payroll_admin',
  logistics: 'logistics',
  admin: 'admin',
  otherLead: 'team_leader',
  leaver: 'qc_inspector',
} as const satisfies Record<RoleKey, string> & Record<string, string>;

export type AccountKey = keyof typeof ACCOUNTS;

export interface Account {
  id: string;
  email: string;
  name: string;
}

export interface Company {
  run: string;
  orchardId: string;
  seasonId: string;
  accounts: Record<AccountKey, Account>;
}

export interface Person {
  id: string;
  name: string;
  code: string;
}

const NZ_TODAY = `(now() at time zone 'Pacific/Auckland')::date`;

async function createAccount(email: string, name: string, role: string, orchardId: string): Promise<string> {
  const url = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY needed in .env.local to create the test accounts');
  const res = await fetch(`${url}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, email_confirm: true, user_metadata: { name, role } }),
  });
  if (!res.ok) throw new Error(`createUser ${email}: ${res.status} ${await res.text()}`);
  const { id } = (await res.json()) as { id: string };
  sql(
    `insert into public.users (id, email, full_name, role, orchard_id, is_active, privacy_consent_at)
     values (${lit(id)}, ${lit(email)}, ${lit(name)}, ${lit(role)}, ${lit(orchardId)}, true, now())`
  );
  return id;
}

export async function createCompany(): Promise<Company> {
  const run = Date.now().toString(36);
  const [orchardId] = sql(
    `insert into public.orchards (code, name, total_rows)
     values (${lit(`E2EF${run.toUpperCase()}`)}, ${lit(`E2E Flows ${run}`)}, 10) returning id`
  );
  sql(`insert into public.harvest_settings (orchard_id, piece_rate, min_wage_rate) values (${lit(orchardId)}, 6.5, 23.95)`);
  const [seasonId] = sql(
    `insert into public.harvest_seasons (orchard_id, name, start_date, end_date, status)
     values (${lit(orchardId)}, 'E2E Season', ${NZ_TODAY} - 20, ${NZ_TODAY} + 40, 'active') returning id`
  );
  const [blockId] = sql(
    `insert into public.orchard_blocks (orchard_id, season_id, name, total_rows, start_row, status)
     values (${lit(orchardId)}, ${lit(seasonId)}, 'E2E Block', 10, 1, 'active') returning id`
  );
  sql(
    `insert into public.block_rows (block_id, row_number, variety)
     select ${lit(blockId)}, n, case when n <= 5 then 'Gala' else 'Envy' end from generate_series(1, 10) n`
  );
  const accounts = {} as Record<AccountKey, Account>;
  for (const [key, role] of Object.entries(ACCOUNTS) as [AccountKey, string][]) {
    const email = `e2e.flows.${key.toLowerCase()}.${run}@example.test`;
    const name = `E2E ${key[0].toUpperCase()}${key.slice(1)} ${run}`;
    accounts[key] = { id: await createAccount(email, name, role, orchardId), email, name };
  }
  return { run, orchardId, seasonId, accounts };
}

export function removeCompany(company: Company): void {
  cleanupShared(company.orchardId, Object.values(company.accounts).map(a => a.email));
}

let people = 0;

/** Alguien del equipo de `lead` (sin equipo si es null), sin fichar */
export function addPerson(company: Company, name: string, lead: AccountKey | null = 'lead'): Person {
  people += 1;
  const code = `E2EF${company.run.slice(-4).toUpperCase()}${people}`;
  const fullName = `${name} ${company.run}`;
  const [id] = sql(
    `insert into public.pickers (picker_id, name, orchard_id, status, safety_verified, team_leader_id)
     values (${lit(code)}, ${lit(fullName)}, ${lit(company.orchardId)}, 'active', true,
             ${lead ? lit(company.accounts[lead].id) : 'null'})
     returning id`
  );
  return { id, name: fullName, code };
}

/**
 * Turno de hoy: empezó hace `from` horas y, si se dice, acabó hace `to`. Nunca antes de medianoche
 * (hora de Nueva Zelanda), se ejecute a la hora que se ejecute.
 */
export function addShift(company: Company, person: Person, from: number, to?: number): string {
  const at = (hoursAgo: number, floorMinutes: number) =>
    `greatest(now() - interval '${hoursAgo} hours',
              (${NZ_TODAY})::timestamp at time zone 'Pacific/Auckland' + interval '${floorMinutes} minutes')`;
  const [id] = sql(
    `insert into public.daily_attendance (picker_id, orchard_id, date, check_in, check_out, status)
     values (${lit(person.id)}, ${lit(company.orchardId)}, ${NZ_TODAY}, ${at(from, 1)},
             ${to === undefined ? 'null' : at(to, 2)}, 'present')
     returning id`
  );
  return id;
}

export { lit, sql, NZ_TODAY };
