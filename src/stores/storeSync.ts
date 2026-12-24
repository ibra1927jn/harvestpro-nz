/**
 * storeSync — Sync logic extracted from useHarvestStore (I/O: Supabase, Dexie)
 *   La lógica pura (delta, fusiones, mapeos) está en storeSyncLogic.ts
 *   hydrateFromRecovery    — Recover crash-saved buckets from localStorage
 *   hydrateFromDexie       — Recover pending buckets from IndexedDB
 *   fetchOrchardData       — Delta/full sync with Supabase
 *   setupRealtimeSubscriptions — Supabase real-time channels
 */
import { supabase } from '@/services/supabase';
import { offlineService } from '@/services/offline.service';
import { phoneAheadBy } from '@/services/storedSession';
import { logger } from '@/utils/logger';
import { todayNZST, nzMidnight, nzDayRangeMs } from '@/utils/nzst';
import { queryClient, queryKeys } from '@/config/queryClient';
import { fetchAllRows } from '@/utils/fetchAllRows';
import type { BucketRecord, Picker } from '@/types';
import type { HarvestStoreState, ScannedBucket } from './storeTypes';
import { storeSyncRepository } from '@/repositories/store-sync.repository';
import { pieceRatesRepository } from '@/repositories/piece-rates.repository';
import { dayClosureRepository } from '@/repositories/day-closure.repository';
import { reloadWhenLiveAgain } from '@/utils/liveAgain';
import { pieceRateOn } from '@/services/harvestMetrics/pay';
import { defaultSettings } from './slices/settingsSlice';
import { flushLiveRecalculation, scheduleLiveRecalculation } from './liveRecalculation';
import { isWithoutOrchard } from '@/config/orchardAccess';
import { savedCopyAt } from '@/services/savedCopy';
import { ALL_READ, markLoad } from './loadState';
import {
  applyAttendanceChanges,
  applyAttendanceRecord,
  applyHarvestSettingsChange,
  applyElsewhere,
  applyPresence,
  elsewhereFromPresence,
  refreshPresenceOf,
  applyRowAssignmentEvent,
  deltaSinceISO,
  mapPickerWithAttendance,
  mergeBins,
  mergeBucketDelta,
  mergeCrewDelta,
  teamsChanged,
  resolveRowAssignments,
  shouldUseDelta,
  type AttendanceRecord,
  type OpenShiftElsewhere,
  type PickerWithAttendance,
  type PresenceRow,
  type ServerRowAssignment,
} from './storeSyncLogic';

// Compatibilidad: attendanceFields vivía aquí
export { attendanceFields } from './storeSyncLogic';

export type StoreSetter = (
  partial: Partial<HarvestStoreState> | ((state: HarvestStoreState) => Partial<HarvestStoreState>)
) => void;
export type StoreGetter = () => HarvestStoreState;

/* ── Hydration ────────────────────────────── */

export function hydrateFromRecovery(set: StoreSetter): void {
  try {
    const recoveryData = localStorage.getItem('harvest-pro-recovery');
    if (recoveryData) {
      const parsed = JSON.parse(recoveryData);
      const recoveredBuckets = parsed?.state?.buckets || [];
      if (recoveredBuckets.length > 0) {
        set(state => {
          const existingIds = new Set(state.buckets.map(b => b.id));
          const uniqueRecovered = recoveredBuckets.filter(
            (b: ScannedBucket) => !existingIds.has(b.id)
          );
          if (uniqueRecovered.length > 0) {
            logger.info(`[Store] Recovered ${uniqueRecovered.length} buckets from crash backup`);
            return { buckets: [...uniqueRecovered, ...state.buckets] };
          }
          return state;
        });
      }
      localStorage.removeItem('harvest-pro-recovery');
      logger.info('[Store] Recovery data consumed and cleared');
    }
  } catch (e) {
    logger.error('[Store] Failed to hydrate from recovery:', e);
    localStorage.removeItem('harvest-pro-recovery');
  }
}

export async function hydrateFromDexie(set: StoreSetter): Promise<void> {
  try {
    const pendingBuckets = await offlineService.getPendingBuckets();
    if (pendingBuckets && pendingBuckets.length > 0) {
      set(state => {
        const existingIds = new Set(state.buckets.map(b => b.id));
        const uniquePending = pendingBuckets
          .filter(b => !existingIds.has(String(b.id)))
          .map(pb => ({ ...pb, id: String(pb.id), synced: false }));
        if (uniquePending.length > 0) {
          logger.info(`[Store] Hydrated ${uniquePending.length} pending buckets from Dexie`);
          return { buckets: [...uniquePending, ...state.buckets] };
        }
        return state;
      });
    }
  } catch (e) {
    logger.error('[Store] Failed to hydrate from Dexie:', e);
  }
}

/* ── Fetch Orchard Data (Delta/Full Sync) ── */

/**
 * Huerto y día cuyas cubetas ya están en memoria en esta sesión (no se guarda
 * en el navegador: tras recargar la app hay que volver a bajarlas).
 */
let bucketsLoadedKey: string | null = null;

/** Día (NZ) de los datos que hay en memoria; null si aún no se ha podido cargar ninguno */
export const loadedDay = (): string | null => bucketsLoadedKey?.split('|')[1] ?? null;

/** Cada cuánto, como mucho, se vuelven a pedir los bins al desbloquear el móvil */
export const BINS_REFRESH_MS = 5 * 60_000;
let binsLoadedAt = 0;
/** Los ajustes de pago no se pudieron leer: el siguiente refresco los vuelve a pedir */
let settingsUnread = false;

export async function fetchOrchardData(
  get: StoreGetter,
  set: StoreSetter,
  orchardId?: string | null,
  opts: { catchUp?: boolean } = {}
): Promise<{ id: string; name?: string; total_rows?: number } | null> {
  const state = get();
  if (isWithoutOrchard(state.currentUser)) {
    // Ni el que tenía ni «el primero» de la lista
    stopOrchardRealtime();
    set({ orchard: null, crew: [], bucketRecords: [], rowAssignments: [], inventory: [], lastSyncAt: null, loadState: ALL_READ, dataStatus: 'ok' });
    return null;
  }
  const lastSync = state.lastSyncAt;
  // Con la hora del servidor: con el reloj adelantado, lo que subían los demás mientras el
  // móvil estaba bloqueado quedaba «antes» de la última carga y no se pedía nunca
  const now = new Date(Date.now() - phoneAheadBy()).toISOString();
  const today = todayNZST();
  const useDelta = shouldUseDelta({
    lastSyncAt: lastSync,
    todayNZ: today,
    crewCount: state.crew.length,
    bucketCount: state.bucketRecords.length,
    bucketsLoaded: bucketsLoadedKey === `${orchardId ?? state.orchard?.id ?? ''}|${today}`,
  });

  // Al desbloquear el móvil (catchUp) solo se pide lo que cambia durante el día:
  // huerto y bloques/filas ya están en memoria. En el campo el
  // teléfono se bloquea y desbloquea decenas de veces al día y cada vez se
  // repetían 11 consultas (prueba de carga 2026-10-21).
  const light = !!opts.catchUp && useDelta && !settingsUnread && !!state.orchard?.id && !orchardId;
  let activeOrchard: ActiveOrchard;
  let settingsRead: Promise<void> | undefined;
  if (light) {
    activeOrchard = state.orchard as ActiveOrchard;
    // A la vez que la cuadrilla y las cubetas: no las retrasa
    settingsRead = refreshSettings(get, set, state.orchard!.id, today);
  } else {
    let settings: Awaited<ReturnType<typeof storeSyncRepository.getSettings>> = null;
    let unread = false;
    try {
      activeOrchard = await loadActiveOrchard(orchardId ?? state.orchard?.id, state.orchard);
    } catch (e) {
      if (get().orchard?.id === state.orchard?.id) markUnread(get, set);
      throw e;
    }
    try {
      if (activeOrchard) settings = await storeSyncRepository.getSettings(activeOrchard.id);
    } catch (e) {
      // Se quedan los últimos precios conocidos, y la pantalla dice que no se ha podido leer
      logger.warn('[Sync] Pay settings could not be read — keeping the last known ones:', e);
      unread = true;
    }
    // A la persona la cambiaron de huerto mientras tanto y el nuevo ya está cargado: este no lo pisa
    const current = get().orchard;
    if (current?.id !== state.orchard?.id && current?.id !== activeOrchard?.id) return current;
    const switched = !!state.orchard?.id && state.orchard.id !== activeOrchard?.id;
    // Precios, mínimo y meta son de cada huerto: los del anterior no valen para este
    const known = switched ? defaultSettings : get().settings;
    if (settings && settings.piece_rates === null) {
      settings = withKnownRates(settings, known.piece_rates, activeOrchard?.id, today);
      unread = true;
    }
    settingsUnread = unread;
    set({
      orchard: activeOrchard,
      settings: settings || known,
      // Cuadrilla, cubetas y bloques en memoria son de otro huerto: fuera aunque la carga de abajo falle
      ...(switched
        ? {
            crew: [], bucketRecords: [], lastSyncAt: null, dataStatus: 'loading' as const, loadState: {},
            orchardBlocks: [], rowTargets: {}, selectedBlockId: null, blocksStatus: 'loading' as const,
          }
        : {}),
    });
    if (!activeOrchard) {
      // La empresa aún no tiene ningún huerto: no hay nada que leer, y por tanto nada que falle
      set({ dataStatus: 'ok', blocksStatus: 'ok', loadState: ALL_READ });
      return null;
    }
  }

  // Medianoche NZ real (desfase vigente a medianoche: el día del cambio de
  // hora no es el de ahora), independiente del timezone del dispositivo
  const startOfDayNZ = nzMidnight(today);
  const orchardKey = activeOrchard?.id ?? '';
  // Una carga lenta del huerto anterior acababa después de la del nuevo: el runner se
  // quedaba con la cuadrilla de uno y apuntaba las cubetas en el otro
  const isCurrent = () => (get().orchard?.id ?? '') === orchardKey;
  const setIfCurrent: StoreSetter = partial => { if (isCurrent()) set(partial); };

  let teamRead = true;
  try {
    await loadCrewAndBuckets({ set: setIfCurrent, orchardKey, today, startOfDayNZ, useDelta, lastSync, now });
    if (isCurrent()) {
      const previousDay = loadedDay();
      bucketsLoadedKey = `${orchardKey}|${today}`;
      // El pase de lista abierto tampoco se relee solo al desbloquear: seguía con los fichajes de ayer
      if (previousDay && previousDay !== today) void queryClient.invalidateQueries({ queryKey: queryKeys.attendance.all });
    }
  } catch (syncError) {
    logger.warn('[Sync] Delta/full sync failed — falling back to simple fetch:', syncError);
    teamRead = await loadSimple(setIfCurrent, orchardKey, today, startOfDayNZ);
  }
  if (isCurrent()) {
    // Antes de darlo por leído, las cubetas de cada uno: con red lenta salían a 0 hasta
    // que llegaban filas, bins y bloques
    get().recalculateIntelligence();
    markLoad(set, teamRead, 'team');
    set({ dataStatus: get().loadState.team === 'ok' && !settingsUnread ? 'ok' : 'failed' });
  }

  if (activeOrchard?.id) {
    // Día cerrado: se lee siempre (una fila); así el TL y el runner lo saben al abrir
    await loadDayClosure(setIfCurrent, activeOrchard.id, today);
    await Promise.all([
      loadShiftsElsewhere(get, setIfCurrent, activeOrchard.id, today),
      dropTakenOut(get, setIfCurrent, activeOrchard.id),
    ]);
    if (!isCurrent()) return get().orchard;
    if (!light || get().blocksStatus === 'failed') await get().fetchBlocks(activeOrchard.id);
    await loadRowAssignments(get, setIfCurrent, activeOrchard.id);
    // Bins: al desbloquear solo si hace más de BINS_REFRESH_MS (los bins no
    // llegan por realtime y cambian poco; era la consulta que más datos bajaba
    // de cada team leader en la prueba de carga de temporada)
    if (!light || Date.now() - binsLoadedAt > BINS_REFRESH_MS) {
      await loadBins(setIfCurrent, activeOrchard.id);
      binsLoadedAt = Date.now();
    }
  }

  await settingsRead;
  // Quien llama abre el tiempo real del huerto que devolvemos: nunca el anterior
  return isCurrent() ? activeOrchard : get().orchard;
}

type ReadSettings = NonNullable<Awaited<ReturnType<typeof storeSyncRepository.getSettings>>>;

/** Solo faltan los precios de hoy: siguen los últimos conocidos, no «sin precios por variedad» */
function withKnownRates(read: ReadSettings, rates: HarvestStoreState['settings']['piece_rates'], orchardId: string | undefined, today: string): ReadSettings {
  return { ...read, piece_rates: rates, piece_rate: pieceRateOn(rates ?? [], orchardId, null, today, read.piece_rate) };
}

/**
 * Precio, mínimo y metas al desbloquear: con la pantalla apagada el canal en vivo está
 * cortado, y el team leader seguía diciendo el precio de antes. El store solo cambia si
 * algo cambió (si no, borraría lo que un manager está escribiendo en Ajustes).
 */
async function refreshSettings(get: StoreGetter, set: StoreSetter, orchardId: string, today: string): Promise<void> {
  const known = get().settings;
  try {
    const read = await storeSyncRepository.getSettings(orchardId);
    // Cambiaron mientras tanto (huerto, o lo que acaba de guardar el manager): lo leído es más viejo
    if (!read || get().orchard?.id !== orchardId || get().settings !== known) return;
    const settings = read.piece_rates === null ? withKnownRates(read, known.piece_rates, orchardId, today) : read;
    if (JSON.stringify(settings) === JSON.stringify(known)) return;
    set({ settings });
    get().recalculateIntelligence();
  } catch (e) {
    logger.warn('[Sync] Pay settings could not be read on unlock — keeping the last known ones:', e);
  }
}

/**
 * Carga simple cuando la normal falla. Lo que tampoco se pueda leer se queda
 * como estaba: antes, bloquear y desbloquear el móvil sin cobertura vaciaba la
 * cuadrilla y el runner ya no podía apuntar cubetas («not checked in»).
 * Devuelve si se pudo leer todo.
 */
async function loadSimple(set: StoreSetter, orchardKey: string, today: string, startOfDayNZ: string): Promise<boolean> {
  const [people, bucketsData] = await Promise.all([
    fetchAllRows<PickerWithAttendance>((from, to) =>
      storeSyncRepository.getPickersQuery(orchardKey, today).order('id').range(from, to)
    ).catch(() => null),
    fetchAllRows<BucketRecord>((from, to) =>
      storeSyncRepository.getBucketRecordsQuery(orchardKey, startOfDayNZ).is('deleted_at', null).order('id').range(from, to)
    ).catch(() => null),
  ]);
  const crew = people?.map(mapPickerWithAttendance) ?? null;
  if (!crew && !bucketsData) {
    // Sin red: lastSyncAt tampoco cambia, así el próximo delta trae todo lo de este hueco
    logger.warn('[Sync] Nothing could be read — keeping the data already on this device');
    return false;
  }
  set({
    ...(crew ? { crew } : {}),
    // Sin repetidas (un escaneo que entra entre dos páginas) ni borradas
    ...(bucketsData ? { bucketRecords: mergeBucketDelta([], bucketsData) } : {}),
    lastSyncAt: null,
  });
  logger.info(`[Sync] Fallback load: ${crew?.length ?? 'kept'} pickers, ${bucketsData?.length ?? 'kept'} buckets`);
  return !!crew && !!bucketsData;
}

/** Ni el huerto se ha podido leer: tampoco hay gente, cubetas, filas, bins ni bloques nuevos */
function markUnread(get: StoreGetter, set: StoreSetter): void {
  markLoad(set, false, 'team', 'rows', 'bins', 'blocks');
  set({ dataStatus: 'failed', ...(get().blocksStatus === 'loading' ? { blocksStatus: 'failed' as const } : {}) });
}

type ActiveOrchard = { id: string; name?: string; total_rows?: number } | null;

/** PostgREST: la petición llegó y no hay ninguna fila (no existe o no es visible) */
const NO_ROWS = 'PGRST116';

/**
 * Huerto pedido (el del usuario, desde OrchardDataBootstrap); si no se pasa,
 * el que ya está cargado (refrescos tras una acción); solo en último caso el primero.
 * Si la lectura falla (sin red) se queda el que está en el móvil si es el mismo;
 * nunca se cambia a otro huerto en silencio: las cubetas irían con ese huerto y
 * la base de datos las rechaza.
 */
async function loadActiveOrchard(
  targetOrchardId: string | undefined | null,
  current: ActiveOrchard
): Promise<ActiveOrchard> {
  if (!targetOrchardId) return storeSyncRepository.getFirstOrchard();
  const { data, error } = await supabase.from('orchards').select('*').eq('id', targetOrchardId).single();
  if (data) return data;
  if (error && error.code !== NO_ROWS) {
    if (current?.id === targetOrchardId) return current;
    throw error;
  }
  return storeSyncRepository.getFirstOrchard();
}

/** Cubetas de hoy que cambiaron desde la última carga (por páginas, como la carga entera) */
const changedBuckets = (orchardId: string, startOfDayNZ: string, lastSync: string): Promise<BucketRecord[]> =>
  fetchAllRows<BucketRecord>((from, to) =>
    storeSyncRepository
      .getBucketRecordsQuery(orchardId, startOfDayNZ)
      .gte('updated_at', deltaSinceISO(lastSync))
      .order('id')
      .range(from, to)
  );

/**
 * Cubetas y fichajes que entraron entre la carga y la apertura del canal: no venían en
 * una ni en otro, y una pantalla que no se bloquea (la oficina) no los veía en todo el
 * día. true = había algo.
 */
async function readLiveGap(orchardId: string, get: StoreGetter, set: StoreSetter): Promise<boolean> {
  const { lastSyncAt } = get();
  const isCurrent = () => get().orchard?.id === orchardId;
  if (!lastSyncAt || !isCurrent() || document.hidden) return false;
  try {
    const today = todayNZST();
    const [buckets, shifts] = await Promise.all([
      changedBuckets(orchardId, nzMidnight(today), lastSyncAt),
      storeSyncRepository.getAttendanceChanges(orchardId, today, deltaSinceISO(lastSyncAt)),
    ]);
    if (buckets.length + shifts.length === 0 || !isCurrent()) return false;
    set(s => ({
      bucketRecords: mergeBucketDelta(s.bucketRecords, buckets),
      crew: applyAttendanceChanges(s.crew, shifts),
    }));
    return true;
  } catch (e) {
    logger.warn('[Sync] Could not read what arrived before the live channel opened:', e);
    return false;
  }
}

/** Pickers con sus fichajes de hoy + cubetas de hoy, por delta o carga completa */
async function loadCrewAndBuckets(p: {
  set: StoreSetter;
  orchardKey: string;
  today: string;
  startOfDayNZ: string;
  useDelta: boolean;
  lastSync: string | null | undefined;
  now: string;
}): Promise<void> {
  const { set, orchardKey, today, startOfDayNZ, useDelta, lastSync, now } = p;
  logger.info(useDelta ? `[Sync] Delta mode: fetching changes since ${deltaSinceISO(lastSync!)}` : '[Sync] Full mode: downloading all active records');
  const peoplePromise = fetchAllRows<PickerWithAttendance>((from, to) => {
    const query = storeSyncRepository.getPickersQuery(orchardKey, today, { onlyStaff: !useDelta });
    return (useDelta ? query.gte('updated_at', deltaSinceISO(lastSync!)) : query).order('id').range(from, to);
  });

  // Por páginas, también el delta: PostgREST devuelve como mucho 1000 filas por
  // petición. Un móvil que estuvo bloqueado una hora en un huerto que hace
  // ~400 cubetas/h pedía un delta de más de 1000 y el resto se perdía sin aviso
  // (prueba de carga 2026-10-21).
  const bucketsPromise = useDelta
    ? changedBuckets(orchardKey, startOfDayNZ, lastSync!).then(data => ({ data, error: null }))
    : fetchAllRows<BucketRecord>((from, to) =>
        storeSyncRepository
          .getBucketRecordsQuery(orchardKey, startOfDayNZ)
          .is('deleted_at', null)
          .order('id')
          .range(from, to)
      ).then(data => ({ data, error: null }));
  // Fichar no cambia updated_at de la persona: sin esto, quien tenía el móvil
  // bloqueado no veía las entradas y salidas de ese rato
  const attendancePromise = useDelta
    ? storeSyncRepository.getAttendanceChanges(orchardKey, today, deltaSinceISO(lastSync!))
    : Promise.resolve([] as AttendanceRecord[]);
  const [people, bucketsRes, attendanceChanges] = await Promise.all([peoplePromise, bucketsPromise, attendancePromise]);
  if (bucketsRes.error) throw bucketsRes.error;

  // Contestado con la copia del móvil: el próximo delta trae todo desde esa copia, no desde ahora
  const copyAt = savedCopyAt('pickers', 'bucket_records', ...(useDelta ? ['daily_attendance'] : []));
  const lastSyncAt = copyAt ? new Date(copyAt - phoneAheadBy()).toISOString() : now; // la fechó este móvil

  if (useDelta) {
    let moved = false;
    // Sobre lo que hay ahora, no sobre lo del principio: borraba lo que llegó en vivo mientras tanto
    set(s => {
      moved = teamsChanged(s.crew, people);
      return {
        crew: applyAttendanceChanges(
          mergeCrewDelta(s.crew, people),
          attendanceChanges
        ),
        bucketRecords: mergeBucketDelta(s.bucketRecords, bucketsRes.data as BucketRecord[]),
        lastSyncAt,
      };
    });
    // RRHH pasó a alguien a otro equipo: su team leader nuevo no lo veía en el pase de lista
    if (moved) void queryClient.invalidateQueries({ queryKey: queryKeys.pickers.all });
    logger.info(
      `[Sync] Delta applied: ${people.length} pickers, ${bucketsRes.data.length} buckets`
    );
  } else {
    // Sin repetidas: un escaneo que entra entre dos páginas empuja una fila a la siguiente
    set({ crew: people.map(mapPickerWithAttendance), bucketRecords: mergeBucketDelta([], bucketsRes.data), lastSyncAt });
    logger.info(`[Sync] Full load: ${people.length} pickers, ${bucketsRes.data.length} buckets`);
  }
}

/**
 * ¿Está cerrado hoy? (day_closures). Antes solo vivía en memoria del manager:
 * tras recargar se podía cerrar otra vez y el TL y el runner no se enteraban.
 */
async function loadDayClosure(set: StoreSetter, orchardId: string, today: string): Promise<void> {
  try {
    const closure = await dayClosureRepository.getForDate(orchardId, today);
    set({ dayClosed: closure?.status === 'closed', dayClosedOn: today });
  } catch (e) {
    logger.warn('[Sync] Could not read the day closure:', e);
    // Sin red vale lo último que se supo, pero solo si era de hoy: el cierre de
    // ayer bloqueaba los escaneos de la mañana siguiente
    set(s => (s.dayClosed && s.dayClosedOn !== today ? { dayClosed: false } : s));
  }
}

/**
 * Roles que leen los fichajes de todo el huerto (RLS de daily_attendance,
 * migración 20261024021000). El resto (team leader fuera de su equipo, runner,
 * QC, logística) sabe quién está fichado por presence_today, sin horas ni pago,
 * y no recibe los fichajes por tiempo real: se relee cada PRESENCE_REFRESH_MS.
 */
const FULL_ATTENDANCE_ROLES: ReadonlySet<string> = new Set(['admin', 'manager', 'hr_admin', 'payroll_admin']);
export const PRESENCE_REFRESH_MS = 60_000;

export function needsPresence(role: string | null | undefined): boolean {
  return !role || !FULL_ATTENDANCE_ROLES.has(role);
}

/**
 * ¿«Ahora en otro huerto» solo por presence_today? El manager lee los fichajes
 * de su huerto, no los de otros (migración 20261027070000): de allí solo sabe
 * el nombre del huerto, sin horas.
 */
export function elsewhereFromPresenceOnly(role: string | null | undefined): boolean {
  return role === 'manager';
}

/**
 * Quién está trabajando ahora en otro huerto (la gente rota entre huertos) y,
 * para quien no lee todos los fichajes, la presencia de hoy (presence_today).
 * El TL ve los tramos de su equipo en otro huerto; la oficina, todos; el
 * manager, solo el nombre del huerto (presence_today).
 */
export async function loadShiftsElsewhere(get: StoreGetter, set: StoreSetter, orchardId: string, today: string): Promise<void> {
  const role = get().currentUser?.role;
  const presenceOnly = elsewhereFromPresenceOnly(role);
  const withPresence = needsPresence(role) || presenceOnly;
  const [visible, presence] = await Promise.all([
    (async (): Promise<OpenShiftElsewhere[]> => {
      if (presenceOnly) return [];
      try {
        return await storeSyncRepository.getOpenShiftsElsewhere(orchardId, today);
      } catch (e) {
        logger.warn('[Sync] Could not load shifts in other orchards:', e);
        return [];
      }
    })(),
    (async (): Promise<PresenceRow[] | null> => {
      if (!withPresence) {
        markLoad(set, true, 'presence');
        return null;
      }
      try {
        const rows = await storeSyncRepository.getPresenceToday(orchardId);
        markLoad(set, true, 'presence');
        return rows;
      } catch (e) {
        logger.warn('[Sync] Could not load presence:', e);
        // Nunca 'stale': la plantilla recién bajada viene sin fichajes, no queda copia de antes
        set(s => ({ loadState: { ...s.loadState, presence: 'failed' } }));
        return null;
      }
    })(),
  ]);
  if (presenceOnly) {
    // El manager tiene los fichajes de su huerto: de presence_today solo «en otro huerto»
    set(s => ({ crew: applyElsewhere(s.crew, presence ? elsewhereFromPresence(presence) : []) }));
    return;
  }
  setPresence(set, visible, presence);
}

function setPresence(set: StoreSetter, visible: OpenShiftElsewhere[], presence: PresenceRow[] | null): void {
  const seen = new Set(visible.map(v => v.picker_id));
  const elsewhere = presence
    ? [...visible, ...elsewhereFromPresence(presence).filter(e => !seen.has(e.picker_id))]
    : visible;
  set(s => ({ crew: applyElsewhere(presence ? applyPresence(s.crew, presence) : s.crew, elsewhere) }));
}

/** Relee solo la presencia (sin red o con error: se queda la anterior) */
export async function refreshPresence(get: StoreGetter, set: StoreSetter, orchardId: string): Promise<void> {
  try {
    const presence = await storeSyncRepository.getPresenceToday(orchardId);
    if (get().orchard?.id !== orchardId) return;
    set(s => ({ crew: refreshPresenceOf(s.crew, presence) }));
    markLoad(set, true, 'presence');
    get().recalculateIntelligence();
  } catch (e) {
    logger.warn('[Sync] Could not refresh presence:', e);
    if (get().orchard?.id === orchardId) markLoad(set, false, 'presence');
  }
}

/**
 * Cubetas de hoy que el manager quitó de la paga. Runner, calidad, logística y los demás
 * equipos no pueden leer las borradas (RLS): ni el delta ni el canal en vivo se lo decían y
 * seguían contando en su pantalla y en su bin. Sin respuesta se queda lo que había.
 */
export async function dropTakenOut(get: StoreGetter, set: StoreSetter, orchardId: string): Promise<void> {
  if (!needsPresence(get().currentUser?.role)) return;
  try {
    const gone = new Set(await storeSyncRepository.getBucketsTakenOut(orchardId));
    // Lo que aún no consta subido se queda: es de la cola
    const stays = (b: ScannedBucket) => !b.synced || !gone.has(b.id);
    const { bucketRecords, buckets } = get();
    if (get().orchard?.id !== orchardId || (buckets.every(stays) && !bucketRecords.some(b => gone.has(b.id)))) return;
    set(s => ({ bucketRecords: s.bucketRecords.filter(b => !gone.has(b.id)), buckets: s.buckets.filter(stays) }));
    get().recalculateIntelligence();
  } catch (e) {
    logger.warn('[Sync] Could not read which buckets were taken out:', e);
  }
}

/**
 * El team leader pasó a alguien a otra fila, o RRHH corrigió su nombre o su ID: pickers no llega
 * en vivo, y el runner seguía con lo de antes. Se pide lo cambiado en los últimos minutos (al
 * volver la señal o desbloquear, el delta trae el resto).
 */
async function refreshChangedPeople(get: StoreGetter, set: StoreSetter, orchardId: string): Promise<void> {
  if (get().currentUser?.role !== 'runner') return;
  try {
    const since = new Date(Date.now() - phoneAheadBy() - 3 * PRESENCE_REFRESH_MS).toISOString();
    const now = new Map((await storeSyncRepository.getPeopleChangedSince(since))
      .map(({ name, picker_id, current_row, id }) => [id, { name, picker_id, current_row: current_row ?? 0 }]));
    const changed = (p: Picker) => Object.entries(now.get(p.id) ?? {}).some(([key, value]) => p[key as keyof Picker] !== value);
    if (get().orchard?.id !== orchardId || !get().crew.some(changed)) return;
    set(s => ({ crew: s.crew.map(p => (changed(p) ? { ...p, ...now.get(p.id) } : p)) }));
  } catch (e) {
    logger.warn('[Sync] Could not read who changed:', e);
  }
}

let presenceTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Row assignments: el servidor manda (antes solo se pedían si el móvil no
 * tenía ninguna guardada, y el team leader no veía las nuevas)
 */
async function loadRowAssignments(get: StoreGetter, set: StoreSetter, orchardId: string): Promise<void> {
  const existing = get().rowAssignments;
  const { data, error } = await supabase
    .from('row_assignments')
    .select('id, row_number, side, assigned_pickers, completion_percentage, team_leader_id')
    .eq('orchard_id', orchardId)
    .eq('status', 'active')
    // Mismo orden en todos los móviles: rowOfPerson toma la primera
    .order('assigned_at')
    .order('row_number')
    .is('deleted_at', null);

  markLoad(set, !error, 'rows');
  const server = (data as ServerRowAssignment[] | null) ?? null;
  const next = resolveRowAssignments({ server, serverError: !!error, existing, crew: get().crew });
  if (next === null) return;
  set({ rowAssignments: next });
  if (!error && server && server.length > 0) {
    logger.info(`[Store] Loaded ${next.length} row assignments from server`);
  } else if (next.length > 0) {
    logger.info(`[Store] Rebuilt ${next.length} row assignments from crew data (fallback)`);
  }
}

/**
 * Bins del huerto (escaneo de bins del runner y panel de Logística).
 * Se conservan los dados de alta en el móvil que aún no estén en el servidor.
 */
async function loadBins(set: StoreSetter, orchardId: string): Promise<void> {
  try {
    // Import diferido: el store no arrastra el servicio de bins al cargarse
    const { binService } = await import('@/services/bin.service');
    const bins = await binService.getBins(orchardId);
    set(state => ({ inventory: mergeBins(bins, state.inventory) }));
    markLoad(set, true, 'bins');
  } catch (e) {
    logger.warn('[Store] Could not load bins:', e);
    markLoad(set, false, 'bins');
  }
}

/* ── Realtime Subscriptions ─────────────── */

/** Espera para juntar varios cambios de bins en una lectura (igual que Logística) */
export const BINS_REALTIME_DEBOUNCE_MS = 2000;
let binsRefreshTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Un bin cambió (Logística lo puso vacío / lleno / recogido, lo dio de alta o
 * de baja, u otro runner lo escaneó): se relee la lista, una vez por ráfaga.
 */
function scheduleBinsRefresh(orchardId: string, get: StoreGetter, set: StoreSetter): void {
  if (binsRefreshTimer) return;
  binsRefreshTimer = setTimeout(() => {
    binsRefreshTimer = null;
    if (get().orchard?.id !== orchardId) return;
    void loadBins(set, orchardId).then(() => { binsLoadedAt = Date.now(); });
  }, BINS_REALTIME_DEBOUNCE_MS);
}

/**
 * Vuelve a leer los precios por cubeta que valen hoy (piece_rates) y los pone
 * en los ajustes del store: el TL y el runner ven el precio nuevo sin recargar.
 * Se relee en vez de aplicar el evento: al borrar el precio de hoy vuelve a
 * valer el anterior, que no viene en el evento.
 */
export async function refreshTodayPieceRates(orchardId: string, get: StoreGetter, set: StoreSetter): Promise<void> {
  const today = todayNZST();
  try {
    const rates = await pieceRatesRepository.loadRange(today, today, orchardId);
    if (get().orchard?.id !== orchardId) return;
    set(state => ({
      settings: {
        ...state.settings,
        piece_rates: rates,
        piece_rate: pieceRateOn(rates, orchardId, null, today, state.settings.piece_rate),
      },
    }));
    get().recalculateIntelligence();
  } catch (e) {
    logger.warn('[Store] Could not refresh piece rates:', e);
  }
}

/** Estados de un canal que ya se ha cortado a propósito */
const CLOSED_CHANNEL: ReadonlySet<string> = new Set(['leaving', 'closed']);

/**
 * Elimina solo los canales harvest-live — removeAllChannels() destruía el canal de
 * MessagingContext ('public:broadcasts'), dejándolo sin suscripción activa silenciosamente.
 * También el de otro huerto: si a la persona la cambian, sus cubetas seguían entrando.
 */
function stopOrchardRealtime(): void {
  supabase
    .getChannels()
    .filter(ch => ch.topic.includes('harvest-live-'))
    .forEach(ch => supabase.removeChannel(ch));
}

export function setupRealtimeSubscriptions(
  orchardId: string,
  get: StoreGetter,
  set: StoreSetter,
  /** El canal volvió tras un corte: hay que ponerse al día */
  onLiveAgain: () => void = () => undefined
): void {
  logger.info('[Store] Setting up real-time subscriptions (single channel)...');
  // Lo que llegó por el canal que se va a sustituir, contado antes de cortarlo
  flushLiveRecalculation();
  stopOrchardRealtime();
  logger.info('[CONN-TRACE] setupRealtimeSubscriptions — WebSocket (no consume connection pool)');

  // Sin acceso a todos los fichajes no llegan por tiempo real: presencia cada minuto
  if (presenceTimer) clearInterval(presenceTimer);
  presenceTimer = null;
  if (needsPresence(get().currentUser?.role)) {
    presenceTimer = setInterval(() => {
      if (document.hidden || get().orchard?.id !== orchardId) return;
      void refreshPresence(get, set, orchardId);
      void dropTakenOut(get, set, orchardId);
      void refreshChangedPeople(get, set, orchardId);
    }, PRESENCE_REFRESH_MS);
  }

  const channel = supabase.channel(`harvest-live-${orchardId}`);
  // El dato entra en el store al momento; el cálculo de toda la plantilla se agrupa.
  // Con el canal cortado (cerrar sesión, que además borra lo guardado) ya no se hace.
  const recalculateSoon = () =>
    scheduleLiveRecalculation({
      isCurrent: () => get().orchard?.id === orchardId && !CLOSED_CHANNEL.has(channel.state),
      recalculate: () => get().recalculateIntelligence(),
    });

  const onStatus = reloadWhenLiveAgain(onLiveAgain, () =>
    void readLiveGap(orchardId, get, set).then(changed => { if (changed) recalculateSoon(); })
  );
  channel
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'bucket_records',
        filter: `orchard_id=eq.${orchardId}`,
      },
      payload => {
        if (document.hidden) return;
        logger.info('[Store] Real-time bucket record received');
        const newRecord = payload.new as BucketRecord;
        // Escaneo de ayer que otro móvil sube hoy: no es de hoy (la carga normal tampoco lo trae)
        if (!newRecord.id || Date.parse(newRecord.scanned_at ?? '') < nzDayRangeMs(todayNZST()).start) return;
        set(state => {
          // El manager la pasó a otra persona, la quitó de la paga o la devolvió
          if (payload.eventType === 'UPDATE') return { bucketRecords: mergeBucketDelta(state.bucketRecords, [newRecord]) };
          if (state.bucketRecords.some(b => b.id === newRecord.id)) return state;
          return { bucketRecords: [newRecord, ...state.bucketRecords] };
        });
        recalculateSoon();
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'daily_attendance',
        filter: `orchard_id=eq.${orchardId}`,
      },
      payload => {
        if (document.hidden) return;
        // Nómina y fichajes se refrescan con esto (useAttendanceLiveRefresh, como mucho 1/min)
        set({ attendanceChangedAt: Date.now() });
        const todayStr = todayNZST();
        const attendanceRecord = payload.new as AttendanceRecord;
        if (attendanceRecord && attendanceRecord.date === todayStr) {
          set(state => ({
            crew: state.crew.map(p =>
              p.id === attendanceRecord.picker_id ? applyAttendanceRecord(p, attendanceRecord) : p
            ),
          }));
          // Horas y pago de hoy (salida o descanso corregidos)
          recalculateSoon();
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'qc_inspections',
        filter: `orchard_id=eq.${orchardId}`,
      },
      payload => {
        if (document.hidden) return;
        set(state => ({
          recentQcInspections: [
            payload.new as Record<string, unknown>,
            ...state.recentQcInspections,
          ].slice(0, 50),
        }));
      }
    )
    // (Sin 'timesheets': esa tabla no existe y una suscripción a una tabla
    //  inexistente dejaba el canal entero mudo — ni cubetas ni fichajes en vivo)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'row_assignments',
        filter: `orchard_id=eq.${orchardId}`,
      },
      payload => {
        // Realtime: Team Leader recibe row assignments del Manager inmediatamente
        if (document.hidden) return;
        const record = payload.new as ServerRowAssignment;
        if (!record?.id) return;

        set(state => ({
          rowAssignments: applyRowAssignmentEvent(state.rowAssignments, record, payload.eventType),
        }));
        logger.info(`[Store] Realtime row_assignment ${payload.eventType}: row ${record.row_number}`);
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'bins',
        filter: `orchard_id=eq.${orchardId}`,
      },
      payload => {
        // Baja de Logística: fuera ya (la recarga conserva los bins solo del móvil,
        // y uno dado de baja ya no viene del servidor)
        const row = payload.new as { id?: string; deleted_at?: string | null } | null;
        if (row?.id && row.deleted_at) {
          set(state => ({ inventory: state.inventory.filter(b => b.id !== row.id) }));
        }
        if (document.hidden) return;
        scheduleBinsRefresh(orchardId, get, set);
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'day_closures',
        filter: `orchard_id=eq.${orchardId}`,
      },
      payload => {
        // El manager cerró (o un admin reabrió) el día: aviso a todos al momento
        const row = payload.new as { date?: string; status?: string } | null;
        if (!row?.date || row.date !== todayNZST()) return;
        logger.info(`[Store] Realtime day closure: ${row.status}`);
        set({ dayClosed: row.status === 'closed', dayClosedOn: row.date });
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'piece_rates',
        filter: `orchard_id=eq.${orchardId}`,
      },
      () => {
        // El manager cambió el precio de hoy (raro y barato: también en segundo plano)
        logger.info('[Store] Realtime piece_rates change');
        void refreshTodayPieceRates(orchardId, get, set);
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'harvest_settings', filter: `orchard_id=eq.${orchardId}` },
      payload => {
        // Meta, mínimo y objetivo del manager al TL y al runner sin recargar (el precio, por piece_rates)
        set(state => ({ settings: applyHarvestSettingsChange(state.settings, payload.new as Record<string, unknown>) }));
        get().recalculateIntelligence();
      }
    )
    .subscribe(status => {
      logger.info(`[Store] Realtime subscription: ${status}`);
      onStatus(status);
    });
}

