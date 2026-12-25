/**
 * Móvil compartido: un runner se queda sin sesión con cubetas sin subir y sigue otra persona.
 * La paga de quien recoge no puede esperar a que el primero vuelva: las cubetas salen con la
 * cuenta de quien esté dentro, pero apuntadas a quien las escaneó. Solo esperan si esa cuenta
 * no puede enviarlas. Store y base local reales; solo se simula el servidor.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement } from 'react';
import { cleanup, render, renderHook, waitFor } from '@testing-library/react';

type Scan = { id: string; picker_id: string; scanned_by?: string };
const server = vi.hoisted(() => ({
  session: null as string | null,
  scans: [] as { as: string | null; scan: { id: string; picker_id: string; scanned_by?: string } }[],
  refusal: null as string | null,
  profile: null as Record<string, unknown> | null,
}));

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/services/supabase', () => ({
  supabase: {
    getChannels: () => [],
    auth: { getSession: async () => ({ data: { session: server.session ? { user: { id: server.session } } : null } }) },
    functions: {
      invoke: async (_fn: string, { body }: { body: { scans: Scan[] } }) => {
        server.scans.push(...body.scans.map(scan => ({ as: server.session, scan })));
        const answer = server.refusal ? { status: 'rejected', reason: server.refusal } : { status: 'saved' };
        return { data: { results: body.scans.map(s => ({ id: s.id, ...answer })) }, error: null };
      },
    },
  },
}));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({ sendBroadcast: vi.fn() }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: null }) }));
vi.mock('@/repositories/auth-context.repository', () => ({
  authContextRepository: { readOwnProfile: async () => server.profile },
}));

import { db } from '@/services/db';
import { offlineService } from '@/services/offline.service';
import { uploadPendingBuckets } from '@/services/bucket-upload.service';
import { HarvestSyncBridge } from '@/components/common/HarvestSyncBridge';
import { useRunnerData } from '@/hooks/useRunnerData';
import { hydrateFromDexie } from '@/stores/storeSync';
import { useHarvestStore } from '@/stores/useHarvestStore';

const ORCHARD = '11111111-1111-4111-8111-111111111111';
const OTHER_ORCHARD_ID = '22222222-2222-4222-8222-222222222222';
const ANA = { id: 'aaaaaaaa-1111-4111-8111-111111111111', name: 'TEST Ana', role: 'runner', orchard_id: ORCHARD };
const BEN = { id: 'bbbbbbbb-2222-4222-8222-222222222222', name: 'TEST Ben', role: 'runner', orchard_id: ORCHARD };

/** Abre la app (recargada: en memoria no queda nada) con la cuenta de esta persona */
async function openAppAs(user: typeof ANA) {
  server.session = user.id;
  useHarvestStore.setState({ currentUser: user, buckets: [] });
  await hydrateFromDexie(useHarvestStore.setState);
}
const scan = (picker_id: string, orchard_id = ORCHARD) => useHarvestStore.getState().addBuckets([
  { picker_id, orchard_id, quality_grade: 'A', timestamp: new Date().toISOString() },
]);
/** Lo que llegó: pegatina, con qué cuenta y a nombre de quién */
const received = () => server.scans.map(({ as, scan: s }) => [s.picker_id, as, s.scanned_by]);
const waitingOnPhone = async () => (await offlineService.getPendingBuckets()).map(b => b.picker_id);
/** La marca de «subida» o «rechazada» se escribe en el móvil justo después de contestar el servidor */
const phoneKeeps = (badges: string[]) => vi.waitFor(async () => expect(await waitingOnPhone()).toEqual(badges));

beforeEach(async () => {
  await db.bucket_queue.clear();
  Object.assign(server, { session: null, scans: [], refusal: null, profile: null });
  useHarvestStore.setState({ crew: [], buckets: [], clockSkew: 0 });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('buckets left on a shared phone by somebody else', () => {
  it('go out with the account in use, under the name of who scanned them', async () => {
    await openAppAs(ANA);
    await scan('TEST-001');
    await openAppAs(BEN);
    await scan('TEST-002');

    expect(await uploadPendingBuckets()).toBe('done');
    expect(received()).toEqual([['TEST-001', BEN.id, ANA.id], ['TEST-002', BEN.id, BEN.id]]);
    await phoneKeeps([]);
  });

  it.each([
    ['works in another orchard', { ...BEN, orchard_id: OTHER_ORCHARD_ID }],
    ['has a role that does not scan', { ...BEN, role: 'qc_inspector' }],
  ])('wait for their owner when the person in use %s, and are not refused', async (_, ben) => {
    await openAppAs(ANA);
    await scan('TEST-001');
    await openAppAs(ben);
    expect(await uploadPendingBuckets()).toBe('idle');
    expect(received()).toEqual([]);
    expect(await waitingOnPhone()).toEqual(['TEST-001']);

    await openAppAs(ANA);
    expect(await uploadPendingBuckets()).toBe('done');
    expect(received()).toEqual([['TEST-001', ANA.id, ANA.id]]);
  });

  it('go out as soon as the app knows who has signed in, without waiting for a new scan', async () => {
    await openAppAs(ANA);
    await scan('TEST-ANA');
    // Ben ya tiene sesión, pero su puesto y su huerto aún no han llegado al store
    server.session = BEN.id;
    render(createElement(HarvestSyncBridge));
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(received()).toEqual([]);

    useHarvestStore.setState({ currentUser: BEN });
    await waitFor(() => expect(received()).toEqual([['TEST-ANA', BEN.id, ANA.id]]));
  });

  it('do not hold up what the person in use scans', async () => {
    await openAppAs(ANA);
    await scan('TEST-001');
    await openAppAs({ ...BEN, orchard_id: OTHER_ORCHARD_ID });
    await scan('TEST-002', OTHER_ORCHARD_ID);
    await uploadPendingBuckets();
    expect(received()).toEqual([['TEST-002', BEN.id, BEN.id]]);
    await phoneKeeps(['TEST-001']);
  });

  it('stay waiting if the server says that the person in use is no longer in that orchard', async () => {
    await openAppAs(ANA);
    await scan('TEST-001');
    await openAppAs(BEN);
    // A Ben lo cambiaron hace un minuto y el móvil aún no lo sabe
    server.refusal = 'new row violates row-level security policy for table "bucket_records"';
    server.profile = { id: BEN.id, orchard_id: OTHER_ORCHARD_ID };
    expect(await uploadPendingBuckets()).toBe('retry');
    expect(await waitingOnPhone()).toEqual(['TEST-001']);
    expect(await offlineService.getErrorItems()).toEqual([]);
  });

  it.each([
    ['an older version did not write down whose they were', 'unknown'],
    // El servidor rechaza entera una cubeta cuyo autor no es un id: se perdería la paga
    ['the phone can no longer read whose they were', 'v2:bm90IGEga2V5'],
  ])('are sent without a name when %s', async (_, scanned_by) => {
    await db.bucket_queue.put({
      id: crypto.randomUUID(), picker_id: 'TEST-001', orchard_id: ORCHARD, quality_grade: 'A',
      timestamp: new Date().toISOString(), scanned_by, synced: 0,
    });
    await openAppAs(BEN);
    expect(await uploadPendingBuckets()).toBe('done');
    expect(received()).toEqual([['TEST-001', BEN.id, undefined]]);
  });
});

it('the runner screen says who scanned each refused bucket, and counts only what this account sends', async () => {
  const refused = async (picker_id: string, by: typeof ANA, reason: string) => {
    const id = crypto.randomUUID();
    await offlineService.queueBucket({ id, picker_id, orchard_id: ORCHARD, quality_grade: 'A', timestamp: new Date().toISOString(), scanned_by: by.id, owner_name: by.name });
    await offlineService.markAsFailed(id, reason);
  };
  await openAppAs(ANA);
  await scan('TEST-001');
  await refused('TEST-A-DAY', ANA, 'DAY_CLOSED');
  // «De tu huerto anterior» es cierto solo para Ana, y con otra cuenta no se puede arreglar
  await refused('TEST-A-ORCHARD', ANA, 'OTHER_ORCHARD');
  await refused('TEST-B-ORCHARD', BEN, 'OTHER_ORCHARD');
  await openAppAs({ ...BEN, orchard_id: OTHER_ORCHARD_ID });
  await scan('TEST-002', OTHER_ORCHARD_ID);
  const { result } = renderHook(() => useRunnerData());
  await waitFor(() => expect(result.current.rejectedScans.map(r => [r.picker_id, r.scannedBy]))
    .toEqual([['TEST-A-DAY', ANA.name], ['TEST-B-ORCHARD', undefined]]));
  expect(result.current.pendingUploads).toBe(1);
});

it('a bucket of the previous orchard of the person in use is still refused with its reason', async () => {
  await openAppAs({ ...ANA, orchard_id: OTHER_ORCHARD_ID });
  await scan('TEST-001');
  server.refusal = 'new row violates row-level security policy for table "bucket_records"';
  await uploadPendingBuckets();
  await phoneKeeps([]);
  expect(await offlineService.getErrorItems()).toEqual([expect.objectContaining({ failure_reason: 'OTHER_ORCHARD' })]);
});
