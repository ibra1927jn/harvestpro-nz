/**
 * El equipo y sus fichajes de hoy que ya están en el móvil (el store, que se carga al
 * abrir la app). El pase de lista los usa mientras no puede leer los suyos: si la señal
 * se iba antes de abrirlo, decía «No crew found» y no se podía fichar a nadie.
 */
import type { AttendanceRecord, Picker } from '@/types';
import { dateInNZST } from '@/utils/nzst';
import { belongsToOrchard, isStaff } from './harvestMetrics/roster';

/** El equipo de este jefe, como lo devuelve el servidor: sin archivados ni él mismo */
export function rosterOnPhone(crew: ReadonlyArray<Picker>, leaderId: string | undefined): Picker[] {
  if (!leaderId) return [];
  return crew.filter(p => p.team_leader_id === leaderId && p.id !== leaderId && (p.status as string) !== 'archived');
}

/** Un fichaje del día con la persona, como lo devuelve el servidor */
type ShiftWithPerson = AttendanceRecord & { picker?: Pick<Partial<Picker>, 'name' | 'role'> & { team_leader_id?: string | null } | null };

/**
 * El huerto entero (manager): toda su plantilla, con equipo o sin él, jefes y corredores, y
 * además quien tiene turno aquí hoy: prestado de otro huerto, o que ya no trabaja aquí (alguien
 * tiene que poder ficharle la salida). Nadie se ficha a sí mismo: quien mira no sale.
 */
export function orchardOnPhone(crew: ReadonlyArray<Picker>, orchardId: string, selfId: string, shifts: ReadonlyArray<ShiftWithPerson>): Picker[] {
  const people = crew.filter(p => isStaff(p) && belongsToOrchard(p, orchardId));
  const listed = new Set(people.map(p => p.id));
  for (const { picker_id: id, picker, orchard_id } of shifts) {
    // Lo que espera en la cola puede ser del huerto de antes
    if (listed.has(id) || (orchard_id && orchard_id !== orchardId)) continue;
    listed.add(id);
    people.push(crew.find(p => p.id === id) ?? {
      id, picker_id: '', name: picker?.name ?? '', role: picker?.role, team_leader_id: picker?.team_leader_id ?? undefined, status: 'archived',
      avatar: '', current_row: 0, total_buckets_today: 0, hours: 0, safety_verified: false, qcStatus: [],
    });
  }
  return people.filter(p => p.id !== selfId);
}

/** Sus tramos, con el día de cada uno: el pase de lista descarta los que no son de hoy */
export function attendanceOnPhone(crew: ReadonlyArray<Picker>): AttendanceRecord[] {
  return crew.flatMap(p => (p.shifts ?? []).map(s => ({
    ...s,
    picker_id: p.id,
    orchard_id: s.orchard_id ?? undefined,
    status: 'present' as const,
    date: s.check_in ? dateInNZST(s.check_in) : undefined,
    check_in: s.check_in ?? undefined,
    check_out: s.check_out ?? undefined,
  })));
}
