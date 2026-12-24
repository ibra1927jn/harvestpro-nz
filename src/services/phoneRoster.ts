/**
 * El equipo y sus fichajes de hoy que ya están en el móvil (el store, que se carga al
 * abrir la app). El pase de lista los usa mientras no puede leer los suyos: si la señal
 * se iba antes de abrirlo, decía «No crew found» y no se podía fichar a nadie.
 */
import type { AttendanceRecord, Picker } from '@/types';
import { dateInNZST, todayNZST } from '@/utils/nzst';

/** El equipo de este jefe, como lo devuelve el servidor: sin archivados ni él mismo */
export function rosterOnPhone(crew: ReadonlyArray<Picker>, leaderId: string | undefined): Picker[] {
  if (!leaderId) return [];
  return crew.filter(p => p.team_leader_id === leaderId && p.id !== leaderId && (p.status as string) !== 'archived');
}

/** Los tramos de hoy; null si lo que hay en el móvil es de otro día (no se sabe quién está) */
export function attendanceOnPhone(crew: ReadonlyArray<Picker>, lastSyncAt: string | null | undefined): AttendanceRecord[] | null {
  if (!lastSyncAt || dateInNZST(lastSyncAt) !== todayNZST()) return null;
  return crew.flatMap(p => (p.shifts ?? []).map(s => ({
    ...s,
    picker_id: p.id,
    orchard_id: s.orchard_id ?? undefined,
    status: 'present' as const,
    check_in: s.check_in ?? undefined,
    check_out: s.check_out ?? undefined,
  })));
}
