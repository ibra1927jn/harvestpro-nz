import { logger } from '@/utils/logger';
import { todayNZST } from '@/utils/nzst';
import type { SupabasePicker } from '../types/database.types';
import { attendanceRepository } from '@/repositories/attendance.repository';
import { edgeFunctionsRepository } from '@/repositories/edge-functions.repository';
import { analytics } from '@/config/analytics';
import { queryClient, queryKeys } from '@/config/queryClient';
import type { GatewayOptions } from '@/services/gateway.service';
import type { AddShiftResponse, CorrectBatchResponse } from '@/schemas/api.schemas';

/** Pase de lista sin red: id del tramo hecho en el móvil y hora del móvil */
export interface RollCallTiming {
  /** check_in: id del tramo generado en el móvil (reintentar no duplica) */
  clientId?: string;
  /** Hora del móvil (ya corregida con el desfase medido); solo desde la cola sin red */
  at?: string;
  /** Corrección (ms) que el móvil ya sumó a `at` */
  skewApplied?: number;
  /** check_out / descanso: si el tramo del móvil no existe, el abierto de esta persona */
  pickerId?: string;
  /** Plazo y reintentos de la llamada (por defecto, los de gateway.service) */
  request?: Pick<GatewayOptions, 'timeoutMs' | 'maxRetries'>;
}

export type BreakAction = 'break_start' | 'break_end';

/**
 * Hora del móvil para el servidor: `at`, la corrección ya aplicada y la hora
 * del móvil al enviar (client_now): con ellas mide el desfase de ahora, corrige
 * y lo apunta. Sin `at` no se manda nada: la hora la pone el servidor.
 * Elementos guardados por una versión anterior de la app (sin clock_skew_ms):
 * su `at` ya venía corregido y no se sabe cuánto, así que se manda sin
 * client_now y el servidor no lo vuelve a corregir (solo lo acota).
 */
function deviceTime(timing: RollCallTiming): Record<string, string | number> {
  if (!timing.at) return {};
  if (timing.skewApplied === undefined) return { at: timing.at };
  return { at: timing.at, client_now: Date.now(), clock_skew_ms: Math.round(timing.skewApplied) };
}

/** Llama a manage-attendance midiendo el desfase del reloj del móvil */
async function invokeAttendance(body: Record<string, unknown>, request?: RollCallTiming['request']): Promise<unknown> {
  const sentAt = Date.now();
  const { data, error } = request
    ? await edgeFunctionsRepository.invoke('manage-attendance', body, request)
    : await edgeFunctionsRepository.invoke('manage-attendance', body);
  if (error) throw error instanceof Error ? error : new Error(error.message);
  const receivedAt = Date.now();
  const serverTime = (data as { server_time?: unknown } | null)?.server_time;
  if (typeof serverTime === 'string') {
    // Import diferido: bucket-upload.service lee el store, que importa este servicio
    void import('./bucket-upload.service')
      .then(m => m.updateClockSkew(serverTime, sentAt, receivedAt))
      .catch(() => undefined);
  }
  return data;
}

/** Una corrección dentro de un lote: campos opcionales (sin valor = no tocar) */
export interface AttendanceCorrectionItem {
  attendance_id: string;
  check_in?: string;
  check_out?: string;
  /** null = quitar el descanso anotado */
  break_start?: string | null;
  /** Duración del descanso anotado (0–120 min) */
  break_minutes?: number;
  /** En un lote: updated_at de la hoja que se vio (si cambió después, no se pisa) */
  current_updated_at?: string;
}

/** Turno que nadie fichó ese día, con las horas que dice quien lo añade */
export interface MissingShift {
  /** Lo pone el formulario: mandarlo otra vez tras perder la respuesta no añade otro turno */
  clientId: string;
  pickerId: string;
  orchardId: string;
  check_in: string;
  check_out: string;
  break_start?: string | null;
  break_minutes?: number;
}

/** Máximo de fichajes por lote (el mismo que la Edge Function) */
export const ATTENDANCE_BATCH_MAX = 200;

/** Lo que este móvil tiene en memoria de los fichajes (hoy, y la semana de payInputs.ts) es ya lo de antes */
const readAgain = () => void queryClient.invalidateQueries({ queryKey: queryKeys.attendance.all });

export const attendanceService = {
  // --- DAILY ATTENDANCE (LIVE OPERATIONS) ---

  async getDailyAttendance(orchardId: string, date?: string) {
    const queryDate = date || todayNZST();
    return attendanceRepository.getDailyWithPickers(orchardId, queryDate);
  },

  /**
   * Check in a picker — via Edge Function (server-side)
   */
  async checkInPicker(pickerId: string, orchardId: string, verifiedBy?: string, timing: RollCallTiming = {}) {
    try {
      const data = await invokeAttendance({
        action: 'check_in',
        picker_id: pickerId,
        orchard_id: orchardId,
        verified_by: verifiedBy,
        ...(timing.clientId ? { client_id: timing.clientId } : {}),
        ...deviceTime(timing),
      }, timing.request);
      // Esquemas (zod) bajo demanda: no van en el bundle inicial
      const { CheckInResponseSchema, validateResponse } = await import('@/schemas/api.schemas');
      const result = validateResponse(CheckInResponseSchema, data, 'checkInPicker');
      // 📊 PostHog: Track picker check-in event
      analytics.trackCheckIn();
      return result;
    } catch (err) {
      logger.error('[Attendance] Check-in via Edge Function failed:', err);
      throw err;
    }
  },

  /**
   * Check out a picker — via Edge Function (server-side)
   */
  async checkOutPicker(attendanceId: string, timing: RollCallTiming = {}) {
    try {
      const data = await invokeAttendance({
        action: 'check_out',
        attendance_id: attendanceId,
        ...deviceTime(timing),
        ...(timing.pickerId ? { picker_id: timing.pickerId } : {}),
      }, timing.request);
      const { CheckOutResponseSchema, validateResponse } = await import('@/schemas/api.schemas');
      return validateResponse(CheckOutResponseSchema, data, 'checkOutPicker');
    } catch (err) {
      logger.error('[Attendance] Check-out via Edge Function failed:', err);
      throw err;
    }
  },

  /** Inicio o fin del descanso de comida desde el pase de lista */
  async recordBreak(action: BreakAction, attendanceId: string, timing: RollCallTiming = {}) {
    try {
      const data = await invokeAttendance({
        action,
        attendance_id: attendanceId,
        ...deviceTime(timing),
        ...(timing.pickerId ? { picker_id: timing.pickerId } : {}),
      }, timing.request);
      const { BreakResponseSchema, validateResponse } = await import('@/schemas/api.schemas');
      return validateResponse(BreakResponseSchema, data, 'recordBreak');
    } catch (err) {
      logger.error(`[Attendance] ${action} via Edge Function failed:`, err);
      throw err;
    }
  },

  // 4. Get Active Pickers for Live Ops (Runner View)
  async getActivePickersForLiveOps(orchardId: string) {
    const today = todayNZST();

    const attendanceData = await attendanceRepository.getActivePickers(orchardId, today);
    // (Sin pickers_performance_today: vista rota, siempre 0; auditoría 2026-10-23)

    return (attendanceData || []).map((record: unknown) => {
      const rec = record as Record<string, unknown>;
      const p = rec.pickers as SupabasePicker;

      const checkInTime = rec.check_in as string | null;
      let hoursWorked = 0;
      if (checkInTime) {
        hoursWorked =
          Math.round(((Date.now() - new Date(checkInTime).getTime()) / 3600000) * 100) / 100;
        hoursWorked = Math.max(0, hoursWorked);
      }

      return {
        id: p.id,
        picker_id: p.picker_id || p.id,
        name: p.name || 'Unknown',
        avatar: (p.name || '??').substring(0, 2).toUpperCase(),
        hours: hoursWorked,
        total_buckets_today: 0,
        current_row: p.current_row || 0,
        status: (p.status !== 'archived' && p.status !== 'inactive' ? 'active' : 'inactive') as
          | 'active'
          | 'break'
          | 'issue',
        safety_verified: p.safety_verified,
        qcStatus: [1, 1, 1],
        harness_id: p.harness_number || undefined,
        team_leader_id: p.team_leader_id || undefined,
        orchard_id: p.orchard_id,
        role: 'picker',
      };
    });
  },

  // ========================================
  // ADMIN: TIMESHEET CORRECTIONS
  // ========================================

  async getAttendanceByDate(orchardId: string, date: string) {
    return attendanceRepository.getByDateWithPickers(orchardId, date);
  },

  /**
   * Correct attendance — via Edge Function (server-side)
   * Includes audit trail and hours recalculation
   */
  async correctAttendance(
    attendanceId: string,
    updates: Omit<AttendanceCorrectionItem, 'attendance_id'>,
    reason: string,
    adminId: string,
    /** updated_at de la hoja que se vio: si otra persona la cambió después, no se pisa */
    seenAt?: string
  ): Promise<void> {
    try {
      const { error } = await edgeFunctionsRepository.invoke('manage-attendance', {
        action: 'correct',
        attendance_id: attendanceId,
        check_in: updates.check_in,
        check_out: updates.check_out,
        ...(updates.break_start !== undefined ? { break_start: updates.break_start } : {}),
        ...(updates.break_minutes !== undefined ? { break_minutes: updates.break_minutes } : {}),
        reason,
        admin_id: adminId,
        ...(seenAt ? { current_updated_at: seenAt } : {}),
      });

      if (error) throw new Error(error.message);
      readAgain();
    } catch (err) {
      logger.error('[Attendance] Correction via Edge Function failed:', err);
      throw err;
    }
  },

  /**
   * Corrige varios fichajes de una vez (misma corrección y motivo para todos)
   * — Edge Function `correct_batch`. Devuelve el resultado por fichaje: una
   * fila que falla (p. ej. RLS) no tira el lote. Requiere conexión: la
   * corrección no se encola en Dexie (tampoco la simple).
   */
  async correctAttendanceBatch(
    items: AttendanceCorrectionItem[],
    reason: string,
    adminId: string
  ): Promise<CorrectBatchResponse> {
    if (items.length === 0) {
      return { success: true, total: 0, succeeded: 0, failed: 0, results: [] };
    }
    if (items.length > ATTENDANCE_BATCH_MAX) {
      throw new Error(`At most ${ATTENDANCE_BATCH_MAX} timesheets per batch`);
    }
    try {
      const { data, error } = await edgeFunctionsRepository.invoke('manage-attendance', {
        action: 'correct_batch',
        // Solo los campos con valor: la Edge Function no toca lo que no viene
        items: items.map(item => ({
          attendance_id: item.attendance_id,
          ...(item.check_in ? { check_in: item.check_in } : {}),
          ...(item.check_out ? { check_out: item.check_out } : {}),
          ...(item.break_start !== undefined ? { break_start: item.break_start } : {}),
          ...(item.break_minutes !== undefined ? { break_minutes: item.break_minutes } : {}),
          ...(item.current_updated_at ? { current_updated_at: item.current_updated_at } : {}),
        })),
        reason,
        admin_id: adminId,
      }, { timeoutMs: 60_000, maxRetries: 1 });

      if (error) throw new Error(error.message);
      readAgain();
      const { CorrectBatchResponseSchema, validateResponse } = await import('@/schemas/api.schemas');
      return validateResponse(CorrectBatchResponseSchema, data, 'correctAttendanceBatch');
    } catch (err) {
      logger.error('[Attendance] Batch correction via Edge Function failed:', err);
      throw err;
    }
  },

  /**
   * Añade el turno de un día en que nadie fichó a esa persona. Queda sin aprobar y con
   * el motivo; el servidor mira permisos, que no se pise con otro turno, el día y la semana.
   */
  async addShift(shift: MissingShift, reason: string): Promise<AddShiftResponse> {
    try {
      const { data, error } = await edgeFunctionsRepository.invoke('manage-attendance', {
        action: 'add_shift',
        client_id: shift.clientId,
        picker_id: shift.pickerId,
        orchard_id: shift.orchardId,
        check_in: shift.check_in,
        check_out: shift.check_out,
        ...(shift.break_start ? { break_start: shift.break_start } : {}),
        ...(shift.break_minutes !== undefined ? { break_minutes: shift.break_minutes } : {}),
        reason,
      });
      if (error) throw new Error(error.message);
      readAgain();
      const { AddShiftResponseSchema, validateResponse } = await import('@/schemas/api.schemas');
      return validateResponse(AddShiftResponseSchema, data, 'addShift');
    } catch (err) {
      logger.error('[Attendance] Adding a shift via Edge Function failed:', err);
      throw err;
    }
  },

  /**
   * Quita un turno que no existió (solo admin). Si esa persona tiene cubetas ese día no
   * quita nada y dice cuántas: con `withBuckets` lo quita igualmente.
   */
  async removeShift(
    attendanceId: string,
    reason: string,
    opts: { seenAt?: string; withBuckets?: boolean } = {},
  ): Promise<{ removed: boolean; buckets: number }> {
    try {
      const { data, error } = await edgeFunctionsRepository.invoke('manage-attendance', {
        action: 'remove_shift',
        attendance_id: attendanceId,
        reason,
        ...(opts.seenAt ? { current_updated_at: opts.seenAt } : {}),
        ...(opts.withBuckets ? { with_buckets: true } : {}),
      });
      if (error) throw new Error(error.message);
      readAgain();
      const { RemoveShiftResponseSchema, validateResponse } = await import('@/schemas/api.schemas');
      const result = validateResponse(RemoveShiftResponseSchema, data, 'removeShift');
      return { removed: result.success, buckets: result.buckets ?? 0 };
    } catch (err) {
      logger.error('[Attendance] Removing a shift via Edge Function failed:', err);
      throw err;
    }
  },
};
