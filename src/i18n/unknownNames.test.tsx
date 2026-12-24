/** Quien no tiene nombre (o no se puede leer) salía «Unknown», «Direct Chat» o «Team» con la app en español. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale } from '@/i18n';
import { supabase } from '@/services/supabase';
import { buildChatGroups } from '@/context/messagingLogic';
import { simpleMessagingService } from '@/services/simple-messaging.service';
import { buildTimesheetEntry } from '@/services/payroll/timesheetLogic';
import { messagingRepository } from '@/repositories/messaging.repository';
import { attendanceRepository } from '@/repositories/attendance.repository';
import { rowRepository } from '@/repositories/row.repository';
import { userRepository2 } from '@/repositories/user.repository';
import { useRowHistory } from '@/hooks/useRowHistory';
import { useHarvestStore } from '@/stores/useHarvestStore';

/** Responde lo mismo a cualquier consulta de esa tabla */
const answer = (rows: Record<string, unknown[]>) => vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
    const chain: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows[table] ?? [], error: null }).then(ok) };
    for (const m of ['select', 'eq', 'is', 'in', 'not', 'or', 'gte', 'order', 'range', 'limit']) chain[m] = () => chain;
    return chain;
}) as never);

describe('a person without a name, with the app in Spanish', () => {
    beforeEach(async () => {
        await loadLocale('es');
        setCurrentLocale('es');
    });
    afterEach(() => { setCurrentLocale('en'); vi.restoreAllMocks(); });

    it('in the chat: the list, the messages and the people to write to', async () => {
        const chat = { type: 'direct', name: null, updated_at: null, created_by: null };
        const names = buildChatGroups({
            conversations: [{ ...chat, id: 'a', participant_ids: ['me', 'x'] }, { ...chat, id: 'b', participant_ids: ['me'] }] as never,
            me: 'me', profileMap: {}, lastMsgMap: {}, unreadMap: {},
        }).map(c => c.name);
        expect(names).toEqual(['Desconocido', 'Desconocido']);

        vi.spyOn(messagingRepository, 'getMessages').mockResolvedValue([{ id: 'm', content: 'x' }] as never);
        expect((await simpleMessagingService.getMessages('a'))[0].sender_name).toBe('Desconocido');

        answer({ users: [{ id: 'u', full_name: null, role: 'manager', is_active: true }] });
        expect(await simpleMessagingService.getDirectory()).toEqual({
            names: { u: 'Desconocido' }, contacts: [{ id: 'u', name: 'Desconocido', role: 'manager' }],
        });
    });

    it('in HR, in the timesheets and in the open shifts', async () => {
        answer({
            users: [{ id: 'u', full_name: null, role: 'manager', is_active: true }],
            daily_attendance: [{ id: 's', picker_id: 'p', date: '2026-10-12', check_in: null, pickers: null, orchards: null }],
        });
        expect(await userRepository2.getNamesByIds(['u'])).toEqual({ u: 'Desconocido' });
        expect((await userRepository2.getStaff())[0].full_name).toBe('Desconocido');
        expect((await attendanceRepository.getUnclosedPastShifts('2026-10-13'))[0].pickerName).toBe('Desconocido');
        expect(buildTimesheetEntry({ id: 's', picker_id: 'p', date: '2026-10-12', check_in: null, check_out: null } as never, undefined, undefined, '2026-10-13').picker_name).toBe('Desconocido');
    });

    it('in the row history: a leader who is not in the crew, and rows without a leader', async () => {
        const visit = { row_number: 1, side: null, status: 'moved', assigned_at: '2026-10-13T07:00:00+13:00', ended_at: null };
        vi.spyOn(rowRepository, 'getHistory').mockResolvedValue([{ ...visit, id: '1', team_leader_id: 'gone' }, { ...visit, id: '2', team_leader_id: null }] as never);
        useHarvestStore.setState({ orchard: { id: 'o1', name: 'O' } as never, crew: [] });
        const { result } = renderHook(() => useRowHistory('today'), { wrapper: I18nProvider });
        await waitFor(() => expect(result.current.teams.map(x => x.teamName)).toEqual(['Equipo', 'Sin jefe de equipo']));
    });
});
