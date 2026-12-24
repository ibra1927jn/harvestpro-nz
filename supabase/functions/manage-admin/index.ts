import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import {
    AuthError,
    handlePreflight,
    requireRole,
    errorResponse,
    jsonResponse,
    checkRateLimit,
    AdminInputSchema,
} from '../_shared/security.ts'
import { writeAudit } from '../_shared/audit.ts'
import { dbFailure } from '../_shared/errors.ts'

/**
 * manage-admin — Server-side admin user management
 *
 * Actions:
 * - update_role:  Change a user's role
 * - deactivate:   Soft-delete a user
 * - reactivate:   Restore a user
 * - reset_2fa:    Remove a person's authenticator (lost phone) and close their sessions
 *
 * Security: OWNER ONLY — prevents privilege escalation
 *
 * Baja / alta en Auth: el trigger trg_sync_auth_ban_with_active (migración
 * 20261023010000) banea la cuenta en GoTrue y borra sus sesiones al poner
 * is_active = false, y quita el ban al reactivarla. Se hace en la BD y no aquí
 * porque RRHH (y otras vías) cambian is_active sin pasar por esta función.
 */
/** Sin filas cambiadas: el usuario no existe (antes se respondía success y se auditaba) */
function requireChanged(rows: unknown[] | null): void {
    if (!rows || rows.length === 0) throw new AuthError('User not found', 404)
}

serve(async (req) => {
    const preflight = handlePreflight(req)
    if (preflight) return preflight

    const origin = req.headers.get('Origin')

    try {
        const { user, supabase } = await requireRole(req, ['admin'])
        checkRateLimit(user.id, { maxRequests: 30, windowMs: 60_000 }) // Lower limit for admin ops

        const body = await req.json()
        const input = AdminInputSchema.parse(body)

        // Prevent self-modification
        if (input.user_id === user.id) {
            throw new Error('Cannot modify your own account via this endpoint')
        }

        // ── UPDATE ROLE ──────────────────────────────
        if (input.action === 'update_role') {
            const { user_id, new_role } = input

            const { data: changed, error: updateErr } = await supabase
                .from('users')
                .update({
                    role: new_role,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', user_id)
                .select('id')

            if (updateErr) throw dbFailure('Failed to update role', updateErr)
            requireChanged(changed)

            // Audit trail
            const { error: auditErr_user_role_changed } = await writeAudit(supabase, {
                action: 'user_role_changed',
                table: 'users',
                recordId: user_id,
                userId: user.id,
                newValues: { role: new_role },
            })
            if (auditErr_user_role_changed) console.error(`[manage-admin] Audit failed: ${auditErr_user_role_changed.message}`)

            console.info(`[manage-admin] Role updated: user=${user_id}, role=${new_role}, by=${user.id}`)

            return jsonResponse({ success: true, user_id, new_role }, origin)
        }

        // ── DEACTIVATE ───────────────────────────────
        if (input.action === 'deactivate') {
            const { user_id } = input

            const { data: changed, error: deactErr } = await supabase
                .from('users')
                .update({
                    is_active: false,
                    deactivated_at: new Date().toISOString(),
                    deactivated_by: user.id,
                })
                .eq('id', user_id)
                .select('id')

            if (deactErr) throw dbFailure('Failed to deactivate user', deactErr)
            requireChanged(changed)

            // Audit trail
            const { error: auditErr_user_deactivated } = await writeAudit(supabase, {
                action: 'user_deactivated',
                table: 'users',
                recordId: user_id,
                userId: user.id,
            })
            if (auditErr_user_deactivated) console.error(`[manage-admin] Audit failed: ${auditErr_user_deactivated.message}`)

            console.info(`[manage-admin] User deactivated: user=${user_id}, by=${user.id}`)

            return jsonResponse({ success: true, user_id, is_active: false }, origin)
        }

        // ── REACTIVATE ───────────────────────────────
        if (input.action === 'reactivate') {
            const { user_id } = input

            const { data: changed, error: reactErr } = await supabase
                .from('users')
                .update({
                    is_active: true,
                    deactivated_at: null,
                    deactivated_by: null,
                    reactivated_at: new Date().toISOString(),
                    reactivated_by: user.id,
                })
                .eq('id', user_id)
                .select('id')

            if (reactErr) throw dbFailure('Failed to reactivate user', reactErr)
            requireChanged(changed)

            // Audit trail
            const { error: auditErr_user_reactivated } = await writeAudit(supabase, {
                action: 'user_reactivated',
                table: 'users',
                recordId: user_id,
                userId: user.id,
            })
            if (auditErr_user_reactivated) console.error(`[manage-admin] Audit failed: ${auditErr_user_reactivated.message}`)

            console.info(`[manage-admin] User reactivated: user=${user_id}, by=${user.id}`)

            return jsonResponse({ success: true, user_id, is_active: true }, origin)
        }

        // ── RESET 2FA ────────────────────────────────
        if (input.action === 'reset_2fa') {
            const { user_id } = input

            // Factores, sesiones y auditoría en una sola transacción, con la sesión de
            // quien llama: la función vuelve a exigir admin, aal2 y que no sea uno mismo
            const { data: removed, error: resetErr } = await supabase.rpc('admin_reset_2fa', { p_user_id: user_id })
            if (resetErr?.code === 'P0002') throw new AuthError('User not found', 404)
            if (resetErr?.code === '42501') throw new AuthError('Two-factor authentication required: verify your 2FA code and try again', 403)
            if (resetErr) throw dbFailure('Failed to reset 2FA', resetErr)

            console.info(`[manage-admin] 2FA reset: user=${user_id}, factors=${removed}, by=${user.id}`)

            return jsonResponse({ success: true, user_id, factors_removed: removed }, origin)
        }

        throw new Error('Unknown action')

    } catch (error) {
        return errorResponse(error, origin, 'manage-admin')
    }
})
