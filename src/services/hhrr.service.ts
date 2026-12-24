/**
 * HHRR Service — Human Resources Department
 * Handles employee management, contracts, payroll, and compliance for HR_ADMIN role
 *
 * Architecture:
 *   READS  → Via domain repositories (attendance, user, contract)
 *   WRITES → directas (RRHH trabaja en oficina con conexión)
 *   Lógica pura (ficha, nómina, alertas): hhrr/hrLogic.ts · Tipos: hhrr/hhrr.types.ts
 */
import { settingsRepository } from '@/repositories/settings.repository';
import { payrollService } from '@/services/payroll.service';
import { storeSyncRepository } from '@/repositories/store-sync.repository';
import { logger } from '@/utils/logger';
import { todayNZST, nzMidnight, addDaysYMD } from '@/utils/nzst';
import { userRepository2 } from '@/repositories/user.repository';
import { contractRepository2 } from '@/repositories/contract.repository';
import { attendanceRepository } from '@/repositories/attendance.repository';
import { payForRange, payWeekOf, nzDateOf, pieceRateOn, companyMinWageOn, contractRateOn, minWageFloorOn, PAY_RULES, correctionCovers, type ContractRate, type MinWageSetting, type PickerRangePay } from '@/services/harvestMetrics/pay';
import { pieceRatesRepository } from '@/repositories/piece-rates.repository';
import { hrDocumentsRepository, HR_DOCUMENT_TYPE_LABELS } from '@/repositories/hr-documents.repository';
import { leaveService, onLeaveOn } from '@/services/leave.service';
import { contractRatesByPerson, getContractRates } from '@/repositories/pay-rates.repository';
import type { ComplianceAlert, Employee, HRSummary, PayrollEntry } from './hhrr/hhrr.types';
import {
  buildEmployee,
  buildPayrollEntries,
  contractExpiryAlerts,
  documentExpiryAlerts,
  expiredContractAlerts,
  documentsToRenew,
  pendingContractIds,
  personWithRef,
  type PersonDoc,
  type WeekPayRow,
} from './hhrr/hrLogic';

// Tipos en hhrr/hhrr.types.ts; se re-exportan para no cambiar los imports
export type { Employee, PayrollEntry, ComplianceAlert, HRSummary } from './hhrr/hhrr.types';

// ── Service Functions ──────────────────────────

/** Cálculo de nómina de la semana ya hecho (null = falló): para no repetirlo */
type PayrollResult = Awaited<ReturnType<typeof payrollService.calculatePayroll>>;
type Alerts = { alerts: ComplianceAlert[]; complete: boolean };
/** Plantilla con contratos y documentos (`documents` null = no se han podido leer) */
type Staff = { employees: Employee[]; documents: PersonDoc[] | null; complete: boolean };
type Precomputed = { alerts?: Alerts; staff?: Staff; payrollResult?: PayrollResult | null };

/** Lo leído, o null si no se ha podido: la pantalla no lo confunde con «ninguno» */
async function orNull<T>(what: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    logger.warn(`[HHRR] Could not load ${what}:`, error);
    return null;
  }
}

/** Resumen de la cabecera; cada cifra que no se puede leer sale null (no 0) */
export async function fetchHRSummary(orchardId?: string, pre: Precomputed = {}): Promise<HRSummary> {
  const [activeWorkers, pendingContracts, alerts, payrollThisWeek] = await Promise.all([
    orNull('active workers', () => userRepository2.getActiveCount(orchardId)),
    // Pendientes: borradores, caducando y activos sin copia firmada del acuerdo
    orNull('pending contracts', async () => {
      if (pre.staff && !pre.staff.documents) throw new Error('documents not read');
      const [openContracts, documents] = await Promise.all([
        contractRepository2.listOpen(orchardId),
        pre.staff?.documents ?? hrDocumentsRepository.listPersonDocuments(),
      ]);
      // El contrato que quedó abierto de quien ya se fue no está pendiente de nada
      const left = new Set(pre.staff?.employees.filter(e => e.status === 'terminated').map(e => e.id));
      return pendingContractIds(openContracts.filter(c => !left.has(c.employee_id)), documents).length;
    }),
    pre.alerts ?? readAlerts(orchardId, pre.staff),
    orNull('the payroll of the week', () => payOfTheWeek(orchardId, pre)),
  ]);
  return { activeWorkers, pendingContracts, payrollThisWeek, complianceAlerts: alerts.complete ? alerts.alerts.length : null };
}

/**
 * Mismo total que la pantalla de Nómina (empresa, todos los huertos); si el
 * servidor no responde, se calcula aquí con el mismo cálculo.
 */
async function payOfTheWeek(orchardId: string | undefined, pre: Precomputed): Promise<number> {
  try {
    const week = payWeekOf(todayNZST());
    const result = pre.payrollResult !== undefined
      ? pre.payrollResult
      : await payrollService.calculatePayroll(undefined, week.start, week.end);
    if (!result) throw new Error('payroll not available');
    return result.summary.total_earnings;
  } catch {
    const week = await loadPayWeek(orchardId);
    return Math.round(week.pay.reduce((sum, p) => sum + p.total, 0) * 100) / 100;
  }
}

/**
 * Empleados de la empresa: la plantilla única (la misma lista que Equipos y
 * Nómina: pickers, team leaders, runners) más el personal de oficina con cuenta.
 * Antes salían solo las cuentas de la app y no aparecía ningún picker.
 * orchardId se ignora: la gente rota entre huertos de la misma empresa.
 * Lanza sin plantilla o sin contratos (todos saldrían «sin contrato»); sin
 * documentos o ausencias la ficha sale igual, y `complete` lo dice.
 */
async function loadEmployees(): Promise<Staff> {
  const staff = await userRepository2.getStaff();
  const today = todayNZST();
  const [contracts, documents, onLeaveToday] = await Promise.all([
    contractRepository2.getByEmployeeIds(staff.map(s => s.id)),
    orNull('HR documents', () => hrDocumentsRepository.listPersonDocuments()),
    orNull('leave requests', async () => onLeaveOn(await leaveService.listInRange(today, today), today)),
  ]);
  const visas = (documents ?? []).filter(d => d.document_type === 'work_visa');
  const nowISO = new Date().toISOString();
  return {
    employees: staff.map(person => buildEmployee(person, contracts, visas, today, nowISO, { documents, onLeaveToday: onLeaveToday ?? undefined })),
    documents,
    complete: documents !== null && onLeaveToday !== null,
  };
}

/** Lo mismo, pero sin plantilla en vez de un error */
export async function fetchEmployees(_orchardId?: string): Promise<Employee[]> {
  try {
    return (await loadEmployees()).employees;
  } catch (error) {
    logger.error('[HHRR] Error fetching employees:', error);
    return [];
  }
}

/**
 * Crear contrato (RRHH). Directo, no por la cola: RRHH trabaja en oficina con
 * conexión y necesita saber al momento si se guardó.
 */
export async function saveNewContract(contract: {
  employee_id: string;
  orchard_id: string;
  type: 'permanent' | 'seasonal' | 'casual';
  start_date: string;
  end_date?: string | null;
  hourly_rate: number;
  notes?: string | null;
  created_by?: string | null;
}): Promise<{ id: string }> {
  // El mínimo legal del día en que empieza, no el de hoy ni el del año que viene
  const floor = minWageFloorOn(contract.start_date);
  if (contract.hourly_rate < floor) {
    throw new Error(`Hourly rate cannot be below the NZ minimum wage ($${floor}/h)`);
  }
  const created: { id: string } = await contractRepository2.insertOne({ ...contract, end_date: contract.end_date || null, status: 'active' });
  return { id: created.id };
}

/**
 * Copia firmada del contrato (PDF, máx. 10 MB) al almacén privado hr-documents,
 * enlazada al contrato por contract_id y con la misma fecha de fin.
 */
export async function uploadSignedContract(
  file: File,
  meta: {
    employee: Pick<Employee, 'id' | 'full_name' | 'source'>;
    contractId: string;
    orchardId: string;
    endDate?: string | null;
    uploadedBy?: string | null;
  }
): Promise<void> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf) throw new Error('The signed contract must be a PDF file');
  const office = meta.employee.source === 'office';
  await hrDocumentsRepository.upload(file, {
    orchardId: meta.orchardId,
    pickerId: office ? null : meta.employee.id,
    userId: office ? meta.employee.id : null,
    documentType: 'employment_agreement',
    title: `Employment agreement — ${meta.employee.full_name}`,
    expiresAt: meta.endDate || null,
    uploadedBy: meta.uploadedBy ?? null,
    contractId: meta.contractId,
  });
}

/** URL firmada (5 min) para ver un documento del almacén privado hr-documents */
export async function signedDocumentUrl(storagePath: string): Promise<string> {
  return hrDocumentsRepository.getSignedUrl(storagePath);
}

/**
 * Cambiar un contrato existente (renovar, terminar, tarifa, fecha fin) por su id.
 * `seenVersion` = contract_updated_at de la ficha: si otra persona lo cambió mientras,
 * lanza ChangedMeanwhileError. Devuelve cómo ha quedado.
 */
export async function changeContract(
  contractId: string,
  updates: { status?: 'active' | 'terminated'; end_date?: string | null; hourly_rate?: number; notes?: string },
  seenVersion?: string
): Promise<ContractRate> {
  if (updates.hourly_rate !== undefined && updates.hourly_rate < PAY_RULES.minWageFloor) {
    throw new Error(`Hourly rate cannot be below the NZ minimum wage ($${PAY_RULES.minWageFloor}/h)`);
  }
  if (updates.status === 'terminated' && updates.end_date === undefined) {
    const { status: _status, ...rest } = updates;
    return contractRepository2.terminate(contractId, rest, seenVersion);
  }
  return contractRepository2.updateOne(contractId, updates, seenVersion);
}

/**
 * Alta / baja de una persona desde RRHH: plantilla → pickers.status;
 * oficina → users.is_active.
 */
export async function setEmployeeActive(emp: Pick<Employee, 'id' | 'source'>, active: boolean): Promise<void> {
  await userRepository2.setActive(emp.id, emp.source ?? 'staff', active);
}

/**
 * Pasa a una persona al equipo de otro team leader (null = sin equipo). La base la quita
 * de la fila activa del equipo anterior; cubetas y turnos ya apuntados no cambian.
 */
export async function setEmployeeTeam(employeeId: string, teamLeaderId: string | null): Promise<void> {
  await userRepository2.updatePerson(employeeId, { team_leader_id: teamLeaderId });
}

/**
 * Corrige el nombre o el ID de la pegatina. Las cubetas ya escaneadas con el ID que deja,
 * también las que esperan en un móvil, siguen siendo suyas (picker_released_codes).
 */
export async function correctEmployee(employeeId: string, { full_name, code }: Pick<Partial<Employee>, 'full_name' | 'code'>): Promise<void> {
  await userRepository2.updatePerson(employeeId, { ...(full_name && { name: full_name }), ...(code && { picker_id: code }) });
}

/**
 * Datos de la semana de pago en curso (lunes–domingo, NZ) y pago por persona
 * con el cálculo único (pay.ts): descanso no pagado, complemento al mínimo por día.
 */
async function loadPayWeek(orchardId?: string) {
  const week = payWeekOf(todayNZST());
  const [attendance, buckets, rates, contractRows] = await Promise.all([
    attendanceRepository.getHoursSummary(orchardId, week.start),
    // Medianoche NZ del lunes; una fecha sola compara con 00:00 UTC (13:00 NZDT)
    storeSyncRepository.getBucketCounts(orchardId, nzMidnight(week.start)),
    // Precio de cada día de la semana (piece_rates)
    pieceRatesRepository.loadForPay(week.start, week.end).catch((error: unknown) => {
      // Empresa entera sin precios: no se inventa un importe con el precio de reserva
      if (!orchardId) throw error;
      return { rates: [], orchardFallbacks: {} as Record<string, number>, companyMinWage: null };
    }),
    // El mínimo de cada persona es la tarifa de su contrato si es mayor, los días
    // que cubre (también los terminados, como el servidor)
    getContractRates(),
  ]);
  const contracts = contractRatesByPerson(contractRows);

  let pieceRate = 6.5;
  let companyMinWage = rates.companyMinWage;
  if (orchardId) {
    const settings = await settingsRepository.getByOrchardId(orchardId);
    if (settings?.piece_rate) pieceRate = settings.piece_rate;
    companyMinWage ??= date => companyMinWageOn(settings ? [settings as unknown as MinWageSetting] : [], date);
  }

  const attendanceRows = (attendance || [])
    .filter(a => !a.date || a.date <= week.end)
    .map(a => ({
      pickerId: a.picker_id,
      orchardId: a.orchard_id,
      date: a.date ?? (a.check_in ? nzDateOf(a.check_in) : week.start),
      checkIn: a.check_in,
      checkOut: a.check_out,
      breakStart: a.break_start,
      breakMinutes: a.break_minutes,
      corrected: correctionCovers(a.corrected_at, a.check_out),
    }));
  const bucketRows = (buckets || [])
    .filter(b => !b.deleted_at && b.scanned_at)
    .map(b => ({
      pickerId: b.picker_id,
      scannedAt: b.scanned_at as string,
      qualityGrade: b.quality_grade,
      orchardId: b.orchard_id,
      variety: b.variety,
      pieceRate: pieceRateOn(rates.rates, b.orchard_id, b.variety, nzDateOf(b.scanned_at as string), rates.orchardFallbacks[b.orchard_id ?? ''] ?? pieceRate),
    }));

  const people = new Set<string>([...attendanceRows.map(a => a.pickerId), ...bucketRows.map(b => b.pickerId)]);
  const pay: PickerRangePay[] = [];
  for (const id of people) {
    const [row] = payForRange({
      attendance: attendanceRows.filter(a => a.pickerId === id),
      buckets: bucketRows.filter(b => b.pickerId === id),
      pieceRate,
      minWage: (person, date) => Math.max(companyMinWage?.(date) ?? 0, contractRateOn(contracts.get(person) ?? [], date)),
    });
    if (row) pay.push(row);
  }
  return { week, pay, pieceRate };
}

/**
 * Nómina de la semana por persona, con las MISMAS cifras que la pantalla de
 * Nómina (calculate-payroll, empresa entera: todos los huertos, trayectos,
 * precio por variedad). Si el servidor no responde, el mismo cálculo aquí.
 * Salen las personas en plantilla y cualquiera que haya cobrado esa semana.
 * null = no se ha podido leer (no es «nadie ha cobrado»).
 */
export async function fetchPayroll(orchardId?: string, pre: Precomputed = {}): Promise<PayrollEntry[] | null> {
  try {
    const { employees } = pre.staff ?? await loadEmployees();
    const week = payWeekOf(todayNZST());

    let rows: WeekPayRow[];
    let minWage: number = PAY_RULES.minWageFloor;
    try {
      const result = pre.payrollResult !== undefined
        ? pre.payrollResult
        : await payrollService.calculatePayroll(undefined, week.start, week.end);
      if (!result) throw new Error('payroll not available');
      minWage = Math.max(result.settings.min_wage_rate, PAY_RULES.minWageFloor);
      rows = result.picker_breakdown.map(p => ({
        id: p.picker_id, hours: p.hours_worked, buckets: p.buckets,
        piece: p.piece_rate_earnings, topUp: p.top_up_required, total: p.total_earnings,
      }));
    } catch {
      const fallback = await loadPayWeek(orchardId);
      rows = fallback.pay.map(p => ({
        id: p.pickerId, hours: p.hours, buckets: p.buckets,
        piece: p.pieceEarnings, topUp: p.topUp, total: p.total,
      }));
    }
    return buildPayrollEntries(employees, rows, minWage, week);
  } catch (error) {
    logger.error('[HHRR] Error generating payroll:', error);
    return null;
  }
}

export async function fetchComplianceAlerts(orchardId?: string): Promise<ComplianceAlert[]> {
  return (await readAlerts(orchardId)).alerts;
}

/**
 * Alertas de quien sigue en la empresa: un contrato abierto o un visado de alguien que
 * se fue la temporada pasada no es de nadie, y tapaba al que caduca esta semana.
 * Solo las que se han podido leer; `complete` false = puede haber más.
 */
async function readAlerts(orchardId?: string, loaded?: Staff): Promise<Alerts> {
  const staff = loaded ?? await orNull('the staff', loadEmployees);
  if (!staff) return { alerts: [], complete: false };
  const alerts: ComplianceAlert[] = [];
  let complete = staff.documents !== null;

  // Días de NZ (antes fecha UTC: por la mañana "hoy" era ayer)
  const today = todayNZST();
  const in30Days = addDaysYMD(today, 30);
  const nowISO = new Date().toISOString();
  const current = staff.employees.filter(e => e.status !== 'terminated');
  const names = Object.fromEntries(current.map(e => [e.id, personWithRef(e)]));
  const isCurrent = (c: { employee_id: string }) => c.employee_id in names;

  try {
    const expiring = await contractRepository2.getExpiringSoon(orchardId, today, in30Days);
    alerts.push(...contractExpiryAlerts(expiring.filter(isCurrent), names, today, nowISO));
    const expired = await contractRepository2.getExpiredButActive(orchardId);
    alerts.push(...expiredContractAlerts(expired.filter(isCurrent), names, nowISO));
  } catch (error) {
    logger.error('[HHRR] Error fetching compliance alerts:', error);
    complete = false;
  }

  // Documentos (visados, certificados…) caducados o que caducan en 30 días
  const toRenew = documentsToRenew(staff.documents ?? [], new Map(current.map(e => [e.id, e.contract_id])), in30Days);
  alerts.push(...documentExpiryAlerts(toRenew, names, today, HR_DOCUMENT_TYPE_LABELS, nowISO));

  return { alerts, complete };
}

/** Documentos caducados o que caducan en 30 días de quien sigue en la empresa (panel del admin) */
export async function listDocumentsToRenew(): Promise<PersonDoc[]> {
  const { employees, documents } = await loadEmployees();
  if (!documents) throw new Error('documents not read');
  const current = employees.filter(e => e.status !== 'terminated');
  return documentsToRenew(documents, new Map(current.map(e => [e.id, e.contract_id])), addDaysYMD(todayNZST(), 30));
}

/**
 * Todo lo que necesita la pantalla de RRHH, pidiendo cada cosa una vez.
 * Antes, al abrir RRHH, calculate-payroll corría 2 veces (la nómina entera de
 * la semana de toda la empresa), la plantilla se bajaba 2 veces y las alertas
 * 2 veces (prueba de carga 2026-10-21).
 */
export async function loadHRDashboard(): Promise<{
  summary: HRSummary;
  employees: Employee[];
  /** null = no se ha podido leer */
  payroll: PayrollEntry[] | null;
  alerts: ComplianceAlert[];
  /** Algo no se ha podido leer: su cifra sale null, o la ficha sin documentos */
  incomplete: boolean;
}> {
  const week = payWeekOf(todayNZST());
  // Si no se puede leer la plantilla, falla: «0 personas, ningún visado por
  // caducar» sin red es falso, y la pantalla lo dice y ofrece reintentar
  const reading = loadEmployees();
  const [staff, alerts, payrollResult] = await Promise.all([
    reading,
    reading.then(loaded => readAlerts(undefined, loaded)),
    payrollService.calculatePayroll(undefined, week.start, week.end).catch(() => null),
  ]);
  const { employees } = staff;
  const [summary, payroll] = await Promise.all([
    fetchHRSummary(undefined, { alerts, staff, payrollResult }),
    fetchPayroll(undefined, { staff, payrollResult }),
  ]);
  const incomplete = !staff.complete || !alerts.complete || payroll === null || Object.values(summary).includes(null);
  return { summary, employees, payroll, alerts: alerts.alerts, incomplete };
}
