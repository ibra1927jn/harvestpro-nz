/**
 * Alta de la empresa (provision-orchard): el registro es público y sin sesión,
 * así que solo puede crear la PRIMERA empresa de la instalación.
 */
import { writeAudit } from './audit.ts'
import { dbFailure } from './errors.ts'

// deno-lint-ignore no-explicit-any
type Db = { from: (table: string) => any }

/**
 * ¿Está ya montada? Sí si existe CUALQUIER huerto (también archivado) o alguna
 * cuenta de admin (también de baja). Contar solo los huertos activos volvía a
 * abrir el registro al archivar el último: quien llamara se creaba un admin.
 */
export async function isInstallationSetUp(db: Db): Promise<boolean> {
    const [orchards, admins] = await Promise.all([
        db.from('orchards').select('id', { count: 'exact', head: true }),
        db.from('users').select('id', { count: 'exact', head: true }).eq('role', 'admin'),
    ])
    const error = orchards.error ?? admins.error
    if (error) throw dbFailure('Installation check failed', error)
    return (orchards.count ?? 0) > 0 || (admins.count ?? 0) > 0
}

/** Deja en audit_logs quién creó la empresa; si falla no se deshace el alta, pero se ve en el log */
export async function auditProvisioning(
    db: Db,
    created: { orchardId: string; orchardName: string; userId: string },
): Promise<void> {
    const { error } = await writeAudit(db, {
        action: 'orchard_provisioned',
        table: 'orchards',
        recordId: created.orchardId,
        userId: created.userId,
        newValues: { orchard_name: created.orchardName, source: 'self-signup' },
    })
    if (error) console.error(`[provision-orchard] Audit failed: ${error.message}`)
}
