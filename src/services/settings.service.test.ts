/**
 * settings.service — tests del mapping + error handling.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/repositories/settings.repository', () => ({
    settingsRepository: {
        getByOrchardId: vi.fn(),
        upsert: vi.fn(),
    },
}));

vi.mock('@/utils/logger', () => ({
    logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { settingsService } from './settings.service';
import { settingsRepository } from '@/repositories/settings.repository';
import { logger } from '@/utils/logger';
import { loadLocale, setCurrentLocale } from '@/i18n';

describe('settingsService.updateHarvestSettings: the typed minimum wage', () => {
    beforeEach(() => vi.clearAllMocks());

    it('refuses an impossible one (2395 for 23.95) before writing it, and says the range', async () => {
        const res = await settingsService.updateHarvestSettings('o1', { min_wage_rate: 2395 });
        expect(res).toEqual({ ok: false, reason: expect.stringMatching(/\$23\.95.*\$200/) });
        expect(settingsRepository.upsert).not.toHaveBeenCalled();
    });

    it('says the same range when the database refuses one below the legal minimum', async () => {
        (settingsRepository.upsert as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('violates check constraint "harvest_settings_min_wage_floor"'));
        const res = await settingsService.updateHarvestSettings('o1', { min_wage_rate: 20 });
        expect(res).toEqual({ ok: false, reason: expect.stringMatching(/\$23\.95.*\$200/) });
    });

    it('an orchard with an impossible price from before the limit says which value to correct, not to try again', async () => {
        (settingsRepository.upsert as ReturnType<typeof vi.fn>).mockRejectedValue(
            { code: '23514', message: 'new row for relation "harvest_settings" violates check constraint "harvest_settings_piece_rate_range"' });
        const res = await settingsService.updateHarvestSettings('o1', { target_tons: 12 });
        expect(res).toEqual({ ok: false, reason: expect.stringMatching(/price.*\$100/i) });
    });
});

describe('settingsService.getHarvestSettings', () => {
    beforeEach(() => vi.clearAllMocks());

    it('devuelve null cuando repo devuelve null', async () => {
        (settingsRepository.getByOrchardId as ReturnType<typeof vi.fn>).mockResolvedValue(null);
        expect(await settingsService.getHarvestSettings('o1')).toBeNull();
    });

    it('mapea campos del DTO DB a HarvestSettings', async () => {
        (settingsRepository.getByOrchardId as ReturnType<typeof vi.fn>).mockResolvedValue({
            min_wage_rate: 23.95,
            piece_rate: 6.5,
            min_buckets_per_hour: 8,
            target_tons: 500,
            variety: 'Hayward',
            _ignored_extra: 'foo',
        });
        const result = await settingsService.getHarvestSettings('o1');
        expect(result).toEqual({
            min_wage_rate: 23.95,
            piece_rate: 6.5,
            min_buckets_per_hour: 8,
            target_tons: 500,
            variety: 'Hayward',
        });
    });

    it('no propaga campos extra del row DB', async () => {
        (settingsRepository.getByOrchardId as ReturnType<typeof vi.fn>).mockResolvedValue({
            min_wage_rate: 23.95,
            piece_rate: 6.5,
            min_buckets_per_hour: 8,
            target_tons: 500,
            variety: 'Hayward',
            shift_start_time: '07:00',
        });
        const result = await settingsService.getHarvestSettings('o1');
        expect(result).not.toHaveProperty('shift_start_time');
    });
});

describe('settingsService.updateHarvestSettings', () => {
    beforeEach(() => vi.clearAllMocks());

    it('devuelve true en upsert OK', async () => {
        (settingsRepository.upsert as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
        const ok = await settingsService.updateHarvestSettings('o1', { min_wage_rate: 24 });
        expect(ok).toEqual({ ok: true });
        expect(settingsRepository.upsert).toHaveBeenCalledWith('o1', { min_wage_rate: 24 });
    });

    it('devuelve false y loguea error cuando upsert tira', async () => {
        (settingsRepository.upsert as ReturnType<typeof vi.fn>).mockRejectedValue(
            new Error('db down'),
        );
        const ok = await settingsService.updateHarvestSettings('o1', { variety: 'Gold' });
        expect(ok).toMatchObject({ ok: false });
        expect(logger.error).toHaveBeenCalled();
    });

    it('dice el motivo en el idioma de la app', async () => {
        await loadLocale('fr');
        setCurrentLocale('fr');
        const upsert = settingsRepository.upsert as ReturnType<typeof vi.fn>;
        upsert.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockRejectedValueOnce(new Error('db down'));
        const save = () => settingsService.updateHarvestSettings('o1', { target_tons: 12 });
        expect(await save()).toEqual({ ok: false, reason: 'Pas de connexion. Vérifiez le réseau et réessayez.' });
        expect(await save()).toEqual({ ok: false, reason: expect.stringMatching(/^Le serveur ne/) });
        setCurrentLocale('en');
    });
});
