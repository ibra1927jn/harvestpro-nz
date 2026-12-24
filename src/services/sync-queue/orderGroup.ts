/**
 * Elementos que deben llegar en orden: el alta de una persona y después sus
 * fichajes (entrada → descanso → salida). Si uno no se pudo enviar, los
 * siguientes del grupo esperan a la próxima pasada. Sin el alta en el grupo, la
 * entrada de alguien añadido sin red llegaba antes que la persona y se perdía.
 */
import type { QueuedSyncItem } from '../db';

export const personGroup = (pickerId: string): string => `PERSON:${pickerId}`;

export function orderGroupOf(item: QueuedSyncItem): string | null {
  const payload = item.payload as { id?: unknown; picker_id?: unknown };
  // En el alta, picker_id es el distintivo; quien ficha se identifica por el id
  const person = item.type === 'PICKER' ? payload.id : item.type === 'ATTENDANCE' ? payload.picker_id : null;
  return typeof person === 'string' ? personGroup(person) : null;
}
