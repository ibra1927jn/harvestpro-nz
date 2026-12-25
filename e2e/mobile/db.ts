/**
 * Datos propios de la suite móvil (BD local vía psql). Cada test crea lo que
 * necesita y lo borra al terminar, sin tocar los datos sembrados.
 */
import { execFileSync } from 'child_process';

const DB_URL = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

/** Ejecuta SQL y devuelve las filas (columnas separadas por '|'). */
export function sql(query: string): string[] {
  const out = execFileSync('psql', [DB_URL, '-At', '-v', 'ON_ERROR_STOP=1', '-c', query], {
    encoding: 'utf-8',
  });
  return out
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
}

const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

export interface TestPicker {
  id: string;
  code: string;
  orchardId: string;
}

/** Picker de prueba con fichaje de hoy (hora NZ) en el huerto del usuario dado (o en el que se diga). */
export function createCheckedInPicker(ownerEmail = 'runner@harvestpro.nz', inOrchard?: string): TestPicker {
  const [orchardId] = inOrchard ? [inOrchard] : sql(`select orchard_id from public.users where email = ${lit(ownerEmail)}`);
  if (!orchardId) throw new Error(`No orchard for ${ownerEmail}`);
  const code = `E2EM${Date.now().toString(36).toUpperCase()}`;
  // psql -c con varias sentencias devuelve solo la salida de la última
  const [id] = sql(
    `insert into public.pickers (picker_id, name, orchard_id, status, safety_verified)
     values (${lit(code)}, ${lit(`E2E Mobile ${code}`)}, ${lit(orchardId)}, 'active', true)
     returning id`
  );
  sql(
    `insert into public.daily_attendance (picker_id, orchard_id, date, check_in, status)
     values (${lit(id)}, ${lit(orchardId)}, (now() at time zone 'Pacific/Auckland')::date, now(), 'present')`
  );
  return { id, code, orchardId };
}

/** Un segundo huerto de prueba. Al terminar, `removeOrchard` lo borra. */
export function createOrchard(): { id: string; name: string } {
  const code = `E2EO${Date.now().toString(36).toUpperCase()}`;
  const name = `E2E Orchard ${code}`;
  const [id] = sql(
    `insert into public.orchards (code, name, total_rows) values (${lit(code)}, ${lit(name)}, 10) returning id`
  );
  return { id, name };
}

/** Pone a una cuenta en otro huerto y devuelve el que tenía */
export function moveAccount(email: string, orchardId: string): string {
  const [before] = sql(`select orchard_id from public.users where email = ${lit(email)}`);
  sql(`update public.users set orchard_id = ${lit(orchardId)} where email = ${lit(email)}`);
  return before;
}

/** Borra un huerto de prueba (sus cuentas tienen que haber vuelto ya al suyo) y a su gente */
export function removeOrchard(id: string): void {
  for (const picker of sql(`select id from public.pickers where orchard_id = ${lit(id)}`)) removePicker(picker);
  sql(`delete from public.orchards where id = ${lit(id)}`);
}

export function bucketCount(pickerId: string): number {
  const [n] = sql(
    `select count(*) from public.bucket_records where picker_id = ${lit(pickerId)} and deleted_at is null`
  );
  return Number(n);
}

/** Borra el picker de prueba y todo lo que cuelga de él. */
export function removePicker(pickerId: string): void {
  const id = lit(pickerId);
  sql(`delete from public.rejected_scans where picker_id = ${id}`);
  sql(`delete from public.bucket_records where picker_id = ${id}`);
  sql(`delete from public.qc_inspections where picker_id = ${id}`);
  sql(`delete from public.daily_attendance where picker_id = ${id}`);
  sql(`delete from public.pickers where id = ${id}`);
}

export function qcInspectionCount(pickerId: string): number {
  const [n] = sql(`select count(*) from public.qc_inspections where picker_id = ${lit(pickerId)}`);
  return Number(n);
}

/**
 * Limpia restos de ejecuciones interrumpidas (pickers E2E Mobile*).
 * Solo los de hace más de 30 min: otra ejecución de la suite (otro worktree,
 * misma BD) puede estar usando los suyos ahora mismo.
 */
export function removeLeftoverPickers(): void {
  const old = sql(
    `select id from public.pickers where picker_id like 'E2EM%' and name like 'E2E Mobile %'
       and created_at < now() - interval '30 minutes'`
  );
  for (const id of old) {
    try {
      removePicker(id);
    } catch {
      // Un escaneo offline puede llegar justo después del borrado: se reintenta en la próxima ejecución
    }
  }
}

/**
 * Las cuentas de prueba, con el aviso de privacidad ya aceptado (los seeds nuevos
 * lo traen; una BD local antigua, no): si no, tapa la app en cada spec.
 */
export function acceptPrivacyNotice(): void {
  sql(
    `update public.users set privacy_consent_at = now()
      where privacy_consent_at is null and email like '%@harvestpro.nz'`
  );
}
