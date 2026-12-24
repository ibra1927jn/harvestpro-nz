/** Motivo legible de lo que el servidor rechazó, en el idioma de la persona */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import type { TFunction } from '@/i18n';
import { translations } from '@/i18n/locales/all';
import { syncFailureReason } from './syncTypeLabel';

const t: TFunction = key => key;

describe('syncFailureReason', () => {
    // RRHH pasó a la persona a otro equipo con un fichaje suyo todavía sin subir en el móvil del anterior
    it('a shift of somebody who is now in another team says whom to ask, in every language', () => {
        const refused = 'You can only change attendance of your own team or of people without a team';
        expect(readFileSync('supabase/functions/_shared/attendance-access.ts', 'utf8')).toContain(refused);
        expect(syncFailureReason(t, refused)).toBe('sync.reason.other_team');
        for (const texts of Object.values(translations)) expect(texts['sync.reason.other_team']).toBeTruthy();
    });

    it('an unknown reason is shown as it came', () => {
        expect(syncFailureReason(t, 'Something else')).toBe('Something else');
    });
});
