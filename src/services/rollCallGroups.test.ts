import { describe, expect, it } from 'vitest';
import { groupRollCall } from './rollCallGroups';

const person = (id: string, over: object = {}) => ({ id, picker_id: id, name: id, status: 'active' as const, role: 'picker', orchard_id: 'o1', isPresent: false, ...over });

describe('groups of the roll call of an orchard', () => {
  it('leaders and runners, people without a team, lent people and then each team, everybody once', () => {
    const people = [
      person('Zoe', { team_leader_id: 'tlB' }), person('Ana', { team_leader_id: 'tlB', isPresent: true }), person('Carl', { team_leader_id: 'tlA' }),
      person('tlB', { role: 'team_leader', name: 'Bea' }), person('tlA', { role: 'team_leader', name: 'Adam', isPresent: true }),
      person('rb', { role: 'bucket_runner', name: 'Rob' }), person('Solo'), person('Lent', { orchard_id: 'o2', team_leader_id: 'tlC', isPresent: true }),
      // Su jefe ya no está en este huerto: no hay equipo donde buscarla
      person('Orphan', { team_leader_id: 'gone' }),
    ];
    const groups = groupRollCall(people, 'o1');
    expect(groups.map(g => [g.kind, g.leader?.name, g.people.map(p => p.name), g.present])).toEqual([
      ['leads', undefined, ['Adam', 'Bea', 'Rob'], 1],
      ['no_team', undefined, ['Orphan', 'Solo'], 0],
      ['elsewhere', undefined, ['Lent'], 1],
      ['team', 'Adam', ['Carl'], 0],
      ['team', 'Bea', ['Ana', 'Zoe'], 1],
    ]);
    expect(groups.flatMap(g => g.people)).toHaveLength(people.length);
  });

  it('leaves out the groups with nobody', () => {
    expect(groupRollCall([person('Solo')], 'o1').map(g => g.kind)).toEqual(['no_team']);
  });
});
