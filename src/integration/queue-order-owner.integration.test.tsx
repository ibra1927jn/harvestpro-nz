/**
 * Cola sin conexión con la base local y los procesadores reales: orden por
 * persona, dueño de cada cambio, distintivo repetido y llamadas colgadas.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const server = vi.hoisted(() => ({
  session: null as string | null,
  people: [] as Record<string, unknown>[],
  /** Edge Function: qué hacer con cada llamada */
  onInvoke: (() => ({ data: null, error: null })) as (body: Record<string, unknown>) => unknown,
  calls: [] as Record<string, unknown>[],
  insertError: null as null | { code: string; message: string },
}));

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/services/supabase', () => ({
  supabase: {
    getChannels: () => [],
    auth: { getSession: async () => ({ data: { session: server.session ? { user: { id: server.session } } : null } }) },
    functions: {
      invoke: (_fn: string, { body }: { body: Record<string, unknown> }) => {
        server.calls.push(body);
        return Promise.resolve(server.onInvoke(body));
      },
    },
    from: () => ({
      select: () => ({
        eq: (_c: string, id: string) => ({ maybeSingle: async () => ({ data: server.people.find(p => p.id === id) ?? null, error: null }) }),
      }),
      update: (changes: Record<string, unknown>) => ({
        match: async ({ id }: { id: string }) => {
          Object.assign(server.people.find(p => p.id === id) ?? {}, changes);
          return { error: null };
        },
      }),
      insert: ([row]: Record<string, unknown>[]) => ({
        select: () => ({
          single: async () => {
            if (server.insertError) return { data: null, error: server.insertError };
            // La base tiene pickers.picker_id único en toda la empresa
            if (server.people.some(p => p.picker_id === row.picker_id)) {
              return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "pickers_picker_id_key"' } };
            }
            server.people.push(row);
            return { data: row, error: null };
          },
        }),
      }),
    }),
  },
}));

import { FunctionsFetchError } from '@supabase/supabase-js';
import { db } from '@/services/db';
import { syncService } from '@/services/sync.service';
import { waitingChanges } from '@/services/pendingWork.service';
import { rollCallService } from '@/services/rollCall.service';
import { useHarvestStore } from '@/stores/useHarvestStore';

const ORCHARD = '11111111-1111-4111-8111-111111111111';
const NEW_PERSON = '33333333-3333-4333-8333-333333333333';
const SHIFT = '44444444-4444-4444-8444-444444444444';
const TL = { id: 'aaaaaaaa-1111-4111-8111-111111111111', name: 'TEST Leader', role: 'team_leader' };
const OTHER = { id: 'bbbbbbbb-2222-4222-8222-222222222222', name: 'TEST Other', role: 'runner' };

function setOnline(up: boolean) {
  Object.defineProperty(navigator, 'onLine', { value: up, configurable: true });
}
function signIn(user: typeof TL | null) {
  server.session = user?.id ?? null;
  useHarvestStore.setState({ currentUser: user });
}
async function addPersonOffline(badge: string, name = 'TEST New') {
  await syncService.addToQueue('PICKER', { id: NEW_PERSON, picker_id: badge, name, orchard_id: ORCHARD } as never);
}
async function clockInOffline() {
  await syncService.addToQueue('ATTENDANCE', {
    action: 'check_in', picker_id: NEW_PERSON, orchard_id: ORCHARD, attendance_id: SHIFT, at: new Date().toISOString(), clock_skew_ms: 0,
  } as never);
}
const types = async () => (await db.sync_queue.orderBy('timestamp').toArray()).map(i => i.type);

beforeEach(async () => {
  await Promise.all([db.sync_queue.clear(), db.dead_letter_queue.clear()]);
  Object.assign(server, {
    people: [], calls: [], insertError: null,
    onInvoke: (body: Record<string, unknown>) => ({
      data: { id: SHIFT, picker_id: body.picker_id, status: 'present', already_checked_in: false, server_time: new Date().toISOString() }, error: null,
    }),
  });
  useHarvestStore.setState({ crew: [], orchard: { id: ORCHARD }, clockSkew: 0 });
  signIn(TL);
  setOnline(false);
});
afterEach(() => { vi.useRealTimers(); setOnline(true); });

describe('a person added without signal', () => {
  it('is registered before their clock-in; if the first fails, the clock-in waits', async () => {
    await addPersonOffline('TEST-900');
    await clockInOffline();
    setOnline(true);
    server.insertError = { code: '', message: 'upstream unavailable' };
    await syncService._doProcessQueue();
    expect(server.calls).toHaveLength(0);
    expect(await types()).toEqual(['PICKER', 'ATTENDANCE']);

    server.insertError = null;
    await syncService._doProcessQueue();
    expect(server.people.map(p => p.id)).toEqual([NEW_PERSON]);
    expect(server.calls.map(c => c.action)).toEqual(['check_in']);
    expect(await types()).toEqual([]);
  });

  it('a clock-in made with signal also goes behind the pending registration', async () => {
    await addPersonOffline('TEST-900');
    setOnline(true);
    const busy = vi.spyOn(syncService, 'processQueue').mockResolvedValue(undefined);
    const result = await rollCallService.record('check_in', { pickerId: NEW_PERSON, orchardId: ORCHARD });
    busy.mockRestore();
    expect(result.state).toBe('queued');
    expect(server.calls).toHaveLength(0);
  });

  it('never overwrites the person who already has that badge: it fails with the reason', async () => {
    server.people = [{ id: 'existing', picker_id: 'TEST-001', name: 'TEST Ana', team_leader_id: 'tl9' }];
    await addPersonOffline('TEST-001', 'TEST Bruno');
    setOnline(true);
    await syncService._doProcessQueue();
    expect(server.people).toEqual([{ id: 'existing', picker_id: 'TEST-001', name: 'TEST Ana', team_leader_id: 'tl9' }]);
    const [dead] = await db.dead_letter_queue.toArray();
    expect(dead).toMatchObject({ type: 'PICKER', errorCode: 'REJECTED' });
    expect(dead.failureReason).toContain('BADGE_TAKEN');
  });

  it('is told at once when somebody in the crew already uses the badge', async () => {
    useHarvestStore.setState({ crew: [{ id: 'existing', picker_id: 'TEST-001', name: 'TEST Ana' }] as never });
    // El nombre va aparte, para la pantalla: el mensaje del error puede acabar en Sentry
    const error = await useHarvestStore.getState().addPicker({ picker_id: ' TEST-001 ', name: 'TEST Bruno' } as never).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'BadgeTakenError', badge: 'TEST-001', holder: 'TEST Ana' });
    expect((error as Error).message).not.toMatch(/TEST/);
    expect(await types()).toEqual([]);
    expect(useHarvestStore.getState().crew).toHaveLength(1);
  });
});

describe('changes left by another person on the phone', () => {
  it('are not sent with the new account; they go out when their owner is back', async () => {
    await clockInOffline();
    setOnline(true);
    signIn(OTHER);
    await syncService._doProcessQueue();
    expect(server.calls).toHaveLength(0);
    expect(await db.dead_letter_queue.count()).toBe(0);
    expect(await waitingChanges(OTHER.id, true)).toMatchObject({ sending: 0, held: [TL.name] });

    signIn(TL);
    await syncService._doProcessQueue();
    expect(server.calls).toHaveLength(1);
    expect(await types()).toEqual([]);
  });

  it('do not hold up what the new person does', async () => {
    await clockInOffline();
    signIn(OTHER);
    await syncService.addToQueue('PICKER', { id: 'p-other', picker_id: 'TEST-777', name: 'TEST Third', orchard_id: ORCHARD } as never);
    setOnline(true);
    await syncService._doProcessQueue();
    expect(server.people.map(p => p.id)).toEqual(['p-other']);
    expect(await types()).toEqual(['ATTENDANCE']);
  });

  it('items saved by an older version (no owner) are still sent', async () => {
    await clockInOffline();
    await db.sync_queue.toCollection().modify(i => { delete i.owner_id; delete i.owner_name; });
    setOnline(true);
    signIn(OTHER);
    await syncService._doProcessQueue();
    expect(server.calls).toHaveLength(1);
  });
});

describe('nobody signed in', () => {
  it('nothing is sent, not even what has no owner: the server would refuse it as anonymous', async () => {
    await clockInOffline();
    await db.sync_queue.toCollection().modify(i => { delete i.owner_id; delete i.owner_name; });
    setOnline(true);
    signIn(null);
    await syncService._doProcessQueue();
    expect(server.calls).toHaveLength(0);
    expect(await db.sync_queue.toArray()).toEqual([expect.objectContaining({ type: 'ATTENDANCE', retryCount: 0 })]);

    signIn(TL);
    await syncService._doProcessQueue();
    expect(server.calls).toHaveLength(1);
  });
});

describe('a call that does not get through', () => {
  it('connection fails with the phone "online": the clock-in stays saved on the phone', async () => {
    setOnline(true);
    const busy = vi.spyOn(syncService, 'processQueue').mockResolvedValue(undefined);
    // El error exacto de supabase-js cuando fetch falla
    server.onInvoke = () => ({ data: null, error: new FunctionsFetchError(new TypeError('Failed to fetch')) });
    const result = await rollCallService.record('check_in', { pickerId: NEW_PERSON, orchardId: ORCHARD });
    busy.mockRestore();
    expect(result.state).toBe('queued');
    expect(await types()).toEqual(['ATTENDANCE']);
  });


  it('leaves the clock-in saved on the phone within seconds, with the same shift id', async () => {
    setOnline(true);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    server.onInvoke = () => new Promise(() => undefined);
    const busy = vi.spyOn(syncService, 'processQueue').mockResolvedValue(undefined);
    let result: Awaited<ReturnType<typeof rollCallService.record>> | undefined;
    void rollCallService.record('check_in', { pickerId: NEW_PERSON, orchardId: ORCHARD }).then(r => { result = r; });
    await vi.waitFor(() => expect(server.calls).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(10_000);
    vi.useRealTimers();
    await vi.waitFor(() => expect(result?.state).toBe('queued'));
    busy.mockRestore();
    const [item] = await db.sync_queue.toArray();
    expect(item.payload).toMatchObject({ action: 'check_in', attendance_id: server.calls[0].client_id });
  });
});
