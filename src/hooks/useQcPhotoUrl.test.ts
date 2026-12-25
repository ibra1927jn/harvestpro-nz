/** Fotos de QC privadas: de lo guardado (ruta nueva o enlace público antiguo) a la ruta del bucket */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { installPhotos, signedIn } from '@/test/fakePhotos';
import { qcPhotoPath, useQcPhotoUrl } from './useQcPhotoUrl';

describe('qcPhotoPath', () => {
  it('keeps a stored path as it is', () => {
    expect(qcPhotoPath('o1/2026-10-18/abc.webp')).toBe('o1/2026-10-18/abc.webp');
  });
  it('extracts the path from an old public URL', () => {
    expect(
      qcPhotoPath(
        'http://127.0.0.1:54321/storage/v1/object/public/qc-photos/o1/2026-10-18/abc.webp'
      )
    ).toBe('o1/2026-10-18/abc.webp');
  });
  it('ignores query strings and decodes the path', () => {
    expect(
      qcPhotoPath('https://x.supabase.co/storage/v1/object/public/qc-photos/o%201/a.webp?t=1')
    ).toBe('o 1/a.webp');
  });
  it('returns null for empty values and for links outside the bucket', () => {
    expect(qcPhotoPath(null)).toBeNull();
    expect(qcPhotoPath('')).toBeNull();
    expect(qcPhotoPath('https://example.com/photo.jpg')).toBeNull();
    expect(qcPhotoPath('blob:http://localhost/123')).toBeNull();
  });
});

describe('useQcPhotoUrl', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('a photo that was cut is asked for again when the signal is back', async () => {
    const { download } = installPhotos();
    download.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } });
    const { result } = renderHook(() => useQcPhotoUrl('o1/2026-10-18/abc.webp'));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    expect(result.current.url).toBeNull();
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(result.current.url).toMatch(/^blob:/));
  });

  it('a photo already seen is not downloaded again each time the history is opened', async () => {
    signedIn('me');
    const { download } = installPhotos();
    const links = new Set<string>();
    for (let opening = 0; opening < 3; opening++) {
      const { result, unmount } = renderHook(() => useQcPhotoUrl('o1/2026-10-18/abc.webp'));
      await waitFor(() => expect(result.current.url).not.toBeNull());
      if (result.current.url?.startsWith('https:')) links.add(result.current.url);
      unmount();
    }
    expect(download.mock.calls.length + links.size).toBe(1);
  });

  it('a link that is not from the bucket is shown as it is', () => {
    const { result } = renderHook(() => useQcPhotoUrl('blob:http://localhost/123'));
    expect(result.current.url).toBe('blob:http://localhost/123');
  });
});
