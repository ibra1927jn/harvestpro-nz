import { describe, it, expect, vi, afterEach } from 'vitest';
import { binIdFor } from './binId';

const ORCHARD = 'e1337e6a-54cc-431c-9c00-980e8ea270a4';

describe('binIdFor', () => {
    afterEach(() => vi.unstubAllGlobals());

    // Fijo: si cambia, los móviles con versiones distintas dejan de coincidir.
    // Calculado aparte con uuid.uuid5 de Python.
    it('is the standard UUID v5 of the orchard and the sticker', async () => {
        expect(await binIdFor(ORCHARD, 'BIN-042')).toBe('c1f428ce-e9cc-5582-9aea-047abbc05a29');
        expect(await binIdFor(ORCHARD, ' BIN-042 ')).toBe('c1f428ce-e9cc-5582-9aea-047abbc05a29');
    });

    it('without a secure context (http on the local network) still gives a valid id', async () => {
        vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a.fill(7) });
        expect(await binIdFor(ORCHARD, 'BIN-042')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    });
});
