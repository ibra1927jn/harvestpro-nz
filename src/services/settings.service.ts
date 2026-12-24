import { logger } from '@/utils/logger';
import { settingsRepository } from '@/repositories/settings.repository';
import { HarvestSettings } from '../types';
import { PAY_RULES } from '@/services/harvestMetrics/pay';
import { translate } from '@/i18n';
import { MAX_HOURLY_RATE, MAX_PIECE_RATE, formatMoneyInput } from '@/utils/money';

/** El mínimo por hora tiene suelo (la ley) y techo (2395 por 23.95 es una errata) */
const wageRange = () => translate('settings.wage_range', { min: formatMoneyInput(PAY_RULES.minWageFloor), max: MAX_HOURLY_RATE });

export const settingsService = {
    // --- SETTINGS ---
    async getHarvestSettings(orchardId: string): Promise<HarvestSettings | null> {
        const data = await settingsRepository.getByOrchardId(orchardId);
        if (!data) return null;

        return {
            min_wage_rate: data.min_wage_rate,
            piece_rate: data.piece_rate,
            min_buckets_per_hour: data.min_buckets_per_hour,
            target_tons: data.target_tons,
            variety: data.variety,
        };
    },

    async updateHarvestSettings(
        orchardId: string,
        updates: Partial<HarvestSettings>
    ): Promise<{ ok: true } | { ok: false; reason: string }> {
        if ((updates.min_wage_rate ?? 0) > MAX_HOURLY_RATE) return { ok: false, reason: wageRange() };
        try {
            await settingsRepository.upsert(orchardId, updates);
            return { ok: true };
        } catch (error) {
            const msg = (error as { message?: string })?.message ?? String(error);
            logger.error('[SettingsService] Failed to update settings:', msg);
            // Motivo legible para la pantalla
            const reason = /min_wage_floor/i.test(msg)
                ? wageRange()
                // Un precio imposible de antes del tope no deja guardar nada hasta corregirlo
                : /piece_rate_range/i.test(msg)
                    ? translate('pieceRates.invalid', { name: translate('pieceRates.general'), max: MAX_PIECE_RATE })
                : /fetch|network/i.test(msg)
                    ? 'No connection — settings not saved.'
                    : 'Settings not saved. Please try again.';
            return { ok: false, reason };
        }
    },

    /** Sube el objetivo de cubetas/hora al mínimo legal; false si ya había uno igual o más alto (o no se pudo) */
    async raiseBucketsTarget(orchardId: string, floor: number): Promise<boolean> {
        try {
            return await settingsRepository.raiseBucketsTarget(orchardId, floor);
        } catch (error) {
            // Lo que cambió la persona ya está guardado; esto se repite al guardar la próxima vez
            logger.warn('[SettingsService] Buckets target not raised:', error);
            return false;
        }
    },
};
