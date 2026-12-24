/** Avisos locales (visado, rechazo, transporte): una vez al día y en el idioma de la app */
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';

const rows = vi.hoisted(() => ({ hr_documents: [] as unknown[], qc_inspections: [] as unknown[], transport_requests: [] as unknown[] }));
vi.mock('@/services/supabase', () => {
    const from = (table: keyof typeof rows) => {
        const api: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows[table], error: null }).then(ok) };
        for (const m of ['select', 'eq', 'is', 'gte', 'lte', 'limit', 'order']) api[m] = () => api;
        return api;
    };
    return { supabase: { from } };
});
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { notificationService } from '../notification.service';
import { loadLocale, setCurrentLocale } from '@/i18n';

const shown: { title: string; body: string }[] = [];
const grades = (rejects: number, total: number) => Array.from({ length: total }, (_, i) => ({ grade: i < rejects ? 'reject' : 'A' }));

describe('local alerts', () => {
    beforeAll(() => loadLocale('es'));
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-15T00:00:00Z'));
        localStorage.clear();
        shown.length = 0;
        rows.hr_documents = []; rows.qc_inspections = []; rows.transport_requests = [];
        const Fake = vi.fn(function (this: { close: () => void }, title: string, o: { body: string }) { shown.push({ title, body: o.body }); this.close = vi.fn(); });
        vi.stubGlobal('Notification', Object.assign(Fake, { permission: 'granted' }));
        localStorage.setItem('harvestpro_notification_prefs', JSON.stringify({ enabled: true, types: { visa_expiry: true, qc_reject: true, transport: true, attendance: true } }));
    });
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); setCurrentLocale('en'); });

    it('a visa that ends this week is said once a day', async () => {
        rows.hr_documents = [{ id: 'd1', title: 'Work visa', expires_at: '2026-12-20' }];
        await notificationService.checkAlerts();
        await notificationService.checkAlerts();
        expect(shown).toHaveLength(1);
        vi.setSystemTime(new Date('2026-12-16T00:00:00Z'));
        await notificationService.checkAlerts();
        expect(shown).toHaveLength(2);
    });

    it('the reject rate comes back only if it gets worse', async () => {
        rows.qc_inspections = grades(16, 100);
        await notificationService.checkAlerts();
        rows.qc_inspections = grades(17, 100);
        await notificationService.checkAlerts();
        expect(shown).toHaveLength(1);
        rows.qc_inspections = grades(30, 100);
        await notificationService.checkAlerts();
        expect(shown).toHaveLength(2);
        expect(shown[1].body).toContain('30%');
    });

    it('a second transport request that waits is said, the first one is not repeated', async () => {
        rows.transport_requests = [{ id: 't1' }];
        await notificationService.checkAlerts();
        await notificationService.checkAlerts();
        expect(shown).toHaveLength(1);
        rows.transport_requests = [{ id: 't1' }, { id: 't2' }];
        await notificationService.checkAlerts();
        expect(shown).toHaveLength(2);
        expect(shown[1].body).toContain('2');
    });

    it('speaks the language of the app', async () => {
        setCurrentLocale('es');
        rows.hr_documents = [{ id: 'd1', title: 'Ana Singh', expires_at: '2026-12-20' }];
        rows.qc_inspections = grades(30, 100);
        rows.transport_requests = [{ id: 't1' }];
        await notificationService.checkAlerts();
        notificationService.sendTest();
        expect(shown).toHaveLength(4);
        const text = shown.map(s => `${s.title} ${s.body}`).join('\n');
        expect(text).toContain('Ana Singh: Visado hasta 20 dic');
        expect(text).not.toMatch(/Alert|Expiry|expires|today|request|Pending|waiting|working|Reject/);
    });
});
