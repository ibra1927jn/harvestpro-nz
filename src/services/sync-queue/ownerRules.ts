/**
 * De quién es lo que espera en un móvil compartido y con qué cuenta puede salir.
 * Solo reglas, sin servidor: también las usan las pantallas.
 */

/** ¿Es de otra persona? Espera en el móvil hasta que vuelva a entrar */
export function isHeldForOwner(item: { owner_id?: string }, userId: string | null | undefined): boolean {
  return userId !== undefined && !!item.owner_id && item.owner_id !== userId;
}

const ACCOUNT_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Quién escaneó una cubeta guardada. Sin apuntar ('unknown', versiones anteriores) o ilegible
 * (el móvil perdió su clave) es de quien lo use: con un autor que no es una cuenta, el
 * servidor rechaza la cubeta entera.
 */
export const scannerOf = ({ scanned_by }: { scanned_by?: string }): string | undefined =>
  scanned_by && ACCOUNT_ID.test(scanned_by) ? scanned_by : undefined;

/** Los roles que guardan cubetas, como en record-bucket y en la política de bucket_records */
const SCAN_ROLES: ReadonlySet<string> = new Set(['admin', 'manager', 'team_leader', 'runner']);

/**
 * ¿Tiene que esperar esta cubeta a que vuelva quien la escaneó? Casi nunca: sale con la
 * cuenta de quien esté dentro y a nombre de quien la escaneó, porque de ella depende la paga
 * de quien recoge y el día se cierra esa noche. Solo espera si esta cuenta no puede enviarla
 * (otro huerto, un rol que no escanea): el servidor la daría por rechazada.
 */
export function isScanHeld(
  scan: { scanned_by?: string; orchard_id: string },
  me: { id?: string; role?: string | null; orchard_id?: string | null } | null | undefined
): boolean {
  if (!isHeldForOwner({ owner_id: scannerOf(scan) }, me?.id)) return false;
  return me?.role !== 'admin' && !(SCAN_ROLES.has(me?.role ?? '') && me?.orchard_id === scan.orchard_id);
}

/** De estas cubetas, las que no han subido y tienen que esperar a otra persona */
export const heldScans = <T extends { synced: boolean; failed?: boolean; scanned_by?: string; orchard_id: string }>(
  buckets: T[],
  me: Parameters<typeof isScanHeld>[1]
): T[] => buckets.filter(b => !b.synced && !b.failed && isScanHeld(b, me));
