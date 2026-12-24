/**
 * useSettings — Guardar ajustes (auditoría 23-10):
 *  - B5: no escribe la variedad («Cherry» por defecto en huertos de manzanas)
 *  - A4: no escribe piece_rate (el precio de hoy va en piece_rates, por día)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const updateHarvestSettings = vi.fn();
const raiseBucketsTarget = vi.fn();
vi.mock('@/services/settings.service', () => ({
    settingsService: {
        updateHarvestSettings: (...a: unknown[]) => updateHarvestSettings(...a),
        raiseBucketsTarget: (...a: unknown[]) => raiseBucketsTarget(...a),
        getHarvestSettings: vi.fn().mockResolvedValue(null),
    },
}));

import { supabase } from '@/services/supabase';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { useSettings } from './useSettings';

function orchardsQuery() {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'is', 'order']) q[m] = vi.fn(() => q);
    q.then = (ok?: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return q;
}

describe('useSettings — handleSave', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        updateHarvestSettings.mockReset().mockResolvedValue({ ok: true });
        raiseBucketsTarget.mockReset().mockResolvedValue(true);
        vi.spyOn(supabase, 'from').mockReturnValue(orchardsQuery() as never);
        act(() => {
            useHarvestStore.setState(s => ({
                orchard: { id: 'o1', name: 'Apples' },
                currentUser: { id: 'u1', name: 'M', role: 'manager' } as never,
                settings: { ...s.settings, piece_rate: 7.25, min_wage_rate: 23.95, min_buckets_per_hour: 4, target_tons: 40, variety: undefined },
            }));
        });
    });

    it('sin variedad guardada el formulario no inventa «Cherry»', () => {
        const { result } = renderHook(() => useSettings());
        expect(result.current.formData.variety).toBe('');
        expect(result.current.formData.piece_rate).toBe(7.25);
    });

    it('con los ajustes sin leer no guarda: escribiría los valores por defecto encima de los reales', async () => {
        act(() => useHarvestStore.setState({ dataStatus: 'failed' }));
        const { result } = renderHook(() => useSettings());
        act(() => result.current.handleChange('target_tons', 50));
        await act(async () => { await result.current.handleSave(); });
        expect(updateHarvestSettings).not.toHaveBeenCalled();
        expect(result.current.settingsUnread).toBe(true);
        act(() => useHarvestStore.setState({ dataStatus: 'ok' }));
    });

    it('distingue ajustes que nunca se leyeron (valores por defecto) de los últimos leídos', () => {
        act(() => useHarvestStore.setState({ dataStatus: 'failed' }));
        const { result } = renderHook(() => useSettings());
        expect(result.current.settingsNeverRead).toBe(true);
        act(() => useHarvestStore.setState(s => ({ settings: { ...s.settings, piece_rates: [] } })));
        expect(result.current.settingsNeverRead).toBe(false);
        act(() => useHarvestStore.setState(s => ({ dataStatus: 'ok', settings: { ...s.settings, piece_rates: undefined } })));
        expect(result.current.settingsNeverRead).toBe(false);
    });

    it('guardar no escribe variety ni piece_rate', async () => {
        const { result } = renderHook(() => useSettings());
        act(() => result.current.handleChange('target_tons', 50));
        await act(async () => { await result.current.handleSave(); });
        expect(updateHarvestSettings).toHaveBeenCalledTimes(1);
        const payload = updateHarvestSettings.mock.calls[0][1] as Record<string, unknown>;
        expect(payload).not.toHaveProperty('variety');
        expect(payload).not.toHaveProperty('piece_rate');
        // Solo lo que se tocó: antes iban también el mínimo por hora y la hora de inicio de la pantalla
        expect(payload).toEqual({ target_tons: 50 });
        expect(useHarvestStore.getState().settings.variety).toBeUndefined();
    });

    // «1,500» no se entiende y el campo vuelve a lo que había: decía «guardado» y lo mandaba otra vez
    it('un campo que vuelve a lo guardado no tiene nada que guardar', () => {
        const { result } = renderHook(() => useSettings());
        act(() => result.current.handleChange('target_tons', 1));
        expect(result.current.hasChanges).toBe(true);
        act(() => result.current.handleChange('target_tons', 40));
        expect(result.current.hasChanges).toBe(false);
        act(() => result.current.handleChange('shift_start_time', '06:30'));
        act(() => result.current.handleChange('target_tons', 40));
        expect(result.current.hasChanges).toBe(true);
    });

    it('volver al de antes mientras se guarda otro sigue pendiente', async () => {
        let finish: (v: { ok: true }) => void = () => {};
        updateHarvestSettings.mockReturnValue(new Promise(r => { finish = r; }));
        const { result } = renderHook(() => useSettings());
        act(() => result.current.handleChange('target_tons', 50));
        let saving: Promise<void> = Promise.resolve();
        act(() => { saving = result.current.handleSave(); });
        act(() => result.current.handleChange('target_tons', 40));
        await act(async () => { finish({ ok: true }); await saving; });
        expect([result.current.formData.target_tons, result.current.hasChanges]).toEqual([40, true]);
    });

    // offices-5: dos managers con los ajustes abiertos a la vez
    describe('dos personas a la vez', () => {
        const otherSaved = (fields: Record<string, unknown>) =>
            act(() => useHarvestStore.setState(s => ({ settings: { ...s.settings, ...fields } })));

        it('lo que guarda otra persona llega, y lo que se está escribiendo no se pierde', async () => {
            const { result } = renderHook(() => useSettings());
            act(() => result.current.handleChange('target_tons', 55));
            otherSaved({ shift_start_time: '06:00', target_tons: 60 });
            expect(result.current.formData.target_tons).toBe(55);
            expect(result.current.formData.shift_start_time).toBe('06:00');
            expect(result.current.hasChanges).toBe(true);
            await act(async () => { await result.current.handleSave(); });
            expect(updateHarvestSettings).toHaveBeenCalledWith('o1', { target_tons: 55 });
            // Ya guardado: lo siguiente que llegue vuelve a verse
            otherSaved({ target_tons: 70 });
            expect(result.current.formData.target_tons).toBe(70);
        });

        it('cambiar solo la hora no devuelve la meta ni el mínimo por hora que tenía la pantalla', async () => {
            const { result } = renderHook(() => useSettings());
            act(() => result.current.handleChange('shift_start_time', '06:30'));
            await act(async () => { await result.current.handleSave(); });
            expect(updateHarvestSettings).toHaveBeenCalledWith('o1', { shift_start_time: '06:30' });
            expect(useHarvestStore.getState().settings).toMatchObject({ shift_start_time: '06:30', target_tons: 40 });
        });

        it('lo escrito mientras se guarda sigue pendiente', async () => {
            let finish: (v: { ok: true }) => void = () => {};
            updateHarvestSettings.mockReturnValue(new Promise(r => { finish = r; }));
            const { result } = renderHook(() => useSettings());
            act(() => result.current.handleChange('target_tons', 50));
            let saving: Promise<void> = Promise.resolve();
            act(() => { saving = result.current.handleSave(); });
            act(() => result.current.handleChange('target_tons', 52));
            await act(async () => { finish({ ok: true }); await saving; });
            expect(result.current.formData.target_tons).toBe(52);
            expect(result.current.hasChanges).toBe(true);
        });

        it('al cambiar de huerto, lo escrito para el anterior no se queda en el nuevo', () => {
            const { result } = renderHook(() => useSettings());
            act(() => result.current.handleChange('target_tons', 55));
            act(() => useHarvestStore.setState(s => ({ orchard: { id: 'o2', name: 'B' }, settings: { ...s.settings, target_tons: 20 } })));
            expect([result.current.formData.target_tons, result.current.hasChanges]).toEqual([20, false]);
        });

        it('un fallo al guardar deja lo escrito para volver a intentarlo', async () => {
            updateHarvestSettings.mockResolvedValue({ ok: false, reason: 'No connection' });
            const { result } = renderHook(() => useSettings());
            act(() => result.current.handleChange('target_tons', 50));
            await act(async () => { await result.current.handleSave(); });
            expect([result.current.saveStatus, result.current.saveError]).toEqual(['error', 'No connection']);
            expect([result.current.formData.target_tons, result.current.hasChanges]).toEqual([50, true]);
        });
    });

    it('el mínimo por hora solo lo manda quien puede cambiarlo', async () => {
        const { result } = renderHook(() => useSettings());
        act(() => result.current.handleChange('min_wage_rate', 25));
        act(() => result.current.handleChange('target_tons', 50));
        await act(async () => { await result.current.handleSave(); });
        expect(updateHarvestSettings.mock.calls[0][1]).not.toHaveProperty('min_wage_rate');

        // Cada uno pone otro: el mismo que ya está guardado no es un cambio
        for (const [role, wage] of [['admin', 25], ['hr_admin', 26], ['payroll_admin', 27]] as const) {
            updateHarvestSettings.mockClear();
            act(() => useHarvestStore.setState({ currentUser: { id: 'u1', name: 'M', role } as never }));
            const { result: r } = renderHook(() => useSettings());
            expect(r.current.canEditMinWage).toBe(true);
            act(() => r.current.handleChange('min_wage_rate', wage));
            await act(async () => { await r.current.handleSave(); });
            expect(updateHarvestSettings).toHaveBeenCalledWith('o1', { min_wage_rate: wage });
        }
    });

    it('el objetivo de cubetas/hora que sube la pantalla sola al mínimo legal también se guarda', async () => {
        act(() => useHarvestStore.setState(s => ({ settings: { ...s.settings, min_buckets_per_hour: 2 } })));
        const { result } = renderHook(() => useSettings());
        act(() => result.current.handleChange('target_tons', 50));
        await act(async () => { await result.current.handleSave(); });
        // Aparte y solo hacia arriba: mandarlo junto devolvía a 4 el 7 que acababa de poner otra persona
        expect(updateHarvestSettings).toHaveBeenCalledWith('o1', { target_tons: 50 });
        expect(raiseBucketsTarget).toHaveBeenCalledWith('o1', 4);
        expect(useHarvestStore.getState().settings?.min_buckets_per_hour).toBe(4);
    });

    it('si otra persona ya puso un objetivo más alto, la subida automática no lo da por guardado', async () => {
        raiseBucketsTarget.mockResolvedValue(false);
        act(() => useHarvestStore.setState(s => ({ settings: { ...s.settings, min_buckets_per_hour: 2 } })));
        const { result } = renderHook(() => useSettings());
        act(() => result.current.handleChange('shift_start_time', '06:15'));
        await act(async () => { await result.current.handleSave(); });
        expect(useHarvestStore.getState().settings).toMatchObject({ shift_start_time: '06:15', min_buckets_per_hour: 2 });
        expect(result.current.saveStatus).toBe('saved');
    });

    it('sin subida automática no hay segunda escritura', async () => {
        const { result } = renderHook(() => useSettings());
        act(() => result.current.handleChange('min_buckets_per_hour', 7));
        await act(async () => { await result.current.handleSave(); });
        expect(updateHarvestSettings).toHaveBeenCalledWith('o1', { min_buckets_per_hour: 7 });
        expect(raiseBucketsTarget).not.toHaveBeenCalled();
    });

    it('setGeneralRate (precio de hoy del editor) no marca cambios y recalcula el mínimo de cubetas/hora', () => {
        const { result } = renderHook(() => useSettings());
        act(() => result.current.setGeneralRate(4));
        expect(result.current.formData.piece_rate).toBe(4);
        expect(result.current.complianceFloor).toBe(6); // ceil(23.95 / 4)
        expect(result.current.formData.min_buckets_per_hour).toBe(6);
        expect(result.current.hasChanges).toBe(false);
    });
});
