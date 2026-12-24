import { pickerCrudRepository } from '@/repositories/picker-crud.repository';
import { SyncRejectedError } from '../sync-queue/rejectedError';
import type { PickerPayload } from './types';

const UNIQUE_VIOLATION = '23505';

/**
 * Procesa items de sync tipo PICKER — crea o actualiza pickers en Supabase.
 *
 * La persona se reconoce solo por su id. Antes valía también el distintivo
 * (picker_id): dar de alta sin red a alguien con un distintivo ya usado le
 * cambiaba el nombre y el equipo a la persona que lo tenía, y sus cubetas y
 * horas pasaban a la nueva.
 */
export async function processPicker(payload: PickerPayload): Promise<void> {
  const { id, picker_id, name, orchard_id, status, role, team_leader_id, harness_id } = payload;

  if (await pickerCrudRepository.existsById(id)) {
    const updates: Record<string, unknown> = { name, orchard_id };
    if (status !== undefined) updates.status = status;
    if (role !== undefined) updates.role = role;
    if (team_leader_id !== undefined) updates.team_leader_id = team_leader_id;
    if (harness_id !== undefined) updates.harness_number = harness_id || null;
    await pickerCrudRepository.updateById(id, updates);
    return;
  }

  try {
    await pickerCrudRepository.insert({
      id,
      picker_id,
      name,
      orchard_id,
      status: status || 'active',
      role: role || 'picker',
      team_leader_id: team_leader_id || null,
      harness_number: harness_id || null,
    });
  } catch (e) {
    const { code, message } = (e ?? {}) as { code?: string; message?: string };
    if (code !== UNIQUE_VIOLATION) throw e;
    // El alta ya había llegado en un envío anterior (y esta cuenta no la ve)
    if (message?.includes('pickers_pkey')) return;
    // Reintentar no lo arregla: a fallidos ya, con el motivo claro
    throw new SyncRejectedError(`BADGE_TAKEN: ID ${picker_id} is already used by another person (${name} was not added)`);
  }
}
