/**
 * RiskBadge — indicador visual de riesgo. El título y el detalle salían en inglés
 * («Chronic Top-Up», «Needed wage subsidy 83% of days») en los tres idiomas.
 */
import { afterEach, describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale, type Locale } from '@/i18n';
import type { RiskBadge as Risk } from '@/services/picker-history.service';
import RiskBadge from './RiskBadge';

const tired: Risk = { type: 'fatigue', severity: 'warning', facts: { n: 12 } };
const topUp: Risk = { type: 'chronic_topup', severity: 'critical', facts: { some: 5, all: 6 } };
const quality = (n: number): Risk => ({ type: 'quality_drop', severity: 'warning', facts: { score: 45, n } });

const shown = async (locale: Locale, badge: Risk) => {
    await loadLocale(locale);
    setCurrentLocale(locale);
    const { container } = render(<I18nProvider><RiskBadge badge={badge} /></I18nProvider>);
    return [...container.querySelectorAll('p')].map(p => p.textContent);
};

describe('RiskBadge', () => {
    afterEach(() => setCurrentLocale('en'));

    it.each<[Locale, Risk, string[]]>([
        ['en', tired, ['Fatigue risk', '12 days in a row without a day off']],
        ['es', tired, ['Riesgo de cansancio', '12 días seguidos sin descanso']],
        ['fr', tired, ['Risque de fatigue', '12 jours de suite sans repos']],
        ['en', topUp, ['Often below the minimum', 'Needed the top-up on 5 of 6 days']],
        ['es', topUp, ['Suele quedar bajo el mínimo', 'Necesitó complemento 5 de 6 días']],
        ['fr', topUp, ['Souvent sous le minimum', 'Complément nécessaire 5 jours sur 6']],
        ['en', quality(3), ['Low quality', 'Quality 45/100, rejected: 3']],
        ['es', quality(1), ['Calidad baja', 'Calidad 45/100, rechazos: 1']],
        ['fr', quality(3), ['Qualité faible', 'Qualité 45/100, rejets\u00a0: 3']],
    ])('%s: %#', async (locale, badge, lines) => {
        expect(await shown(locale, badge)).toEqual(lines);
    });

    it('un icono por tipo', () => {
        const icon = (badge: Risk) => render(<RiskBadge badge={badge} />).container.textContent;
        expect(icon(tired)).toContain('🔋');
        expect(icon(topUp)).toContain('💸');
        expect(icon(quality(2))).toContain('📉');
    });

    it('severity warning → bg-amber', () => {
        const { container } = render(<RiskBadge badge={tired} />);
        expect(container.firstChild).toHaveClass('bg-amber-50');
    });

    it('severity critical → bg-red', () => {
        const { container } = render(<RiskBadge badge={topUp} />);
        expect(container.firstChild).toHaveClass('bg-red-50');
    });
});
