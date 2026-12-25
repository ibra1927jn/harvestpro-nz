/**
 * hrLogic — lógica pura de RRHH (sin Supabase): ficha de empleado, filas de
 * nómina semanal y alertas de contratos y documentos.
 */
import { NZ_MINIMUM_WAGE_2026 } from '@/constants/nz-law';
import { paidByTheHour, round2 } from '@/services/harvestMetrics/pay';
import { daysBetweenYMD } from '@/utils/nzst';
import { matchesSearch } from '@/utils/searchText';
import type { ComplianceAlert, Employee, PayrollEntry } from './hhrr.types';

/* ── Empleados ─────────────────────────────── */

export interface StaffPerson {
  id: string;
  full_name: string;
  email: string;
  role: string;
  active: boolean;
  created_at?: string;
  orchard_id?: string;
  code?: string;
  team_leader_id?: string | null;
  source: 'staff' | 'office';
}

type PersonRefSource = { code?: string; email?: string; source?: 'staff' | 'office' };

/** Lo que distingue a dos personas con el mismo nombre: el código de la pegatina, o el correo de una cuenta de oficina */
export const personRef = (p: PersonRefSource): string => p.code || (p.source === 'office' ? p.email : '') || '';

/** «Priya Kumar (P101020)» */
export const personWithRef = (p: PersonRefSource & { full_name: string }): string =>
  personRef(p) ? `${p.full_name} (${personRef(p)})` : p.full_name;

/** Buscar a una persona por nombre o por código */
export const matchesPerson = (p: { full_name: string; code?: string }, query: string): boolean =>
  matchesSearch(query, p.full_name, p.code);

export interface ActiveContractRow {
  id: string;
  employee_id: string;
  type: string | null;
  start_date: string | null;
  end_date: string | null;
  hourly_rate: number | null;
  updated_at: string | null;
}

export interface VisaDoc {
  picker_id: string | null;
  user_id: string | null;
  expires_at: string | null;
  uploaded_at?: string;
}

/** Documento de RRHH de una persona (hr_documents, versión ligera) */
export interface PersonDoc extends VisaDoc {
  id: string;
  document_type: string;
  /** Contrato del que es copia firmada (employment_agreement) */
  contract_id: string | null;
  storage_path: string;
}

/**
 * El documento que vale entre varios del mismo tipo: el que caduca más tarde, salvo
 * que después se subiera otro sin fecha (uno sin fecha anterior no lo tapa).
 */
export function documentInForce<T extends Pick<VisaDoc, 'expires_at' | 'uploaded_at'>>(docs: ReadonlyArray<T>): T | undefined {
  const byUpload = (a: T, b: T) => (b.uploaded_at ?? '').localeCompare(a.uploaded_at ?? '');
  const dated = docs.filter(d => d.expires_at).sort((a, b) => b.expires_at!.localeCompare(a.expires_at!) || byUpload(a, b))[0];
  const undated = docs.filter(d => !d.expires_at).sort(byUpload)[0];
  if (!dated || !undated) return dated ?? undated;
  return (undated.uploaded_at ?? '') > (dated.uploaded_at ?? '') ? undated : dated;
}

/** Visado: el "Work Visa" que vale; sin documento = not_recorded */
export function latestVisaFor(personId: string, visas: VisaDoc[]): VisaDoc | undefined {
  return documentInForce(visas.filter(d => d.picker_id === personId || d.user_id === personId));
}

export function visaStatusOf(visa: VisaDoc | undefined, todayNZ: string): Employee['visa_status'] {
  if (!visa) return 'not_recorded';
  return visa.expires_at && visa.expires_at < todayNZ ? 'expired' : 'work_visa';
}

/**
 * Copia firmada de un contrato: documento employment_agreement enlazado por
 * contract_id que cubre la fecha de fin del contrato. Al subirla se le pone
 * expires_at = end_date; si luego el contrato se renueva (fin más lejano) la
 * copia antigua deja de cubrirlo y hace falta el PDF nuevo. Si hay varias,
 * la de fecha más lejana.
 */
export function signedCopyOf(
  contract: { id: string; end_date: string | null } | undefined,
  docs: PersonDoc[]
): PersonDoc | undefined {
  if (!contract) return undefined;
  return docs
    .filter(d => d.document_type === 'employment_agreement' && d.contract_id === contract.id)
    .filter(d => !contract.end_date || !d.expires_at || d.expires_at >= contract.end_date)
    .sort((a, b) => (b.expires_at ?? '9999').localeCompare(a.expires_at ?? '9999'))[0];
}

/**
 * Contratos pendientes de RRHH: los borradores y los que caducan, más los
 * activos sin copia firmada (la ley exige tener copia del acuerdo de empleo).
 */
export function pendingContractIds(
  contracts: { id: string; status: string; end_date: string | null }[],
  docs: PersonDoc[]
): string[] {
  return contracts
    .filter(c => c.status === 'draft' || c.status === 'expiring' || (c.status === 'active' && !signedCopyOf(c, docs)))
    .map(c => c.id);
}

/* ── Dominios de los filtros ─────────────────── */

/** Estado de la persona: todos los valores, salgan o no en la lista */
export const EMPLOYEE_STATUSES: ReadonlyArray<Employee['status']> = ['active', 'on_leave', 'pending', 'terminated'];
export const VISA_STATUSES: ReadonlyArray<Employee['visa_status']> = ['work_visa', 'expired', 'not_recorded'];
export const CONTRACT_TYPES: ReadonlyArray<Employee['contract_type']> = ['permanent', 'seasonal', 'casual'];

/**
 * Opciones de un filtro: el dominio completo con el recuento de cada valor.
 * Las de 0 se quedan (en gris) en vez de desaparecer: antes el filtro de
 * estado solo ofrecía "Activo" porque se sacaba de los valores presentes.
 */
export function domainOptions(
  domain: ReadonlyArray<string>,
  values: ReadonlyArray<string>
): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return domain.map(value => ({ value, count: counts.get(value) ?? 0 }));
}

/* ── Alta completa ("qué falta") ───────────── */

export type OnboardingItem = 'contract' | 'signed_copy' | 'visa' | 'tax_declaration' | 'health_safety_cert';

/**
 * Lo que falta para dar el alta por completa: contrato activo, copia firmada
 * del acuerdo, visado vigente (caducado o sin registrar: no se sabe quién es
 * ciudadano), declaración de impuestos (IR330) y certificado de seguridad.
 * Un certificado caducado cuenta como que falta.
 */
export function missingOnboardingItems(
  employee: Pick<Employee, 'id' | 'visa_status'>,
  documents: PersonDoc[],
  contract: { id: string; end_date: string | null } | undefined,
  todayNZ: string
): OnboardingItem[] {
  const mine = documents.filter(d => d.picker_id === employee.id || d.user_id === employee.id);
  const valid = (type: string) => mine.some(d => d.document_type === type && (!d.expires_at || d.expires_at >= todayNZ));
  const out: OnboardingItem[] = [];
  // Acabado = sin contrato en vigor, aunque siga «activo» en la base (no se cierra solo)
  if (!contract || (contract.end_date && contract.end_date < todayNZ)) out.push('contract');
  else if (!signedCopyOf(contract, mine)) out.push('signed_copy');
  if (employee.visa_status !== 'work_visa') out.push('visa');
  if (!mine.some(d => d.document_type === 'tax_declaration')) out.push('tax_declaration');
  if (!valid('health_safety_cert')) out.push('health_safety_cert');
  return out;
}

/**
 * Estado de la persona: baja → terminated; ausencia aprobada que cubre hoy →
 * on_leave; alta sin contrato activo o sin copia firmada → pending; si no, active.
 * (El visado y los certificados salen en el semáforo pero no bloquean el alta:
 * no se registra quién es ciudadano.)
 */
export function employeeStatusOf(
  active: boolean,
  onLeaveToday: boolean,
  missing: ReadonlyArray<OnboardingItem>
): Employee['status'] {
  if (!active) return 'terminated';
  if (onLeaveToday) return 'on_leave';
  if (missing.includes('contract') || missing.includes('signed_copy')) return 'pending';
  return 'active';
}

/** Datos de contexto que la ficha no saca de la persona ni del contrato */
export interface EmployeeContext {
  /** Documentos de toda la empresa (visados, copias firmadas, certificados…); null = no se han podido leer */
  documents?: PersonDoc[] | null;
  /** Personas con una ausencia aprobada que cubre hoy (leave_requests) */
  onLeaveToday?: ReadonlySet<string>;
}

/** Ficha de empleado a partir de la persona, su contrato vigente y sus documentos */
export function buildEmployee(
  person: StaffPerson,
  contracts: ActiveContractRow[],
  visas: VisaDoc[],
  todayNZ: string,
  nowISO: string,
  ctx: EmployeeContext = {}
): Employee {
  const contract = contracts.find(c => c.employee_id === person.id);
  const visa = latestVisaFor(person.id, visas);
  const documents = ctx.documents ?? [];
  const signed = signedCopyOf(contract, documents);
  const visa_status = visaStatusOf(visa, todayNZ);
  const unread = ctx.documents === null;
  // Sin documentos leídos solo se sabe si falta el contrato
  const missing = missingOnboardingItems({ id: person.id, visa_status }, documents, contract, todayNZ)
    .filter(item => !unread || item === 'contract');
  return {
    id: person.id,
    full_name: person.full_name,
    email: person.email,
    code: person.code,
    team_leader_id: person.team_leader_id,
    role: person.role,
    status: employeeStatusOf(person.active, ctx.onLeaveToday?.has(person.id) ?? false, missing),
    contract_type: (contract?.type || 'seasonal') as Employee['contract_type'],
    contract_start: contract?.start_date || person.created_at || nowISO,
    contract_end: contract?.end_date || undefined,
    hourly_rate: contract?.hourly_rate || NZ_MINIMUM_WAGE_2026,
    visa_status,
    visa_expiry: visa?.expires_at ?? undefined,
    contract_id: contract?.id,
    contract_updated_at: contract?.updated_at ?? undefined,
    contract_document: signed ? { id: signed.id, storage_path: signed.storage_path } : undefined,
    missing_items: unread && missing.length === 0 ? undefined : missing,
    ...(unread ? { documents_unread: true } : {}),
    source: person.source,
    hire_date: person.created_at || nowISO,
    orchard_id: person.orchard_id,
  };
}

/* ── Nómina semanal ────────────────────────── */

/** Pago de una persona en la semana (de calculate-payroll o del cálculo local) */
export interface WeekPayRow {
  id: string;
  hours: number;
  buckets: number;
  piece: number;
  topUp: number;
  total: number;
}

/**
 * Filas de nómina: salen las personas en plantilla (activas, de permiso o con
 * el alta a medias) y cualquiera que haya cobrado.
 * El mínimo garantizado es la tarifa del contrato si es mayor que el general.
 */
export function buildPayrollEntries(
  employees: Employee[],
  rows: WeekPayRow[],
  minWage: number,
  week: { start: string; end: string }
): PayrollEntry[] {
  const payById = new Map(rows.map(r => [r.id, r]));
  return employees
    .filter(e => e.status !== 'terminated' || payById.has(e.id))
    .map(emp => {
      const p = payById.get(emp.id);
      const hours = p?.hours ?? 0;
      const personMin = Math.max(emp.hourly_rate, minWage);
      return {
        id: `payroll-${emp.id}`,
        employee_id: emp.id,
        employee_name: emp.full_name,
        employee_ref: personRef(emp),
        role: emp.role,
        hours_worked: hours,
        buckets_picked: p?.buckets ?? 0,
        hourly_earnings: round2(hours * personMin),
        piece_earnings: p?.piece ?? 0,
        total_pay: p?.total ?? 0,
        wage_shield_applied: (p?.topUp ?? 0) > 0 && !paidByTheHour(emp.role),
        period_start: week.start,
        period_end: week.end,
      };
    });
}

/* ── Alertas ───────────────────────────────── */

/** Severidad de un contrato que caduca: <7 días crítica, <14 alta, si no media */
export function contractExpirySeverity(days: number): ComplianceAlert['severity'] {
  return days < 7 ? 'critical' : days < 14 ? 'high' : 'medium';
}

/** Severidad de un documento: caducado crítica, <7 días alta, si no media */
export function documentExpirySeverity(days: number): ComplianceAlert['severity'] {
  return days < 0 ? 'critical' : days < 7 ? 'high' : 'medium';
}

/** Días de NZ que quedan: el último día aún es suyo, sea la hora que sea */
export function contractExpiryAlerts(
  contracts: { id: string; employee_id: string; type: string; end_date: string }[],
  names: Record<string, string>,
  todayNZ: string,
  nowISO: string
): ComplianceAlert[] {
  return contracts.map(c => {
    const days = daysBetweenYMD(todayNZ, c.end_date);
    const when = days === 0 ? 'ends today' : days === 1 ? 'ends tomorrow' : `expires in ${days} days`;
    return {
      id: `contract-${c.id}`,
      type: 'contract_expiry' as const,
      severity: contractExpirySeverity(days),
      employee_id: c.employee_id,
      employee_name: names[c.employee_id] || 'Unknown',
      message: `${c.type} contract ${when} (${c.end_date})`,
      created_at: nowISO,
      resolved: false,
    };
  });
}

export function expiredContractAlerts(
  contracts: { id: string; employee_id: string }[],
  names: Record<string, string>,
  nowISO: string
): ComplianceAlert[] {
  return contracts.map(c => ({
    id: `expired-${c.id}`,
    type: 'contract_expiry' as const,
    severity: 'critical' as const,
    employee_id: c.employee_id,
    employee_name: names[c.employee_id] || 'Unknown',
    message: 'Contract has expired but is still marked as active',
    created_at: nowISO,
    resolved: false,
  }));
}

export interface ExpiringDoc {
  id: string;
  picker_id: string | null;
  user_id: string | null;
  document_type: string;
  expires_at: string | null;
}

/**
 * Documentos que hay que renovar hasta esa fecha: solo de quien sigue en la empresa
 * (`contractOf` tiene a esas personas, con su contrato si lo hay) y solo el que vale
 * de cada tipo, así el visado renovado calla al viejo. El acuerdo cuenta si es del
 * contrato en vigor. «Otros» son papeles distintos: cada uno por su cuenta.
 */
export function documentsToRenew(
  docs: ReadonlyArray<PersonDoc>,
  contractOf: ReadonlyMap<string, string | undefined>,
  until: string
): PersonDoc[] {
  const groups = new Map<string, PersonDoc[]>();
  for (const d of docs) {
    const who = d.picker_id || d.user_id;
    if (!who || !contractOf.has(who)) continue;
    const contract = contractOf.get(who);
    if (d.document_type === 'employment_agreement' && contract && d.contract_id && d.contract_id !== contract) continue;
    const key = d.document_type === 'other' ? d.id : `${who}|${d.document_type}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  return [...groups.values()]
    .map(group => documentInForce(group)!)
    .filter(d => d.expires_at && d.expires_at <= until)
    .sort((a, b) => a.expires_at!.localeCompare(b.expires_at!) || a.id.localeCompare(b.id));
}

/** Documentos (visados, certificados…) caducados o que caducan pronto */
export function documentExpiryAlerts(
  docs: ExpiringDoc[],
  names: Record<string, string>,
  todayNZ: string,
  labels: Record<string, string>,
  nowISO: string
): ComplianceAlert[] {
  const out: ComplianceAlert[] = [];
  for (const d of docs) {
    if (!d.expires_at) continue;
    const days = daysBetweenYMD(todayNZ, d.expires_at);
    const who = (d.picker_id || d.user_id) as string;
    const label = labels[d.document_type];
    out.push({
      id: `doc-${d.id}`,
      type: d.document_type === 'work_visa' ? 'visa_expiry' : 'missing_document',
      severity: documentExpirySeverity(days),
      employee_id: who,
      employee_name: names[who] || 'Unknown',
      message: days < 0
        ? `${label} expired ${Math.abs(days)} days ago (${d.expires_at})`
        : `${label} expires in ${days} days (${d.expires_at})`,
      created_at: nowISO,
      resolved: false,
    });
  }
  return out;
}
