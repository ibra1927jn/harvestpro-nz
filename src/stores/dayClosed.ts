/**
 * ¿Está cerrado el día de HOY? Lo guardado puede ser de ayer (app abierta de un
 * día para otro, o primera hora sin cobertura) y no debe bloquear los escaneos.
 * Sin fecha (guardado por una versión anterior) vale como estaba.
 */
import { todayNZST } from '@/utils/nzst';

export function isDayClosed(s: { dayClosed: boolean; dayClosedOn?: string | null }): boolean {
  return s.dayClosed && (!s.dayClosedOn || s.dayClosedOn === todayNZST());
}
