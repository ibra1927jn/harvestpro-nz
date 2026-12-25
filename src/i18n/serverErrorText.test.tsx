/** Un error del servidor se dice en el idioma de la persona, sin códigos ni inglés */
import React from 'react';
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale, translate, type Locale } from '@/i18n';
import { serverErrorText } from './serverErrorText';
import { syncFailureReason } from '@/components/common/syncTypeLabel';
import { classifyGatewayError } from '@/services/gateway/classifyGatewayError';
import { logger } from '@/utils/logger';
import type { LogisticsSummary } from '@/services/logistics-dept.service';

const failure = vi.hoisted(() => ({ error: new Error('') }));
const fail = () => Promise.reject(failure.error);

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'tl1', orchard_id: 'o1', role: 'team_leader' } }) }));
vi.mock('@/hooks/useAttendance', () => ({
    useAttendance: () => ({
        loading: false, processing: null, queuedCount: 0, clockSkewMinutes: 0,
        mergedList: [
            { id: 'p1', name: 'Ana', isPresent: true, attendanceRecord: { id: 'a1', check_in: '2026-10-13T07:00:00+13:00' } },
            { id: 'p2', name: 'Bea', isPresent: false },
        ],
        stats: { present: 1, absent: 1, total: 2 },
        checkIn: fail, checkOut: fail, startBreak: fail, endBreak: fail,
    }),
}));

import AttendanceView from '@/components/views/team-leader/AttendanceView';
import BinsTab from '@/components/views/logistics/BinsTab';

const fr = (key: string, params?: Record<string, string>) => translate(key, params, 'fr');
/** Lo que manda el servidor y no debe verse en pantalla */
const SERVER = [
    'DAY_CLOSED: this day is closed. Only an admin can change its timesheets.',
    'PAY_WEEK_CLOSED: the pay week of this timesheet is closed. Reopen it to change timesheets.',
    'PAY_WEEK_CLOSING: payroll is closing this pay week right now. Try again in a minute.',
    'Picker belongs to another team',
    'You cannot check yourself in',
    'CHECK_OUT_BEFORE_CHECK_IN: the check-out time is before the check-in.',
    'PERSON_LEFT: this person had already left on that day. Ask HR to bring them back first.',
    'PERSON_ARCHIVED: this person had already left at that time. Ask HR to bring them back first.',
    'BREAK_ALREADY_RECORDED: this shift already has a meal break. Change it in Timesheet.',
    'SHIFT_CLOSED: this person is already checked out.',
    'CHECK_IN_CONFLICT: this person was checked in at another orchard at that same time.',
    'TIMESHEET_CHANGED: this timesheet has been modified since you loaded it. Refresh and try again.',
    'Not allowed to change this timesheet',
    'new row violates row-level security policy for table "bins"',
    'Failed to send a request to the Edge Function',
    'TypeError: Failed to fetch',
    'Request timed out',
    'QuotaExceededError',
    'Row assignment not saved — check your connection and try again',
    'TIME_OUT_OF_RANGE: the phone time is too far from the server time. Check the phone clock and correct it in Timesheet.',
    'TIME_IN_FUTURE: that time has not arrived yet.',
    'Two-factor authentication required: verify your 2FA code and try again',
    'Only an admin can activate or deactivate an admin',
    'Bin B-9 already exists',
];

describe('server errors in the language of the person', () => {
    beforeAll(() => Promise.all([loadLocale('es'), loadLocale('fr')]).then(() => undefined));
    afterEach(() => { setCurrentLocale('en'); vi.clearAllMocks(); });

    it.each(SERVER)('knows "%s"', message => {
        const text = serverErrorText(fr, new Error(message));
        expect(text).not.toContain(message.split(':')[0]);
        expect(text).not.toBe(fr('srverr.unknown'));
        expect(text).not.toMatch(/srverr\.|sync\.|login\.|\bthe\b/);
        expect(text[0]).toBe(text[0].toUpperCase());
    });

    // Dos mensajes del gateway estaban en español: sin red salía «algo ha fallado»
    it.each<[string, unknown, boolean, string]>([
        ['no signal', new Error('x'), false, 'login.err.network'],
        ['no answer in time', new DOMException('x', 'AbortError'), true, 'login.err.network'],
        ['too many requests', new Error('429 Too Many Requests'), true, 'login.err.rate_limit'],
        ['too many requests, by status', { status: 429 }, true, 'login.err.rate_limit'],
    ])('a call that did not get through: %s', (_, error, online, key) => {
        expect(serverErrorText(fr, new Error(classifyGatewayError(error, online).message))).toBe(fr(key));
    });

    it('anything else is one plain sentence; the original goes to the log', () => {
        expect(serverErrorText(fr, new Error('duplicate key value violates "x_y"'))).toBe(fr('srverr.unknown'));
        expect(serverErrorText(fr, { message: 'column z does not exist', code: '42703' })).toBe(fr('srverr.unknown'));
        expect(serverErrorText(fr, undefined)).toBe(fr('srverr.unknown'));
        expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).toContain('column z does not exist');
    });

    // Salían como «el servidor no lo ha aceptado, prueba otra vez»: repetir no arregla nada
    it('keeps what the person has to do', () => {
        const en = (message: string) => serverErrorText((k, p) => translate(k, p, 'en'), message);
        expect(en('Bin B-9 already exists')).toMatch(/already exists/);
        expect(en('TIME_OUT_OF_RANGE: the phone time is too far from the server time.')).toMatch(/clock.*Timesheet/);
        expect(en('Two-factor authentication required: verify your 2FA code and try again')).toMatch(/two-factor/i);
        // La misma frase vale para un bin, un contrato o un fichaje
        expect(en('Conflict: record modified by another user (expected v1, got v2)')).not.toMatch(/shift/);
    });

    // Mandaban al encargado (con el día cerrado también se le rechaza) y a apuntar cubetas «a mano»: ninguna pantalla lo hace
    it.each<Locale>(['en', 'es', 'fr'])('sends to somebody who can do it, in %s', locale => {
        const say = (code: string) => serverErrorText((k, p) => translate(k, p, locale), code);
        expect(say('DAY_CLOSED: this day is closed.')).toMatch(/admin/);
        expect(say('DAY_CLOSED: this day is closed.')).not.toMatch(/manager|encargado|responsable|timesheet|hoja de horas|feuille/i);
        for (const code of ['PAY_WEEK_CLOSED: closed', 'BADGE_TAKEN: ID P1 is taken', 'OTHER_ORCHARD']) {
            expect(say(code)).not.toMatch(/by hand|a mano|à la main/);
        }
    });

    it('the list of failed changes also knows the roll call errors', () => {
        expect(syncFailureReason(fr, 'Picker belongs to another team')).toBe(fr('sync.reason.other_team'));
        expect(syncFailureReason(fr, 'something new')).toBe(fr('sync.reason.unknown'));
    });

    it('roll call in French: check in, check out and break', async () => {
        setCurrentLocale('fr');
        render(<I18nProvider><AttendanceView /></I18nProvider>);
        const press = (label: string) => fireEvent.click(screen.getAllByRole('button').find(b => (b.getAttribute('aria-label') ?? b.textContent ?? '').includes(label))!);
        failure.error = new Error(SERVER[0]);
        press(fr('tl.attendance.check_in'));
        await waitFor(() => expect(document.body.textContent).toContain('Demandez à un admin'));
        expect(document.body.textContent).not.toMatch(/DAY_CLOSED|this day is closed/);
        failure.error = new Error('Picker belongs to another team');
        press(fr('tl.attendance.check_out'));
        await waitFor(() => expect(document.body.textContent).toContain('dans une autre équipe'));
    });

    it('logistics in Spanish: a bin the server refuses', async () => {
        setCurrentLocale('es');
        failure.error = new Error('new row violates row-level security policy for table "bins"');
        render(<I18nProvider><BinsTab bins={[]} summary={{ emptyBins: 0, fullBins: 0, binsInTransit: 0, activeTractors: 0, pendingRequests: 0 } as LogisticsSummary} onAddBin={fail} /></I18nProvider>);
        const input = screen.getAllByRole('textbox')[0];
        fireEvent.change(input, { target: { value: 'B1' } });
        fireEvent.submit(input.closest('form')!);
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('permiso');
        expect(alert).not.toHaveTextContent(/row-level|violates/);
    });
});
