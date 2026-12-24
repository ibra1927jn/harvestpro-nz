import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import {
    handlePreflight,
    requireRole,
    errorResponse,
    jsonResponse,
    checkRateLimit,
    AuditLogBatchSchema,
} from '../_shared/security.ts'
import { dbFailure } from '../_shared/errors.ts'

/** Lo que se guarda como mucho de los detalles de un evento (caracteres) */
const MAX_DETAILS = 20_000

/** Texto que la BD admite: sin el carácter nulo ni medio emoji cortado, y con tope */
const clean = (text: string, max = 200): string =>
    new TextDecoder().decode(new TextEncoder().encode(text.slice(0, max))).replaceAll('\u0000', '')

/** Detalles que la BD admite. Uno malo tiraba el lote entero, y el móvil lo reenvía siempre. */
function cleanDetails(details: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
    if (!details) return undefined
    // En JSON, el nulo y el medio emoji salen como \uXXXX (también en los nombres de los campos)
    const text = JSON.stringify(details).replace(/\\\\|\\u(?:0000|d[89a-f]..)/g, m =>
        m === '\\\\' ? m : m === '\\u0000' ? '' : '\ufffd')
    return text.length > MAX_DETAILS ? { truncated: true, text: clean(text, MAX_DETAILS) } : JSON.parse(text)
}

/**
 * submit-audit-log — Server-side audit log ingestion
 *
 * Why server-side:
 * - Prevents client-side forgery of audit entries
 * - Adds server-verified timestamp and IP address
 * - Prevents suppression of audit logs
 *
 * Security: any active user can submit logs (for their own actions)
 */
serve(async (req) => {
    const preflight = handlePreflight(req)
    if (preflight) return preflight

    const origin = req.headers.get('Origin')

    try {
        // ── Auth (cualquier rol, cuenta activa) ──────
        // requireRole lee rol y estado de public.users: una cuenta desactivada
        // ya no puede escribir en la auditoría (antes bastaba un JWT válido).
        const { user, supabase } = await requireRole(req, [
            'admin', 'manager', 'team_leader', 'runner', 'qc_inspector', 'payroll_admin', 'hr_admin', 'logistics',
        ])

        checkRateLimit(user.id, { maxRequests: 100, windowMs: 60_000 })

        const body = await req.json()
        const { entries } = AuditLogBatchSchema.parse(body)

        // ── Server-side enrichment ───────────────────
        const serverTimestamp = new Date().toISOString()
        // Primera IP de x-forwarded-for; la columna es inet, así que sin IP válida va null
        const rawIp = (req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || '').split(',')[0].trim()
        const clientIp = /^[0-9a-fA-F:.]+$/.test(rawIp) ? rawIp : null
        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

        // Columnas reales de audit_logs: lo que no tiene columna propia va en new_values
        const enrichedEntries = entries.map(entry => ({
            // action: CHECK INSERT/UPDATE/DELETE/CUSTOM → el evento va en new_values.event
            action: ['INSERT', 'UPDATE', 'DELETE'].includes(entry.action) ? entry.action : 'CUSTOM',
            table_name: clean(entry.entity_type || entry.event_type || 'app'),
            record_id: entry.entity_id && UUID_RE.test(entry.entity_id) ? entry.entity_id : null,
            // Siempre quien envía: la BD rechaza entradas en nombre de otro
            user_id: user.id,
            user_email: user.email,
            new_values: {
                event: clean(entry.action),
                event_type: clean(entry.event_type),
                severity: entry.severity,
                orchard_id: entry.orchard_id,
                entity_id: entry.entity_id && clean(entry.entity_id),
                details: cleanDetails(entry.details),
            },
            ip_address: clientIp,
            // Use server timestamp, ignore client timestamp to prevent forgery
            created_at: serverTimestamp,
        }))

        // ── Batch insert ─────────────────────────────
        const { error: insertErr } = await supabase
            .from('audit_logs')
            .insert(enrichedEntries)

        if (insertErr) {
            console.error('[submit-audit-log] Insert error:', insertErr)
            throw dbFailure('Failed to insert audit logs', insertErr)
        }

        console.info(`[submit-audit-log] Ingested ${entries.length} entries from user=${user.id}`)

        return jsonResponse({
            success: true,
            count: entries.length,
        }, origin)

    } catch (error) {
        return errorResponse(error, origin, 'submit-audit-log')
    }
})
