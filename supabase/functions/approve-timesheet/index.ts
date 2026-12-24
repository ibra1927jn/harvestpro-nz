import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import {
    handlePreflight,
    requireRole,
    errorResponse,
    jsonResponse,
    checkRateLimit,
    AuthError,
    TimesheetApprovalSchema,
    TimesheetBatchApprovalSchema,
} from '../_shared/security.ts'
import { writeAudit } from '../_shared/audit.ts'
import { lockedPeriodError } from '../_shared/attendance-access.ts'
import { type DbError, dbFailure } from '../_shared/errors.ts'

/**
 * approve-timesheet — aprobar o rechazar una hoja de horas (con bloqueo optimista)
 *
 * - Pueden: admin y payroll_admin (cualquier huerto: la nómina es de la
 *   empresa) y manager (su huerto). Lo decide public.review_timesheet en la BD.
 * - Quien aprueba / rechaza es SIEMPRE quien llama (el verified_by del cuerpo
 *   no cuenta).
 * - Semana de pago cerrada: no se cambia nada (409).
 * - Turno sin salida: no se aprueba (409 SHIFT_OPEN); turno de más de 14 h
 *   sin corregir tampoco (409 LONG_SHIFT, trigger de la BD); rechazar pide
 *   motivo de 3 a 200 caracteres.
 * - Solo se decide sobre la versión que se vio (current_updated_at): si alguien
 *   corrigió la hoja mientras tanto no cambia nada. Lo comprueba la BD con la
 *   fila bloqueada, hoja a hoja también en un lote.
 * - Cada decisión queda en audit_logs.
 */

/** Alguien cambió la hoja después de cargarla (PT409 de review_timesheet) */
const isChanged = (error: DbError) => Boolean(error.message?.includes('TIMESHEET_CHANGED'))

/** Error de review_timesheet → motivo para quien revisa, igual sola que en un lote */
function reviewFailure(error: DbError, decision: 'approve' | 'reject'): Error {
    const message = error.message ?? ''
    if (isChanged(error)) return new Error('Timesheet has been modified since you loaded it. Please refresh and try again.')
    if (error.code === '42501') return new AuthError(message, 403)
    if (message.includes('SHIFT_OPEN')) {
        return new AuthError('SHIFT_OPEN: this shift has no check-out yet and cannot be approved', 409)
    }
    if (message.includes('LONG_SHIFT')) {
        return new AuthError('LONG_SHIFT: this shift is longer than 14 hours and has not been corrected. Fix the check-out time in Timesheet before approving it.', 409)
    }
    if (message.includes('REJECTION_REASON')) {
        return new AuthError('REJECTION_REASON: a rejection needs a reason of 3 to 200 characters', 400)
    }
    return lockedPeriodError(message) ?? dbFailure(`Failed to ${decision} timesheet`, error)
}

serve(async (req) => {
    const preflight = handlePreflight(req)
    if (preflight) return preflight

    const origin = req.headers.get('Origin')

    try {
        const { user, supabase } = await requireRole(req, ['admin', 'manager', 'payroll_admin'])
        checkRateLimit(user.id)

        const body = await req.json()

        // ── Lote: «Aprobar todas» en Nómina ───────────────────────────
        // Una llamada por huerto y día en vez de una por persona (con 250
        // personas eran 250 clics y 250 llamadas al día; prueba de carga
        // 2026-10-21). Cada hoja pasa por review_timesheet igual que sola
        // (permisos, semana cerrada) y deja su línea en audit_logs.
        if (Array.isArray(body?.items)) {
            const { items } = TimesheetBatchApprovalSchema.parse(body)
            const results: { attendance_id: string; status: 'approved' | 'conflict' | 'error'; updated_at?: string; reason?: string }[] = []
            const auditRows: Record<string, unknown>[] = []
            const now = new Date().toISOString()
            for (const item of items) {
                const { data: rows, error } = await supabase.rpc('review_timesheet', {
                    p_attendance_id: item.attendance_id,
                    p_decision: 'approve',
                    p_reason: null,
                    p_expected_updated_at: item.current_updated_at ?? null,
                })
                if (error && isChanged(error)) {
                    results.push({ attendance_id: item.attendance_id, status: 'conflict', reason: 'MODIFIED_SINCE_LOADED' })
                    continue
                }
                const updated = (rows as { id: string; updated_at: string }[] | null)?.[0]
                if (error || !updated) {
                    results.push({ attendance_id: item.attendance_id, status: 'error', reason: error ? reviewFailure(error, 'approve').message : 'no row returned' })
                    continue
                }
                results.push({ attendance_id: item.attendance_id, status: 'approved', updated_at: updated.updated_at })
                auditRows.push({
                    action: 'CUSTOM',
                    table_name: 'daily_attendance',
                    record_id: item.attendance_id,
                    user_id: user.id,
                    new_values: { event: 'timesheet_approved', verified_by: user.id, batch: true },
                    created_at: now,
                })
            }
            if (auditRows.length) {
                const { error: auditErr } = await supabase.from('audit_logs').insert(auditRows)
                if (auditErr) throw dbFailure('Reviews applied but audit trail failed', auditErr)
            }
            const approved = results.filter(r => r.status === 'approved').length
            console.info(`[approve-timesheet] batch: ${approved}/${items.length} approved by ${user.id}`)
            return jsonResponse({ success: true, approved, results }, origin)
        }

        const { attendance_id, current_updated_at, decision, reason } = TimesheetApprovalSchema.parse(body)

        // ── Aprobar / rechazar (reglas en la BD) ─────
        const { data: rows, error: reviewErr } = await supabase.rpc('review_timesheet', {
            p_attendance_id: attendance_id,
            p_decision: decision,
            p_reason: decision === 'reject' ? (reason ?? null) : null,
            p_expected_updated_at: current_updated_at ?? null,
        })
        if (reviewErr) throw reviewFailure(reviewErr, decision)
        const updated = (rows as { id: string; picker_id: string; verified_by: string | null; rejected_by: string | null; updated_at: string }[] | null)?.[0]
        if (!updated) throw new Error(`Failed to ${decision} timesheet: no row returned`)

        // ── Audit Trail — must succeed for compliance ──
        const { error: auditErr } = await writeAudit(supabase, {
            action: decision === 'approve' ? 'timesheet_approved' : 'timesheet_rejected',
            table: 'daily_attendance',
            recordId: attendance_id,
            userId: user.id,
            newValues: decision === 'approve' ? { verified_by: user.id } : { rejected_by: user.id },
            ...(decision === 'reject' && reason ? { reason } : {}),
        })

        if (auditErr) throw dbFailure('Review applied but audit trail failed', auditErr)

        console.info(`[approve-timesheet] ${decision}: id=${attendance_id}, by=${user.id}`)

        return jsonResponse({
            success: true,
            decision,
            attendance_id: updated.id,
            picker_id: updated.picker_id,
            verified_by: updated.verified_by,
            rejected_by: updated.rejected_by,
            updated_at: updated.updated_at,
        }, origin)

    } catch (error) {
        return errorResponse(error, origin, 'approve-timesheet')
    }
})
