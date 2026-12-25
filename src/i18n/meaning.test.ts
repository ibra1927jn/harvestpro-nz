/** Textos que decían algo falso o que nadie entendía: que no vuelvan a decirlo en ningún idioma */
import { describe, it, expect } from 'vitest';
import { allTranslations } from '@/i18n/locales/all';

const say = (key: string) => Object.entries(allTranslations).map(([lang, dict]) => `${lang}: ${dict[key]}`);

describe('what a text says is true', () => {
    // El complemento es dinero que se suma, no una pérdida; y puede llegar a lo que dice el contrato
    it.each(['dashboard.wage_bleeding', 'dashboard.wage.subtitle', 'dashboard.wage.lost_today', 'dashboard.wage.bleed_by_team', 'dashboard.wage.critical', 'dashboard.wage.all_safe'])(
        '%s: the top-up is not a loss nor a danger', key => {
            for (const text of say(key)) expect(text).not.toMatch(/bleed|lost|deficit|critical|safe|sangrado|perdido|déficit|crític|seguro|perte|perdu|manques|difficulté|tout va bien/i);
        });

    it.each([
        ['hr.agenda.breaks_reminder', /at \{mealAt\}|a las \{mealAt\}|à \{mealAt\}/, 'after 4 h of work, not at 4 o’clock'],
        ['insights.holiday.subtitle', /demi-tarif/i, 'half on top, not half price'],
        ['panel.history.earned_other_orchard', /\bbins\b/, 'buckets: a bin is 72 of them'],
        ['dashboard.perf.on_track', /en camino/, 'keeping pace, not on their way here'],
        ['dashboard.wage.min_wage_rate', /\/hr/, 'hours are «h» in Spanish and French'],
        ['sync.stale', /stale|antigua|ancienne/i, 'it shows when nothing is waiting'],
        ['tse.batch.offline', /queue|encolan|file d’attente|batch|lote|groupées/i, 'plain words'],
        ['pwa.storage_warning', /persist|offline|hors ligne/i, 'plain words, and what to do'],
        ['settings.danger.subtitle', /irrevers|irrévers/i, 'an admin can reopen a closed day'],
        ['broadcast.urgent_warning', /audio|sonor|all devices|todos los dispositivos|tous les appareils/i, 'no sound of its own, and a phone without signal or with alerts off gets nothing'],
        ['sync.reason.badge_taken', /payroll|nómina|la paie/i, 'the manager moves them: payroll would pay them a second time'],
        ['pay.detail_line_hourly', /por pieza/, 'the days below say «por cubetas»'],
        ['account.language.saved_locally', /saved to your account|se guardará|(enregistrée|passera) dans votre compte/i, 'nothing sends it to the account later'],
    ] as const)('%s', (key, wrong, _why) => {
        for (const text of say(key).filter(s => !(key === 'dashboard.wage.min_wage_rate' && s.startsWith('en')))) expect(text).not.toMatch(wrong);
    });

    it('the price of a bucket and the pace of a person do not share a name', () => {
        for (const dict of Object.values(allTranslations)) expect(dict['dayset.bucket_rate']).not.toContain(dict['panel.picker.bucket_rate']);
    });

    // Mandaban a «Link Staff», «Planillas» o «Solicitar transporte»: ningún botón se llamaba así
    it.each([
        ['tl.attendance.break_missing_hint', 'nav.timesheet'],
        ['tl.attendance.break_missing_hint', 'tl.attendance.break_start'],
        ['srverr.clock', 'nav.timesheet'],
        ['sync.reason.badge_taken', 'nav.timesheet'],
        ['sync.reason.badge_taken', 'nav.buckets'],
        ['sync.reason.shift_not_found', 'nav.timesheet'],
        ['runner.warehouse.no_requests', 'runner.warehouse.request_transport'],
        ['msetup.teams_note', 'nav.teams'],
        ['msetup.teams_note', 'teams.link_staff'],
        ['msetup.rate_hint', 'nav.settings'],
        ['msetup.later', 'nav.settings'],
        ['msetup.later', 'nav.structure'],
        ['owiz.rates_intro', 'nav.settings'],
        ['owiz.teams_note', 'nav.users'],
        ['pay.exp.draft_body', 'nav.dashboard'],
        ['tse.remove.body', 'audit.title'],
    ])('%s sends to %s by the name it has on screen', (key, target) => {
        for (const [lang, dict] of Object.entries(allTranslations)) {
            expect(`${lang}: ${dict[key]}`.toLowerCase()).toContain(dict[target].toLowerCase());
        }
    });
});
