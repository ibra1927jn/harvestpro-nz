/**
 * El pase de lista del huerto entero, por grupos: con 120 personas una lista seguida no se
 * maneja. Primero quien no sale en el pase de lista de ningún jefe de equipo.
 */
import type { Picker } from '@/types';
import { belongsToOrchard } from './harvestMetrics/roster';

type Person = Pick<Picker, 'id' | 'name' | 'orchard_id' | 'role' | 'team_leader_id'> & { isPresent: boolean };

export interface RollCallGroup<T> {
  id: string;
  /** leads: jefes y corredores; no_team: sin equipo aquí; elsewhere: de otro huerto */
  kind: 'leads' | 'no_team' | 'elsewhere' | 'team';
  leader?: T;
  people: T[];
  present: number;
}

const isLead = (p: Pick<Picker, 'role'>) => !!p.role && p.role !== 'picker';
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

export function groupRollCall<T extends Person>(everybody: ReadonlyArray<T>, orchardId: string): RollCallGroup<T>[] {
  const people = [...everybody].sort(byName);
  const here = people.filter(p => belongsToOrchard(p, orchardId));
  const leaders = here.filter(p => p.role === 'team_leader');
  const pickers = here.filter(p => !isLead(p));
  const group = (kind: RollCallGroup<T>['kind'], list: T[], leader?: T): RollCallGroup<T> =>
    ({ id: leader?.id ?? kind, kind, leader, people: list, present: list.filter(p => p.isPresent).length });
  return [
    group('leads', [...leaders, ...here.filter(p => isLead(p) && p.role !== 'team_leader')]),
    group('no_team', pickers.filter(p => !leaders.some(l => l.id === p.team_leader_id))),
    group('elsewhere', people.filter(p => !belongsToOrchard(p, orchardId))),
    ...leaders.map(l => group('team', pickers.filter(p => p.team_leader_id === l.id), l)),
  ].filter(g => g.people.length > 0);
}
