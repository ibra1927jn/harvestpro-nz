/** Fotos ya vistas guardadas en el móvil: se bajan una vez, son de quien las bajó y tienen un tope */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { installPhotos, signedIn } from '@/test/fakePhotos';
import { chatAttachmentsService } from './chat-attachments.service';
import { db } from './db';
import { offlineService } from './offline.service';
import { messageOutbox } from './message-outbox.service';
import { loadPhoto, PHOTO_CACHE_MAX_BYTES, savePhoto } from './photoCache';
import { PHOTO_CACHE } from './photoCopies';
import { enqueueItem } from './sync-queue/queueStore';

const BUCKET = 'chat-attachments';
const load = (path = 'c1/m1.jpg') => loadPhoto(BUCKET, path, false);
let photos: ReturnType<typeof installPhotos>;
/** Rutas guardadas, de la primera a la última */
const kept = () => [...(photos.cacheStorage.stores.get(PHOTO_CACHE)?.keys() ?? [])].map(url => decodeURIComponent(url).split(`/${BUCKET}/`)[1]);

beforeEach(() => {
  signedIn('ana');
  photos = installPhotos();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('photos already seen', () => {
  it('asked for twice at the same time is downloaded once', async () => {
    const [a, b] = await Promise.all([load(), load()]);
    expect(a).not.toBeNull();
    expect(b).toBe(a);
    expect(photos.download).toHaveBeenCalledTimes(1);
  });

  it('a download that hangs does not hold for ever who asks again', async () => {
    photos.download.mockReturnValueOnce(new Promise(() => undefined));
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    void load();
    await vi.waitFor(() => expect(photos.download).toHaveBeenCalledTimes(1));
    now.mockReturnValue(3 * 60_000);
    expect(await load()).not.toBeNull();
    expect(photos.download).toHaveBeenCalledTimes(2);
  });

  it('what one person downloaded is not given to the next one', async () => {
    await load();
    await vi.waitFor(() => expect(kept()).toHaveLength(1));
    signedIn('bob');
    photos.download.mockResolvedValue({ data: null, error: { message: 'not found' } });
    expect(await load()).toBeNull();
    signedIn(null);
    expect(await load()).toBeNull();
  });

  it.each([null, 'bob'])('leaving while it is downloading leaves no photo behind (next person: %s)', async next => {
    let arrive = (): void => undefined;
    photos.download.mockReturnValueOnce(new Promise(resolve => { arrive = () => resolve({ data: photos.photo(), error: null }); }));
    const asked = load();
    await vi.waitFor(() => expect(photos.download).toHaveBeenCalled());
    signedIn(next);
    arrive();
    await asked;
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(kept()).toEqual([]);
  });

  it('there is a limit: the ones saved first go first', async () => {
    const big = { size: PHOTO_CACHE_MAX_BYTES * 0.4, type: 'image/jpeg' };
    // Solo cuenta el tamaño que dice la foto: no hace falta llenar la memoria
    vi.stubGlobal('Response', class { headers: Headers; constructor(_body: unknown, init: { headers: HeadersInit }) { this.headers = new Headers(init.headers); } clone() { return this; } });
    for (const path of ['a', 'b', 'c', 'd']) await savePhoto(BUCKET, path, big as Blob);
    expect(kept()).toEqual(['c', 'd']);
  });

  it('with no room on the phone it is shown all the same', async () => {
    photos.cacheStorage.open.mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
    expect(await load()).not.toBeNull();
  });

  it('who sends a photo does not download it afterwards; a voice note is not kept', async () => {
    await chatAttachmentsService.upload('c1/mine.jpg', photos.photo(), 'image/jpeg');
    await chatAttachmentsService.upload('c1/voice.webm', photos.photo(), 'audio/webm;codecs=opus');
    await vi.waitFor(() => expect(kept()).toEqual(['c1/mine.jpg']));
    expect(await load('c1/mine.jpg')).not.toBeNull();
    expect(photos.download).not.toHaveBeenCalled();
  });
});

describe('a full phone', () => {
  const full = () => { throw new DOMException('full', 'QuotaExceededError'); };
  /** El móvil no guarda nada más hasta que se van las fotos */
  const noRoomWhilePhotos = (...tables: { hook: typeof db.sync_queue.hook }[]) => {
    const stop = tables.map(table => {
      const creating = () => { if (photos.cacheStorage.stores.has(PHOTO_CACHE)) full(); };
      (table.hook as unknown as (e: string, fn: () => void) => void)('creating', creating);
      return () => (table.hook as unknown as (e: string) => { unsubscribe: (fn: () => void) => void })('creating').unsubscribe(creating);
    });
    return () => stop.forEach(s => s());
  };
  beforeEach(() => Promise.all([db.sync_queue, db.bucket_queue, db.message_queue, db.pending_files].map(t => t.clear())));

  it('the photos make room for a check-in, a bucket and a message that do not fit', async () => {
    const back = noRoomWhilePhotos(db.sync_queue, db.bucket_queue, db.message_queue);
    try {
      await savePhoto(BUCKET, 'a', photos.photo());
      await enqueueItem('ATTENDANCE', { picker_id: 'p1' });
      expect(await db.sync_queue.count()).toBe(1);

      await savePhoto(BUCKET, 'a', photos.photo());
      await offlineService.queueBucket({ id: 'b1', picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A', timestamp: '2026-12-25T10:00:00+13:00', scanned_by: 'ana' });
      expect(await db.bucket_queue.count()).toBe(1);

      await savePhoto(BUCKET, 'a', photos.photo());
      await messageOutbox.queue({ id: 'm1', channel_type: 'direct', recipient_id: 'c1', sender_id: 'ana', content: 'Row 4 done', timestamp: '2026-12-25T10:00:00+13:00' });
      expect(await db.message_queue.count()).toBe(1);
    } finally {
      back();
    }
  });
});
