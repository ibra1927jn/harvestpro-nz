/**
 * Lo que el runner escanea, de la cámara a la cola del móvil (página, hook, escáner,
 * store e IndexedDB de verdad; solo la cámara es de mentira).
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cam = vi.hoisted(() => ({ read: null as null | ((r: { data: string }) => void), started: 0 }));
vi.mock('qr-scanner', () => ({
  default: class {
    constructor(_v: HTMLVideoElement, onResult: (r: { data: string }) => void) { cam.read = onResult; }
    start() { cam.started++; return Promise.resolve(); }
    stop() {}
    destroy() { cam.read = null; }
  },
}));
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ appUser: { id: 'r1', full_name: 'Test Runner', role: 'runner' }, availableOrchards: [], orchardId: 'o1', signOut: vi.fn(), switchOrchard: vi.fn() }),
}));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({ unreadCount: 0 }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/components/common/NotificationPanel', () => ({ default: () => null }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/services/feedback.service', () => ({ feedbackService: { vibrate: vi.fn(), beep: vi.fn(), triggerSuccess: vi.fn(), triggerError: vi.fn() } }));

import Runner, { preloadRunnerModules } from './Runner';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { offlineService } from '@/services/offline.service';
import { db } from '@/services/db';
import { MAX_BUCKETS_PER_BIN, type Bin, type Picker } from '@/types';

const person = (id: string, picker_id: string, name: string) => ({ id, picker_id, name, role: 'picker', status: 'active', checked_in_today: true, current_row: 7 }) as unknown as Picker;
const T0 = new Date('2026-12-25T09:00:00+13:00');
let vibrations: unknown[] = [];

/** La cámara lee ~10 veces por segundo lo que tiene delante */
const hold = async (ms: number, ...codes: string[]) => {
  for (let t = 0; t < ms; t += 100) {
    await act(async () => {
      cam.read?.({ data: codes[(t / 100) % codes.length] });
      vi.advanceTimersByTime(100);
    });
  }
};
const read = async (code: string, thenWait = 3500) => {
  await act(async () => { cam.read?.({ data: code }); });
  await act(async () => { vi.advanceTimersByTime(thenWait); });
};
const type = async (code: string) => {
  if (!screen.queryByRole('textbox')) fireEvent.click(screen.getByRole('button', { name: /Enter code manually/ }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: code } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Submit Code' })); });
  await act(async () => { vi.advanceTimersByTime(3500); });
};
const open = async (kind: 'Scan Sticker' | 'Scan Bin') => {
  await preloadRunnerModules();
  render(<Runner />);
  const button = await screen.findByRole('button', { name: kind }, { timeout: 5000 });
  await act(async () => { fireEvent.click(button); });
  await screen.findByRole('dialog');
};
const queued = async (n: number) => {
  await waitFor(async () => expect(await db.bucket_queue.count()).toBe(n));
  return (await offlineService.getPendingBuckets()).map(b => b.picker_id).sort();
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'], now: T0, shouldAdvanceTime: true });
  vibrations = [];
  Object.defineProperty(navigator, 'vibrate', { value: (p: unknown) => { vibrations.push(p); return true; }, configurable: true });
  await db.bucket_queue.clear();
  await db.sync_queue.clear();
  useHarvestStore.setState({
    orchard: { id: 'o1', name: 'Test' }, currentUser: { id: 'r1', name: 'R', role: 'runner' }, clockSkew: 0, dayClosed: false, dayClosedOn: null,
    crew: [person('u1', 'P101001', 'Aroha Ngata'), person('u2', 'P101002', 'Losa Te Rangi'), person('u3', 'a12', 'Juan Perez')],
    inventory: [], buckets: [], bucketRecords: [], rowAssignments: [], recalculateIntelligence: () => undefined,
  });
});
afterEach(async () => {
  cleanup();
  // El historial vuelve atrás un momento después
  await waitFor(() => expect(window.history.state).toBeNull());
  vi.useRealTimers();
});

describe('the two scan buttons', () => {
  it('are fixed above the menu, outside the animated tab, and hide while scanning', async () => {
    await open('Scan Sticker');
    expect(screen.queryByRole('button', { name: 'Scan Bin' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close scanner' }));
    const button = await screen.findByRole('button', { name: 'Scan Bin' });
    expect(button.closest('.fixed')).not.toBeNull();
    expect(button.closest('.animate-fade-in')).toBeNull(); // un padre animado anula «fixed»
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
    expect(screen.queryByRole('button', { name: 'Scan Bin' })).toBeNull();
  });

  it('closing the scanner gives the focus back to the button that opened it, for the keyboard and the screen reader', async () => {
    await open('Scan Bin');
    fireEvent.click(screen.getByRole('button', { name: 'Close scanner' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Scan Bin' })).toHaveFocus());
    // Volver de otra pestaña no se lleva el foco
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    fireEvent.click(screen.getByRole('button', { name: 'Logistics' }));
    expect(await screen.findByRole('button', { name: 'Scan Bin' })).not.toHaveFocus();
  });
});

describe('a batch of stickers', () => {
  it('a sticker held in front of the camera, or two at once, is one bucket each', async () => {
    await open('Scan Sticker');
    await hold(10_000, 'P101001');
    expect(await queued(1)).toEqual(['P101001']);
    await hold(3000, 'P101001', 'P101002');
    expect(await queued(2)).toEqual(['P101001', 'P101002']);
  });

  it('the second bucket of the same person is announced as repeated, with one tap to add it', async () => {
    await open('Scan Sticker');
    await read('P101001');
    await read('P101002');
    vibrations = [];
    await read('P101001');
    expect(screen.getByText('Already in this batch')).toBeInTheDocument();
    expect(vibrations.at(-1)).toEqual([50, 50, 50]); // antes: la vibración larga de «aceptado»
    expect(await queued(2)).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: '+1 bucket: Aroha Ngata' }));
    expect(await queued(3)).toEqual(['P101001', 'P101001', 'P101002']);
    expect(screen.queryByText('Already in this batch')).toBeNull(); // un segundo toque no suma otra
    expect(screen.getByRole('button', { name: 'Complete Batch (3)' })).toBeInTheDocument();
  });

  it('reading two different stickers quickly does not flag the second one as repeated', async () => {
    await open('Scan Sticker');
    await hold(200, 'P101001');
    await hold(700, 'P101002');
    expect(await queued(2)).toHaveLength(2);
    expect(screen.queryByText('Already in this batch')).toBeNull();
  });

  it('two stickers in view for a moment are two buckets, neither flagged as repeated', async () => {
    await open('Scan Sticker');
    await hold(2500, 'P101001', 'P101002');
    expect(await queued(2)).toEqual(['P101001', 'P101002']);
    expect(screen.queryByText('Already in this batch')).toBeNull();
  });

  it('a sticker read just before closing is saved too', async () => {
    await open('Scan Sticker');
    await act(async () => { cam.read?.({ data: 'P101001' }); });
    await act(async () => { vi.advanceTimersByTime(100); cam.read?.({ data: 'P101002' }); });
    fireEvent.click(screen.getByRole('button', { name: 'Close scanner' }));
    expect(await queued(2)).toEqual(['P101001', 'P101002']);
    expect(await screen.findByText(/2 buckets saved on this phone/)).toBeInTheDocument();
  });

  it.each([
    ['the X', () => fireEvent.click(screen.getByRole('button', { name: 'Close scanner' }))],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
    ['Back', () => window.history.back()],
  ])('closing with %s keeps every bucket, and says how many were saved', async (_how, close) => {
    await open('Scan Sticker');
    for (const code of ['P101001', 'P101002', 'a12']) await read(code);
    await act(async () => { close(); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await queued(3)).toEqual(['P101001', 'P101002', 'a12']);
    expect(await screen.findByText(/3 buckets saved on this phone/)).toBeInTheDocument();
  });

  it('each bucket is on the phone, with its own time, as soon as it is read (the app may be killed)', async () => {
    await open('Scan Sticker');
    await read('P101001', 5000);
    await queued(1);
    await read('P101002', 5000);
    await queued(2);
    const times = (await offlineService.getPendingBuckets()).map(b => Date.parse(b.timestamp)).sort();
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(5000);
  });

  it('after closing with Back the history is as it was, so the next Back does not reopen or skip a screen', async () => {
    await open('Scan Sticker');
    expect(window.history.state).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close scanner' }));
    await waitFor(() => expect(window.history.state).toBeNull());
  });
});

describe('a team with two rows of different varieties', () => {
  it('each bucket goes on the row where the team leader has that person now, not on the first one', async () => {
    const row = (n: number) => ({ id: `a${n}`, row_number: n, side: 'north' as const, assigned_pickers: ['u1', 'u2'], completion_percentage: 0, team_leader_id: 'tl' });
    useHarvestStore.setState(s => ({ rowAssignments: [row(10), row(30)], crew: s.crew.map(p => ({ ...p, current_row: p.id === 'u1' ? 30 : 10 })) }));
    await open('Scan Sticker');
    await read('P101001');
    await read('P101002');
    await queued(2);
    const saved = await offlineService.getPendingBuckets();
    expect(saved.map(b => [b.picker_id, b.row_number]).sort()).toEqual([['P101001', 30], ['P101002', 10]]);
  });
});

describe('the bin fills up in the middle of a batch', () => {
  // El aviso duraba 3 s: el resto del lote se guardaba sin bin y nadie se enteraba
  it('keeps saying so while the scanner is open: what is read now goes without a bin', async () => {
    const inBin = Array.from({ length: MAX_BUCKETS_PER_BIN - 1 }, (_, i) => ({ id: `b${i}`, bin_id: 'bin1', picker_id: 'P101009', scanned_at: T0.toISOString() }));
    useHarvestStore.setState({ inventory: [{ id: 'bin1', bin_code: 'BIN-7', status: 'in-progress', fillPercentage: 0, type: 'Standard' } as Bin], bucketRecords: inBin as never });
    await open('Scan Bin');
    await read('BIN-7');
    fireEvent.click(await screen.findByRole('button', { name: 'Scan Sticker' }));
    await screen.findByRole('dialog');
    const notice = () => within(screen.getByRole('dialog')).queryByText(/BIN-7 full/);
    expect(notice()).toBeNull();
    await read('P101001', 10_000);
    expect(notice()).toBeInTheDocument();
    await read('P101002', 10_000);
    expect(notice()).toBeInTheDocument();
    await queued(2);
    expect((await offlineService.getPendingBuckets()).map(b => [b.picker_id, b.bin_id ?? 'no bin']).sort()).toEqual([['P101001', 'bin1'], ['P101002', 'no bin']]);
    // Otro lote empieza limpio
    fireEvent.click(screen.getByRole('button', { name: 'Close scanner' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Scan Sticker' }));
    await screen.findByRole('dialog');
    expect(notice()).toBeNull();
  });
});

describe('stickers nobody on this phone knows', () => {
  const codes = ['P109991', 'P109992', 'P109993', 'P109994', 'P109995'];

  it('are marked while scanning, kept with their time, and all still on screen later', async () => {
    await open('Scan Sticker');
    await read('P101001');
    for (const c of codes) await read(c);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByText(/Nobody on this phone has this ID/)).toHaveLength(5);

    fireEvent.click(screen.getByRole('button', { name: 'Complete Batch (6)' }));
    expect(await queued(6)).toEqual(['P101001', ...codes]);
    await act(async () => { vi.advanceTimersByTime(10_000); });
    for (const c of codes) expect(screen.getByText(new RegExp(c))).toBeInTheDocument();
  });

  it('a web address or a poster is not a sticker: nothing is saved, and it says so', async () => {
    await open('Scan Sticker');
    await read('https://example.nz/poster');
    expect(screen.getByRole('alert')).toHaveTextContent('Not one of our stickers');
    expect(await db.bucket_queue.count()).toBe(0);
  });
});

describe('codes typed by hand', () => {
  it('a sticker in lower case belongs to its owner, and capitals do not matter', async () => {
    await open('Scan Sticker');
    await type('a12');
    await type(' p101002 ');
    expect(await queued(2)).toEqual(['P101002', 'a12']);
  });

  it('two people whose IDs differ only in capitals: the exact one wins; if there is none, nobody is chosen', async () => {
    useHarvestStore.setState(s => ({ crew: [...s.crew, person('u4', 'A12', 'Aroha Brown'), person('u5', 'b7X', 'Ana'), person('u6', 'B7x', 'Tama')] }));
    await open('Scan Sticker');
    await type('a12');
    expect(await queued(1)).toEqual(['a12']);
    await type('b7x');
    expect(screen.getByRole('alert')).toHaveTextContent('Ana (b7X), Tama (B7x)');
    expect(await db.bucket_queue.count()).toBe(1);
  });
});

describe('a typed ID nobody on this phone has', () => {
  it('is asked about before it is kept: a slip of the finger is not a bucket the manager has to chase', async () => {
    await open('Scan Sticker');
    await type('P10101');
    expect(screen.getByRole('alert')).toHaveTextContent('Nobody on this phone has ID P10101');
    expect(await db.bucket_queue.count()).toBe(0);
    await type('P101001');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(await queued(1)).toEqual(['P101001']);
  });

  it('can still be kept with one tap (somebody taken on today)', async () => {
    await open('Scan Sticker');
    await type('P109990');
    fireEvent.click(screen.getByRole('button', { name: 'Keep for review' }));
    expect(await queued(1)).toEqual(['P109990']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is kept without asking while the crew has not been read: nobody has any ID yet', async () => {
    useHarvestStore.setState({ crew: [] });
    await open('Scan Sticker');
    await type('P101001');
    expect(await queued(1)).toEqual(['P101001']);
  });
});

describe('the manager closes the day with the scanner open', () => {
  const closeDay = () => act(async () => { useHarvestStore.getState().setDayClosed(true); });

  it('+1 bucket does not save a bucket the server will refuse', async () => {
    await open('Scan Sticker');
    await read('P101001');
    await read('P101001');
    await closeDay();
    fireEvent.click(screen.getByRole('button', { name: '+1 bucket: Aroha Ngata' }));
    expect(await screen.findByText(/this bucket was not recorded/)).toBeInTheDocument();
    expect(useHarvestStore.getState().buckets).toHaveLength(1);
  });

  it('nor does the +1 bucket of Scan Bin', async () => {
    await closeDay();
    await open('Scan Bin');
    await read('P101002');
    fireEvent.click(screen.getByRole('button', { name: '+1 bucket' }));
    expect(await screen.findByText(/this bucket was not recorded/)).toBeInTheDocument();
    expect(useHarvestStore.getState().buckets).toHaveLength(0);
  });
});

describe('Scan Bin', () => {
  const bin = (code: string) => ({ id: `id-${code}`, bin_code: code, status: 'empty', fillPercentage: 0, type: 'Standard' }) as unknown as Bin;
  const newBins = async () => (await db.sync_queue.toArray()).filter(i => i.type === 'BIN' && i.payload.action === 'register');

  it("a picker's sticker does not become a bin; the bucket can be recorded in one tap", async () => {
    await open('Scan Bin');
    await read('P101002');
    expect(screen.getByRole('alert')).toHaveTextContent('P101002 is the sticker of Losa Te Rangi, not a bin');
    expect(await newBins()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '+1 bucket' }));
    expect(await queued(1)).toEqual(['P101002']);
  });

  it('a web address does not become a bin', async () => {
    await open('Scan Bin');
    await read(`https://example.nz/${'x'.repeat(100)}`);
    expect(screen.getByRole('alert')).toHaveTextContent('Not one of our stickers');
    expect(await newBins()).toHaveLength(0);
  });

  it('a code that looks like a picker ID and like no bin is asked about first', async () => {
    useHarvestStore.setState({ inventory: [bin('BIN-01')] });
    await open('Scan Bin');
    await read('P109995');
    expect(await newBins()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Register new bin' }));
    await waitFor(async () => expect(await newBins()).toHaveLength(1));
  });

  it('a new bin that looks like the others is registered at once, and a known one is found whatever its capitals', async () => {
    useHarvestStore.setState({ inventory: [bin('bin-01')] });
    await open('Scan Bin');
    await type('BIN-01');
    expect(await screen.findByText('Bin bin-01')).toBeInTheDocument();
    expect(await newBins()).toHaveLength(0);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Scan Bin' })); });
    await screen.findByRole('dialog');
    await read('BIN-02');
    await waitFor(async () => expect(await newBins()).toHaveLength(1));
  });
});
