/**
 * Desvincular a alguien con la lista de Equipos abierta desde antes (o desde la
 * cola del móvil): quien ya trabaja en otro huerto no se toca. Antes se quedaba
 * sin huerto y archivado en mitad del día.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FakeTables } from '@/test/fakeTables';
import { supabase } from '../supabase';
import { userService } from '../user.service';
import { processUnlink } from '../sync-processors/unlink.processor';
import { SyncRejectedError } from '../sync-queue/rejectedError';
import { isRefusedForOrchard } from '../sync-queue/queueOwner';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { PersonElsewhereError } from '@/utils/personElsewhereError';

let db: FakeTables;
beforeEach(() => {
  vi.restoreAllMocks();
  db = new FakeTables({
    users: [
      { id: 'here', orchard_id: 'o1' },
      { id: 'moved', orchard_id: 'o2' },
    ],
    pickers: [
      { id: 'here', orchard_id: 'o1', status: 'active' },
      { id: 'moved', orchard_id: 'o2', status: 'active' },
      { id: 'no-account', orchard_id: 'o1', status: 'active' },
    ],
    daily_attendance: [],
  });
  vi.spyOn(supabase, 'from').mockImplementation(((t: string) => db.from(t)) as never);
});
const row = (table: string, id: string) => db.tables[table].find(r => r.id === id);

// Vincular a la persona equivocada le abría un turno que no trabajó: al día siguiente, sin
// salida, y la semana de pago no se podía cerrar. Ahora la ficha el manager, con su botón
it('linking someone to an orchard does not clock them in', async () => {
  await userService.assignUserToOrchard('moved', 'o1');
  expect(row('users', 'moved')?.orchard_id).toBe('o1');
  expect(row('pickers', 'moved')).toMatchObject({ orchard_id: 'o1', status: 'active' });
  expect(db.tables.daily_attendance).toEqual([]);
});

describe('unlinking someone from an orchard', () => {
  it('leaves alone a person who now works in another orchard, and says so', async () => {
    await expect(userService.unassignUserFromOrchard('moved', 'o1')).rejects.toBeInstanceOf(PersonElsewhereError);
    expect(row('users', 'moved')).toEqual({ id: 'moved', orchard_id: 'o2' });
    expect(row('pickers', 'moved')).toEqual({ id: 'moved', orchard_id: 'o2', status: 'active' });
  });

  it('unlinks someone of this orchard, with or without an account', async () => {
    await userService.unassignUserFromOrchard('here', 'o1');
    expect(row('users', 'here')?.orchard_id).toBeNull();
    expect(row('pickers', 'here')).toMatchObject({ orchard_id: null, status: 'archived' });
    await userService.unassignUserFromOrchard('no-account', 'o1');
    expect(row('pickers', 'no-account')).toMatchObject({ orchard_id: null, status: 'archived' });
  });

  it('does not touch them if they move between the check and the change', async () => {
    let reads = 0;
    vi.mocked(supabase.from).mockImplementation(((t: string) => {
      const q = db.from(t);
      // Tras la primera lectura, RRHH la pasa al otro huerto
      if (t === 'pickers' && ++reads === 2) for (const n of ['users', 'pickers']) Object.assign(row(n, 'here')!, { orchard_id: 'o2' });
      if (t === 'users') for (const n of ['users', 'pickers']) Object.assign(row(n, 'here')!, { orchard_id: 'o2' });
      return q;
    }) as never);
    await expect(userService.unassignUserFromOrchard('here', 'o1')).rejects.toBeInstanceOf(PersonElsewhereError);
    expect(row('users', 'here')?.orchard_id).toBe('o2');
    expect(row('pickers', 'here')).toMatchObject({ orchard_id: 'o2', status: 'active' });
  });

  it('says so too when it is the server that refuses', async () => {
    vi.mocked(supabase.from).mockImplementation((() => {
      const q = { select: () => q, update: () => q, eq: () => q, maybeSingle: () => q,
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { code: '42501', message: 'PERSON_IN_ANOTHER_ORCHARD: this person works in another orchard' } }).then(ok) };
      return q;
    }) as never);
    await expect(userService.unassignUserFromOrchard('moved', 'o1')).rejects.toBeInstanceOf(PersonElsewhereError);
  });

  it('an unlink queued without signal is not dropped when it is the manager who changed orchard', async () => {
    // La persona sigue en o1; la base rechaza porque quien lo pidió ya no es de o1
    vi.mocked(supabase.from).mockImplementation(((t: string) => {
      const q = db.from(t) as unknown as Record<string, unknown>;
      q.update = () => { const no = { eq: () => no, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { code: '42501', message: 'PERSON_IN_ANOTHER_ORCHARD: this person works in another orchard' } }).then(ok) }; return no; };
      return q;
    }) as never);
    for (const id of ['here', 'no-account']) {
      await expect(processUnlink({ userId: id, orchardId: 'o1' })).rejects.toBeInstanceOf(SyncRejectedError);
      expect(row('pickers', id)).toMatchObject({ orchard_id: 'o1', status: 'active' });
    }
    // En pantalla nadie dice que la persona cambió de huerto, y en la cola sale el motivo que toca
    await expect(userService.unassignUserFromOrchard('here', 'o1')).rejects.not.toBeInstanceOf(PersonElsewhereError);
    useHarvestStore.setState({ currentUser: { id: 'm1', orchard_id: 'o2' } as never });
    expect(await isRefusedForOrchard('o1', 'PERSON_IN_ANOTHER_ORCHARD: this person works in another orchard')).toBe(true);
  });

  it('an unlink queued without signal does nothing to someone who moved meanwhile, and is not retried', async () => {
    await expect(processUnlink({ userId: 'moved', orchardId: 'o1' })).resolves.toBeUndefined();
    expect(row('users', 'moved')?.orchard_id).toBe('o2');
    expect(row('pickers', 'moved')?.status).toBe('active');
  });
});
