/**
 * Elementos que deben llegar en orden: el alta de una persona y después sus
 * fichajes (entrada → descanso → salida). Si uno no se pudo enviar, los
 * siguientes del grupo esperan a la próxima pasada. Sin el alta en el grupo, la
 * entrada de alguien añadido sin red llegaba antes que la persona y se perdía.
 * Igual con un bin (alta y después su estado) y con una solicitud de transporte.
 */
import type { QueuedSyncItem } from '../db';

export const personGroup = (pickerId: string): string => `PERSON:${pickerId}`;

export function orderGroupOf(item: QueuedSyncItem): string | null {
  const payload = item.payload as { id?: unknown; picker_id?: unknown; bin_id?: unknown; requestId?: unknown };
  const record = item.type === 'BIN' ? payload.bin_id : item.type === 'TRANSPORT' ? payload.requestId ?? payload.id : null;
  if (typeof record === 'string') return `${item.type}:${record}`;
  // En el alta, picker_id es el distintivo; quien ficha se identifica por el id
  const person = item.type === 'PICKER' ? payload.id : item.type === 'ATTENDANCE' ? payload.picker_id : null;
  return typeof person === 'string' ? personGroup(person) : null;
}
