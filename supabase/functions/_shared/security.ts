/**
 * _shared/security.ts — Reusable security helpers for Supabase Edge Functions
 *
 * Provides: CORS, auth verification, role-based access control, input validation,
 * rate limiting, and error sanitization.
 */
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { z } from 'npm:zod@^4.3.6';
import { AuthError, dbFailure, rejectionHint, sessionFailure, toStatusError } from './errors.ts';

export { AuthError };

// ── CORS ─────────────────────────────────────────────

const ORIGINS = [
  'https://app.harvestpro.nz',
  'https://localhost', // app de Android (Capacitor, androidScheme https)
  'http://localhost:5173', // desarrollo
  'http://localhost:3000',
];

/**
 * Direcciones desde las que se puede llamar a las funciones: las de arriba y las del
 * secreto ALLOWED_ORIGINS (exactas, separadas por comas; un comodín no abre nada).
 */
function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  const extra = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((o) => o.trim().replace(/\/+$/, ''));
  return !origin.includes('*') && [...ORIGINS, ...extra].includes(origin);
}

/**
 * Build CORS headers dynamically based on the request's Origin.
 * If the origin is allowed, reflect it back (not '*').
 * If not allowed, omit Access-Control-Allow-Origin to trigger browser CORS block.
 */
export function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
  };

  if (isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin!;
    headers['Vary'] = 'Origin';
  }

  return headers;
}

/**
 * Handle OPTIONS preflight. Must be called at the top of every Edge Function.
 * Returns a Response if it's a preflight, or null if the request should continue.
 */
export function handlePreflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: corsHeaders(req.headers.get('Origin')),
    });
  }
  return null;
}

// ── Rate Limiting ────────────────────────────────────

/**
 * In-memory rate limiter using sliding window counters.
 * Resets on function cold-start (acceptable for Edge Functions).
 *
 * LIMITATION (Audit M-1): This rate limiter is ephemeral — it resets
 * on each cold start of the Edge Function. For production-grade rate
 * limiting that persists across invocations, migrate to:
 * - Upstash Redis (recommended for Edge Functions)
 * - PostgreSQL-based sliding window table
 * Current implementation provides per-warm-instance protection only.
 */
const rateLimitStore = new Map<string, { count: number; windowStart: number }>();

export interface RateLimitOptions {
  maxRequests: number; // max requests per window
  windowMs: number; // window duration in ms
}

const DEFAULT_RATE_LIMIT: RateLimitOptions = {
  maxRequests: 60,
  windowMs: 60_000, // 1 minute
};

/**
 * Check rate limit for a given key (typically user ID or IP).
 * Throws AuthError(429) if limit exceeded.
 */
export function checkRateLimit(key: string, options: RateLimitOptions = DEFAULT_RATE_LIMIT): void {
  const now = Date.now();
  const entry = rateLimitStore.get(key);

  if (!entry || now - entry.windowStart > options.windowMs) {
    // New window
    rateLimitStore.set(key, { count: 1, windowStart: now });
    return;
  }

  entry.count++;
  if (entry.count > options.maxRequests) {
    throw new AuthError(
      `Rate limit exceeded. Max ${options.maxRequests} requests per ${options.windowMs / 1000}s.`,
      429
    );
  }
}

// ── Auth & RBAC ──────────────────────────────────────

/** Allowed roles that can invoke management Edge Functions */
type AllowedRole = 'admin' | 'manager' | 'team_leader' | 'runner' | 'qc_inspector' | 'payroll_admin' | 'hr_admin' | 'logistics';

/** Roles que necesitan 2FA (aal2); misma lista que MFAGuard y public.mfa_satisfied() */
const MFA_ROLES: ReadonlySet<string> = new Set(['admin', 'manager', 'payroll_admin', 'hr_admin']);

interface AuthResult {
  user: { id: string; email: string };
  supabase: SupabaseClient;
  /** Rol de public.users (ya comprobado contra `roles`) */
  role: AllowedRole;
}

/**
 * Verify the request has a valid JWT and the user has one of the allowed roles.
 * Creates a Supabase client scoped to the user's session.
 *
 * @throws Error with appropriate HTTP status context if auth fails
 */
export async function requireRole(
  req: Request,
  roles: AllowedRole[] = ['admin', 'manager']
): Promise<AuthResult> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    throw new AuthError('Missing authorization header', 401);
  }

  // Create Supabase client with the user's JWT
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } }
  );

  // Verify the JWT is valid and get the user
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) {
    throw sessionFailure(userError);
  }

  // Rol y estado desde public.users (la fila propia es legible por RLS).
  // NUNCA desde user_metadata: el usuario la cambia con auth.updateUser().
  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('role, is_active')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError) {
    throw dbFailure('Role lookup failed', profileError);
  }
  if (!profile || profile.is_active !== true) {
    throw new AuthError('Account is not active', 403);
  }
  const userRole = profile.role as string | undefined;
  if (!userRole || !roles.includes(userRole as AllowedRole)) {
    throw new AuthError(
      `Insufficient permissions. Required: ${roles.join('|')}. Got: ${userRole || 'none'}`,
      403
    );
  }

  // 2FA en el servidor: un rol privilegiado necesita sesión aal2 (salvo que
  // security_settings.enforce_mfa esté apagado, solo en el PC de desarrollo).
  // Lo decide la BD con el mismo token (mfa_satisfied), igual que el RLS.
  if (MFA_ROLES.has(userRole)) {
    const { data: satisfied, error: mfaError } = await supabase.rpc('mfa_satisfied');
    if (mfaError) {
      throw dbFailure('2FA check failed', mfaError);
    }
    if (satisfied !== true) {
      throw new AuthError('Two-factor authentication required: verify your 2FA code and try again', 403);
    }
  }

  return {
    user: { id: user.id, email: user.email ?? '' },
    supabase,
    role: userRole as AllowedRole,
  };
}

// ── Error Sanitization ───────────────────────────────

/**
 * Build a safe error response. Never leaks stack traces.
 * Logs the full error server-side for debugging.
 * Un fallo pasajero (BD, red) sale como 503: el móvil lo reintenta (errors.ts).
 */
export function errorResponse(error: unknown, origin: string | null, context: string): Response {
  // Log full error server-side (visible in Supabase dashboard logs)
  console.error(`[${context}] Error:`, error);

  const known = toStatusError(error);

  return new Response(
    JSON.stringify(known
      ? { error: known.message }
      : { error: 'Request failed. Check parameters and try again.', hint: rejectionHint(error) }),
    {
      status: known?.status ?? 400,
      headers: {
        ...corsHeaders(origin),
        'Content-Type': 'application/json',
      },
    }
  );
}

// ── Shared JSON Response Helper ──────────────────────

export function jsonResponse(data: unknown, origin: string | null, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(origin),
      'Content-Type': 'application/json',
    },
  });
}

// ── Input Validation Schemas ─────────────────────────

// Payroll
export const PayrollInputSchema = z.object({
  // Sin orchard_id = nómina de la empresa (todos los huertos, suma por persona)
  orchard_id: z.string().uuid('orchard_id must be a valid UUID').optional(),
  start_date: z.iso.date('start_date must be a real date (YYYY-MM-DD)'),
  end_date: z.iso.date('end_date must be a real date (YYYY-MM-DD)'),
  // Al revés salía una nómina de $0 sin avisar
}).refine(p => p.end_date >= p.start_date, 'end_date must not be before start_date');

// Anomaly Detection
export const AnomalyInputSchema = z.object({
  orchard_id: z.string().uuid('orchard_id must be a valid UUID'),
});

// Attendance Management
// Hora del móvil (cola sin red): hora del móvil al ENVIAR (ms) y corrección
// que ya sumó a `at` con el desfase que conocía. Con ellas el servidor corrige
// la hora con el desfase medido ahora y lo apunta (_shared/device-time.ts).
const DeviceClockFields = {
  client_now: z.number().optional(),
  clock_skew_ms: z.number().finite().optional().nullable(),
};

export const AttendanceCheckInSchema = z.object({
  action: z.literal('check_in'),
  picker_id: z.string().uuid('picker_id must be a valid UUID'),
  orchard_id: z.string().uuid('orchard_id must be a valid UUID'),
  // Se ignora: quien verifica el fichaje es siempre quien llama (clientes antiguos lo mandan)
  verified_by: z.string().optional(),
  // Pase de lista sin red: id del tramo generado en el móvil (reintentar no
  // duplica el turno) y hora del móvil al fichar
  client_id: z.string().uuid('client_id must be a valid UUID').optional(),
  at: z.string().datetime({ offset: true }).optional(),
  ...DeviceClockFields,
});

export const AttendanceCheckOutSchema = z.object({
  action: z.literal('check_out'),
  attendance_id: z.string().uuid('attendance_id must be a valid UUID'),
  at: z.string().datetime({ offset: true }).optional(),
  // Si el tramo no existe con ese id (la entrada sin red encontró uno abierto),
  // se usa el tramo abierto de hoy de esta persona
  picker_id: z.string().uuid('picker_id must be a valid UUID').optional(),
  ...DeviceClockFields,
});

// Descanso desde el pase de lista (inicio y fin), también desde la cola sin red
export const AttendanceBreakSchema = z.object({
  action: z.enum(['break_start', 'break_end']),
  attendance_id: z.string().uuid('attendance_id must be a valid UUID'),
  at: z.string().datetime({ offset: true }).optional(),
  picker_id: z.string().uuid('picker_id must be a valid UUID').optional(),
  ...DeviceClockFields,
});

// Con tope: va a la auditoría de cada fichaje
const correctionReason = z.string()
  .trim()
  .min(5, 'Correction reason must be at least 5 characters')
  .max(500, 'Correction reason must be at most 500 characters');

export const AttendanceCorrectionSchema = z.object({
  action: z.literal('correct'),
  attendance_id: z.string().uuid('attendance_id must be a valid UUID'),
  // Con zona horaria (+12:00/+13:00 en NZ) o en UTC. Antes solo UTC: el editor
  // mandaba "+13:00" y todas las correcciones se rechazaban.
  check_in: z.string().datetime({ offset: true }).optional(),
  check_out: z.string().datetime({ offset: true }).optional(),
  // Hora del descanso de 30 min (no pagado) que anota el team leader; null = quitarla
  break_start: z.string().datetime({ offset: true }).nullable().optional(),
  // Cuánto duró el descanso (CHECK de la tabla: 0–120)
  break_minutes: z.number().int().min(0).max(120).optional(),
  // Versión de la hoja que se vio (updated_at): si cambió después, no se pisa
  current_updated_at: z.string().datetime({ offset: true }).optional(),
  reason: correctionReason,
  // Se ignora: quien corrige es siempre quien llama (antes se guardaba este id)
  admin_id: z.string().optional(),
});

// Un fichaje dentro de un lote de correcciones: cada campo es opcional
// (vacío = no tocar); break_start null = quitar el descanso anotado
export const AttendanceBatchItemSchema = z.object({
  attendance_id: z.string().uuid('attendance_id must be a valid UUID'),
  check_in: z.string().datetime({ offset: true }).optional(),
  check_out: z.string().datetime({ offset: true }).optional(),
  break_start: z.string().datetime({ offset: true }).nullable().optional(),
  break_minutes: z.number().int().min(0).max(120).optional(),
  current_updated_at: z.string().datetime({ offset: true }).optional(),
});

/** Máximo de fichajes por lote (un día de un huerto grande cabe de sobra) */
export const ATTENDANCE_BATCH_MAX = 200;

export const AttendanceBatchCorrectionSchema = z.object({
  action: z.literal('correct_batch'),
  items: z.array(AttendanceBatchItemSchema)
    .min(1, 'At least one item is required')
    .max(ATTENDANCE_BATCH_MAX, `At most ${ATTENDANCE_BATCH_MAX} items per batch`),
  // Un solo motivo para todo el lote (va a la auditoría de cada fichaje)
  reason: correctionReason,
  // Se ignora: quien corrige es siempre quien llama
  admin_id: z.string().optional(),
});

// Un turno que nadie fichó (Hoja de horas). El día es el de la entrada, en NZ
export const AttendanceAddShiftSchema = z.object({
  action: z.literal('add_shift'),
  client_id: z.string().uuid('client_id must be a valid UUID'),
  picker_id: z.string().uuid('picker_id must be a valid UUID'),
  orchard_id: z.string().uuid('orchard_id must be a valid UUID'),
  check_in: z.string().datetime({ offset: true }),
  check_out: z.string().datetime({ offset: true }),
  break_start: z.string().datetime({ offset: true }).optional(),
  break_minutes: z.number().int().min(0).max(120).optional(),
  reason: correctionReason,
});

// Un turno que no existió: solo admin
export const AttendanceRemoveShiftSchema = z.object({
  action: z.literal('remove_shift'),
  attendance_id: z.string().uuid('attendance_id must be a valid UUID'),
  current_updated_at: z.string().datetime({ offset: true }).optional(),
  with_buckets: z.boolean().optional(),
  reason: correctionReason,
});

export const AttendanceInputSchema = z.discriminatedUnion('action', [
  AttendanceCheckInSchema,
  AttendanceCheckOutSchema,
  AttendanceBreakSchema,
  AttendanceCorrectionSchema,
  AttendanceBatchCorrectionSchema,
  AttendanceAddShiftSchema,
  AttendanceRemoveShiftSchema,
]);

// Bucket Recording
export const BucketRecordSchema = z.object({
  picker_id: z.string().min(1, 'picker_id is required'),
  orchard_id: z.string().uuid('orchard_id must be a valid UUID'),
  row_number: z.number().int().positive().optional(),
  quality_grade: z.enum(['A', 'B', 'C', 'reject']).optional(),
  bin_id: z.string().optional(),
  scanned_by: z.string().uuid('scanned_by must be a valid UUID').optional(),
  scanned_at: z.string().optional(),
  // Cola sin red: hora del móvil al enviar (ms) y corrección que ya aplicó
  client_now: z.number().optional(),
  clock_skew_ms: z.number().finite().optional().nullable(),
});

// Admin User Management
export const AdminUpdateRoleSchema = z.object({
  action: z.literal('update_role'),
  user_id: z.string().uuid('user_id must be a valid UUID'),
  new_role: z.enum(['admin', 'manager', 'team_leader', 'runner', 'qc_inspector', 'payroll_admin', 'hr_admin', 'logistics'], {
    // Zod 4: `error` (el `errorMap` de Zod 3 se ignoraba y salía el mensaje genérico)
    error: 'Role must be admin, manager, team_leader, runner, qc_inspector, payroll_admin, hr_admin, or logistics',
  }),
});

export const AdminDeactivateSchema = z.object({
  action: z.literal('deactivate'),
  user_id: z.string().uuid('user_id must be a valid UUID'),
});

export const AdminReactivateSchema = z.object({
  action: z.literal('reactivate'),
  user_id: z.string().uuid('user_id must be a valid UUID'),
});

export const AdminReset2faSchema = z.object({
  action: z.literal('reset_2fa'),
  user_id: z.string().uuid('user_id must be a valid UUID'),
});

export const AdminInputSchema = z.discriminatedUnion('action', [
  AdminUpdateRoleSchema,
  AdminDeactivateSchema,
  AdminReactivateSchema,
  AdminReset2faSchema,
]);

// Compliance Check
export const ComplianceCheckSchema = z.object({
  orchard_id: z.string().uuid('orchard_id must be a valid UUID'),
  picker_ids: z.array(z.string().uuid()).min(1, 'At least one picker_id required').max(100),
});

// Timesheet Approval
export const TimesheetApprovalSchema = z.object({
  attendance_id: z.string().uuid('attendance_id must be a valid UUID'),
  // Aprobar (por defecto) o rechazar; el motivo solo cuenta al rechazar
  decision: z.enum(['approve', 'reject']).default('approve'),
  reason: z.string().trim().max(500).optional(),
  // Se ignora: quien aprueba es siempre quien llama. La pantalla de Nómina
  // manda 'current_user' (no es un UUID) y antes toda aprobación daba 400.
  verified_by: z.string().optional(),
  current_updated_at: z.string().datetime({ offset: true }).optional(),
}).superRefine((v, ctx) => {
  // Rechazar vuelve la hoja a quien la corrige: sin motivo no sabe qué cambiar (B10)
  if (v.decision === 'reject' && (!v.reason || v.reason.length < 3 || v.reason.length > 200)) {
    ctx.addIssue({ code: 'custom', path: ['reason'], message: 'A rejection needs a reason of 3 to 200 characters' });
  }
});

// Audit Log Submission
/** Aprobación en lote (Nómina, «Aprobar todas»): hasta 500 hojas por llamada */
export const TimesheetBatchApprovalSchema = z.object({
  items: z.array(z.object({
    attendance_id: z.string().uuid('attendance_id must be a valid UUID'),
    current_updated_at: z.string().datetime({ offset: true }).optional(),
  })).min(1).max(500),
});

export const AuditLogEntrySchema = z.object({
  event_type: z.string().min(1),
  severity: z.enum(['info', 'warning', 'error', 'critical']),
  action: z.string().min(1),
  // Quién y cuándo los pone el servidor; un dato opcional raro se deja fuera: no tira el lote
  user_id: z.unknown().optional(),
  user_email: z.unknown().optional(),
  orchard_id: z.string().uuid().optional().catch(undefined),
  entity_type: z.string().optional().catch(undefined),
  entity_id: z.string().optional().catch(undefined),
  details: z.record(z.string(), z.unknown()).optional().catch(undefined),
  created_at: z.unknown().optional(),
});

export const AuditLogBatchSchema = z.object({
  entries: z.array(AuditLogEntrySchema).min(1).max(100),
});

// Re-export types
export type PayrollInput = z.infer<typeof PayrollInputSchema>;
export type AnomalyInput = z.infer<typeof AnomalyInputSchema>;
export type AttendanceInput = z.infer<typeof AttendanceInputSchema>;
export type BucketRecordInput = z.infer<typeof BucketRecordSchema>;
export type AdminInput = z.infer<typeof AdminInputSchema>;
export type ComplianceCheckInput = z.infer<typeof ComplianceCheckSchema>;
export type TimesheetApprovalInput = z.infer<typeof TimesheetApprovalSchema>;
export type AuditLogBatchInput = z.infer<typeof AuditLogBatchSchema>;
