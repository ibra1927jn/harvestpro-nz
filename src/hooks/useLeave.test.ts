/**
 * useLeaveOnDay — quién está de permiso hoy, en el pase de lista y Equipos.
 * Sin señal se sigue viendo con lo último que se leyó en ese móvil (el service
 * worker no guarda ausencias): solo quién y qué días, y solo para quien lo leyó.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const listOnDay = vi.hoisted(() => vi.fn());
vi.mock('@/services/leave.service', () => ({ leaveService: { listOnDay } }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { __resetLeaveCache, useLeaveOnDay } from './useLeave';
import { useHarvestStore } from '@/stores/useHarvestStore';

const away = (over: Record<string, unknown> = {}) => ({
    id: 'l1', picker_id: 'p1', start_date: '2026-10-20', end_date: '2026-10-22', half_day: false, status: 'approved', ...over,
});
const signIn = (id: string) => useHarvestStore.setState({ currentUser: { id, name: id, role: 'team_leader' } });
/** Otra apertura de la app: la memoria se pierde, el móvil no */
const reopen = () => __resetLeaveCache();
const offline = () => listOnDay.mockRejectedValue(new TypeError('Failed to fetch'));

beforeEach(() => {
    localStorage.clear();
    __resetLeaveCache();
    listOnDay.mockReset().mockResolvedValue([away()]);
    signIn('tl1');
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-21T09:00:00+13:00') });
    return () => { vi.useRealTimers(); };
});

describe('useLeaveOnDay', () => {
    it('does not ask for the type unless told to', async () => {
        const { result } = renderHook(() => useLeaveOnDay('o1'));
        await waitFor(() => expect(result.current.has('p1')).toBe(true));
        expect(listOnDay).toHaveBeenCalledWith('2026-10-21', 'o1', false);
        renderHook(() => useLeaveOnDay('o1', { withType: true }));
        await waitFor(() => expect(listOnDay).toHaveBeenCalledWith('2026-10-21', 'o1', true));
    });

    it('without signal shows the last list read on this phone', async () => {
        const first = renderHook(() => useLeaveOnDay('o1'));
        await waitFor(() => expect(first.result.current.has('p1')).toBe(true));
        first.unmount();
        reopen();
        offline();
        const { result } = renderHook(() => useLeaveOnDay('o1'));
        await waitFor(() => expect(result.current.has('p1')).toBe(true));
        // Al volver la señal se lee otra vez: no se queda con lo guardado
        listOnDay.mockResolvedValue([]);
        const later = renderHook(() => useLeaveOnDay('o1'));
        await waitFor(() => expect(listOnDay).toHaveBeenCalledTimes(3));
        await waitFor(() => expect(later.result.current.has('p1')).toBe(false));
    });

    it('while a slow connection answers, the last list read is already on screen', async () => {
        const first = renderHook(() => useLeaveOnDay('o1'));
        await waitFor(() => expect(first.result.current.has('p1')).toBe(true));
        first.unmount();
        reopen();
        let answer: (rows: unknown[]) => void = () => undefined;
        listOnDay.mockReturnValue(new Promise(resolve => { answer = resolve; }));
        const { result } = renderHook(() => useLeaveOnDay('o1'));
        await waitFor(() => expect(listOnDay).toHaveBeenCalledTimes(2));
        expect(result.current.has('p1')).toBe(true);
        // y manda lo que conteste el servidor
        answer([away({ id: 'l2', picker_id: 'p2' })]);
        await waitFor(() => expect([...result.current.keys()]).toEqual(['p2']));
    });

    it('someone whose leave is over is not shown as away from the saved list', async () => {
        const first = renderHook(() => useLeaveOnDay('o1'));
        await waitFor(() => expect(first.result.current.has('p1')).toBe(true));
        first.unmount();
        reopen();
        offline();
        vi.setSystemTime(new Date('2026-10-23T09:00:00+13:00'));
        const { result } = renderHook(() => useLeaveOnDay('o1'));
        await waitFor(() => expect(listOnDay).toHaveBeenCalledTimes(2));
        await new Promise(r => setTimeout(r, 20));
        expect(result.current.size).toBe(0);
    });

    it('the saved list is not shown to another person or orchard, and never holds the type', async () => {
        listOnDay.mockResolvedValue([away({ type: 'family_violence' })]);
        const first = renderHook(() => useLeaveOnDay('o1', { withType: true }));
        await waitFor(() => expect(first.result.current.has('p1')).toBe(true));
        first.unmount();
        expect(JSON.stringify({ ...localStorage })).not.toContain('family_violence');

        listOnDay.mockResolvedValue([away()]);
        const second = renderHook(() => useLeaveOnDay('o1'));
        await waitFor(() => expect(second.result.current.has('p1')).toBe(true));
        second.unmount();
        reopen();
        offline();
        signIn('tl2');
        const other = renderHook(() => useLeaveOnDay('o1'));
        await waitFor(() => expect(listOnDay).toHaveBeenCalledTimes(3));
        await new Promise(r => setTimeout(r, 20));
        expect(other.result.current.size).toBe(0);
        signIn('tl1');
        const otherOrchard = renderHook(() => useLeaveOnDay('o2'));
        await waitFor(() => expect(listOnDay).toHaveBeenCalledTimes(4));
        await new Promise(r => setTimeout(r, 20));
        expect(otherOrchard.result.current.size).toBe(0);
    });
});
