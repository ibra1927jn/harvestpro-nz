/**
 * useHarvestStore — Slim Orchestrator
 *
 * Refactored architecture:
 *   useHarvestStore.ts   — Pure composition (~70 lines)
 *   safeStorage.ts       — localStorage with quota handling
 *   storeSync.ts         — Hydration, delta sync, realtime subscriptions
 *   storeTypes.ts        — Shared type definitions
 *   slices/              — 7 domain slices (settings, crew, bucket, intelligence, row, orchardMap, ui)
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { supabase } from '@/services/supabase';
import { logger } from '@/utils/logger';
import { todayNZST } from '@/utils/nzst';
import { initCrypto } from '@/services/dbCrypto';

// Domain modules
import { safeStorage } from './safeStorage';
import { writeOnlyChanges } from './persistStorage';
import { flushLiveRecalculation } from './liveRecalculation';
import {
  hydrateFromRecovery,
  hydrateFromDexie,
  fetchOrchardData,
  loadedDay,
  setupRealtimeSubscriptions,
  type StoreGetter,
  type StoreSetter,
} from './storeSync';

// Slice imports
import { createSettingsSlice } from './slices/settingsSlice';
import { createCrewSlice } from './slices/crewSlice';
import { createBucketSlice } from './slices/bucketSlice';
import { createIntelligenceSlice } from './slices/intelligenceSlice';
import { createRowSlice } from './slices/rowSlice';
import { createOrchardMapSlice } from './slices/orchardMapSlice';
import { createUISlice } from './slices/uiSlice';

// Re-export types for backward compatibility
export type { HarvestStoreState, ScannedBucket, HarvestStats } from './storeTypes';
import type { HarvestStoreState } from './storeTypes';

// Module-level ref for visibility cleanup
let _visibilityHandler: (() => void) | null = null;
let _onlineHandler: (() => void) | null = null;
let _dayTimer: ReturnType<typeof setInterval> | null = null;
/** Cada cuánto se mira si ha cambiado el día (cada pantalla a su segundo: el de abrirla) */
const DAY_CHECK_MS = 60_000;

/** Carga del huerto del usuario: `done` cuando ya salió bien una vez */
interface OrchardLoad { orchardId?: string; done: boolean }

/**
 * Ponerse al día al desbloquear el móvil y al volver la red. Mientras el huerto
 * del usuario no se haya cargado nunca se vuelve a pedir ese (el que quedó
 * guardado en el móvil puede ser otro); después, el que esté en el store.
 * Devuelve lo que hay que hacer cuando el canal en vivo vuelve tras un corte.
 */
function registerCatchUpHandlers(get: StoreGetter, set: StoreSetter, load: OrchardLoad): { onLiveAgain: () => void } {
  const catchUp = async (light: boolean): Promise<void> => {
    try {
      const active = await fetchOrchardData(get, set, load.done ? undefined : load.orchardId, { catchUp: light });
      get().recalculateIntelligence();
      if (load.done || !active?.id) return;
      // Primera carga que sale bien (la inicial falló): ahora sí, tiempo real
      load.done = true;
      if (!document.hidden) setupRealtimeSubscriptions(active.id, get, set, onLiveAgain);
    } catch (e) {
      logger.warn('[Store] Catch-up failed, will retry on the next unlock or reconnection:', e);
    }
  };

  const onLiveAgain = (): void => {
    logger.info('[Store] Live channel back — catching up');
    void catchUp(false);
  };

  if (_visibilityHandler) document.removeEventListener('visibilitychange', _visibilityHandler);
  _visibilityHandler = () => {
    const id = get().orchard?.id;
    if (document.hidden) {
      if (!id) return;
      // Solo el canal del huerto (el que trae cada cubeta). Antes
      // removeAllChannels() cortaba también avisos, chat y logística,
      // y al volver solo se recuperaba este: tras el primer bloqueo de
      // pantalla el móvil dejaba de recibir avisos y mensajes en vivo.
      logger.info('[Store] Tab hidden — pausing orchard realtime');
      // Lo último que llegó en vivo, contado antes de cortar el canal
      flushLiveRecalculation();
      supabase
        .getChannels()
        .filter(ch => ch.topic.includes(`harvest-live-${id}`))
        .forEach(ch => supabase.removeChannel(ch));
    } else {
      logger.info('[Store] Tab visible — reconnecting realtime');
      if (id) setupRealtimeSubscriptions(id, get, set, onLiveAgain);
      // Ponerse al día solo con lo que cambia (cubetas, fichajes, filas, bins)
      void catchUp(true);
    }
  };
  document.addEventListener('visibilitychange', _visibilityHandler);

  // Vuelve la conexión: lo que llegó mientras no había red (cubetas
  // subidas por otros móviles, fichajes) no entró por tiempo real.
  if (_onlineHandler) window.removeEventListener('online', _onlineHandler);
  _onlineHandler = () => {
    logger.info('[Store] Back online — catching up');
    const id = get().orchard?.id;
    if (id && !document.hidden) setupRealtimeSubscriptions(id, get, set, onLiveAgain);
    void catchUp(false);
  };
  window.addEventListener('online', _onlineHandler);

  // Medianoche con la pantalla abierta (oficina, turno de noche): sin bloqueo ni
  // corte de red nada recargaba el día y las cubetas, horas y pago de ayer se
  // sumaban a los de hoy. Sin cobertura se queda lo de ayer y se vuelve a
  // intentar cada minuto. Bloqueado no hace nada: al desbloquear se pone al día.
  if (_dayTimer) clearInterval(_dayTimer);
  let loadingDay = false;
  _dayTimer = setInterval(() => {
    const day = loadedDay();
    if (loadingDay || document.hidden || !day || day === todayNZST()) return;
    logger.info('[Store] New day — loading it');
    loadingDay = true;
    void catchUp(false).finally(() => { loadingDay = false; });
  }, DAY_CHECK_MS);
  return { onLiveAgain };
}

export const useHarvestStore = create<HarvestStoreState>()(
  persist(
    (set, get, api) => ({
      // === SLICES ===
      ...createSettingsSlice(set, get, api),
      ...createCrewSlice(set, get, api),
      ...createBucketSlice(set, get, api),
      ...createIntelligenceSlice(set, get, api),
      ...createRowSlice(set, get, api),
      ...createOrchardMapSlice(set, get, api),
      ...createUISlice(set, get, api),

      // === ORCHESTRATOR STATE ===
      currentUser: null,
      inventory: [],
      orchard: null,
      dataStatus: 'loading',
      serverTimestamp: null,
      clockSkew: 0,
      simulationMode: false,
      dayClosed: false,
      dayClosedOn: null,
      lastSyncAt: null,
      recentQcInspections: [],
      recentTimesheetUpdates: [],
      attendanceChangedAt: 0,
      loadState: {},

      // === ORCHESTRATOR ACTIONS ===
      setGlobalState: data => set(data),
      setDayClosed: closed => set({ dayClosed: closed, dayClosedOn: todayNZST() }),
      reset: () => set({ buckets: [], lastScanTime: null }),
      setSimulationMode: enabled => {
        set({ simulationMode: enabled });
        logger.info(`[Store] Simulation mode ${enabled ? 'ENABLED' : 'DISABLED'}`);
      },

      // === FETCH GLOBAL DATA ===
      fetchGlobalData: async (orchardId?: string) => {
        logger.info('[Store] Fetching global data...', orchardId ? `for orchard ${orchardId}` : '');
        // Derivar ya la clave de cifrado (PBKDF2): el primer escaneo no espera por ella
        void initCrypto();
        hydrateFromRecovery(set);
        await hydrateFromDexie(set);
        // Antes de cargar: si esta primera carga falla (app abierta sin cobertura),
        // al volver la red o desbloquear el móvil se intenta otra vez. Antes solo se
        // registraban con la carga hecha y había que cerrar y abrir la app.
        const load: OrchardLoad = { orchardId, done: false };
        const { onLiveAgain } = registerCatchUpHandlers(get, set, load);
        try {
          const activeOrchard = await fetchOrchardData(get, set, orchardId);
          get().recalculateIntelligence();
          if (activeOrchard?.id) {
            load.done = true;
            setupRealtimeSubscriptions(activeOrchard.id, get, set, onLiveAgain);
          }
        } catch (error) {
          logger.error('[Store] Error fetching global data:', error);
        }
      },
    }),
    {
      name: 'harvest-pro-storage',
      storage: writeOnlyChanges(createJSONStorage(() => safeStorage)),
      partialize: state => ({
        settings: state.settings,
        orchard: state.orchard,
        crew: state.crew,
        currentUser: state.currentUser,
        simulationMode: state.simulationMode,
        clockSkew: state.clockSkew,
        lastSyncAt: state.lastSyncAt,
        rowAssignments: state.rowAssignments,
      }),
    }
  )
);
