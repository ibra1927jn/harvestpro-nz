/**
 * Sin señal (o con una muy lenta) el service worker contesta con la última copia que
 * guardó y un 200: la app la tomaba por recién leída, sin aviso y con la hora de ahora.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { noteSavedCopies, savedCopyAt } from './savedCopy';

const API = 'https://demo.supabase.co/rest/v1/';
const answer = vi.fn<typeof fetch>();
const ask = (path: string, init?: RequestInit) => noteSavedCopies(answer)(`${API}${path}`, init);
const fromCopy = (at: number) => new Response('[]', { headers: { 'x-hp-stored-at': String(at) } });

describe('answers that come from the copy of the service worker', () => {
    beforeEach(async () => {
        answer.mockReset().mockImplementation(async () => new Response('[]'));
        await ask('pickers');
        await ask('bins');
    });

    it('is known by table, with the time of the copy, until the server answers', async () => {
        answer.mockResolvedValueOnce(fromCopy(1000));
        await ask('pickers?select=id&orchard_id=eq.o1');
        expect(savedCopyAt('pickers')).toBe(1000);
        expect(savedCopyAt('bins')).toBeNull();
        await ask('pickers?select=id');
        expect(savedCopyAt('pickers')).toBeNull();
    });

    it('of several tables, the oldest copy', async () => {
        answer.mockResolvedValueOnce(fromCopy(2000)).mockResolvedValueOnce(fromCopy(1000));
        await ask('pickers');
        await ask('bins');
        expect(savedCopyAt('pickers', 'bins')).toBe(1000);
    });

    it('writing something, or a request that fails, does not make the copy recent', async () => {
        answer.mockResolvedValueOnce(fromCopy(1000));
        await ask('pickers');
        await ask('pickers', { method: 'PATCH' });
        answer.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        await expect(ask('pickers')).rejects.toThrow('Failed to fetch');
        expect(savedCopyAt('pickers')).toBe(1000);
    });
});
