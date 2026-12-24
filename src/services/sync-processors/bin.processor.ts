import { binRepository } from '@/repositories/bin.repository';
import type { BinPayload } from './types';

/**
 * Procesa items de sync tipo BIN (runner sin cobertura):
 * - register: alta del bin escaneado con el id generado en el móvil; si un
 *   intento anterior ya llegó (23505 en la clave), no es un error.
 * - status: cambio de estado con la hora del móvil; si el bin cambió después
 *   (otra persona, mientras este móvil no tenía cobertura), se queda como está.
 *
 * La validación del payload la hace el despachador (BinPayloadSchema, cargado
 * con import()): no importar zod aquí, este módulo va en el bundle inicial.
 */
export async function processBin(payload: BinPayload): Promise<void> {
  if (payload.action === 'register') {
    try {
      await binRepository.insert({
        id: payload.bin_id,
        orchard_id: payload.orchard_id as string,
        bin_code: payload.bin_code as string,
        status: payload.status ?? 'partial',
        ...(payload.at ? { status_at: payload.at } : {}),
      });
    } catch (e) {
      // El id sale de la pegatina: duplicado = ya dado de alta (en otro intento o
      // desde otro móvil). Si Logística lo había dado de baja, vuelve a usarse.
      if ((e as { code?: string })?.code !== '23505') throw e;
      await binRepository.reviveRetired(payload.bin_id, payload.status ?? 'partial', payload.at);
    }
    return;
  }
  await binRepository.updateStatus(payload.bin_id, payload.status as string, payload.filled_at ?? null, payload.at);
}
