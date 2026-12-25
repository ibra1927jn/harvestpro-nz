import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient, useMutation, useMutationState, type UseQueryResult } from '@tanstack/react-query';
import { databaseService } from '../services/database.service';
import { attendanceService } from '../services/attendance.service';
import { rollCallService, applyQueuedRollCall, applySavedRollCall, type RollCallAction, type RollCallResult, type RollCallRecord, type QueuedRollCall } from '../services/rollCall.service';
import { attendanceOnPhone, orchardOnPhone, rosterOnPhone } from '../services/phoneRoster';
import { CLOCK_SKEW_WARN_MS, correctedNow } from '../utils/phoneClock';
import { Picker, AppUser, AttendanceRecord } from '../types';
import { queryKeys } from '@/config/queryClient';
import { PAY_RULES, mealBreakMissing } from '@/services/harvestMetrics/pay';
import { isStaff } from '@/services/harvestMetrics/roster';
import { savedCopyAt } from '@/services/savedCopy';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { useAttendanceLiveRefresh } from './useAttendanceLiveRefresh';
import { useOrchardLoad } from './useOrchardLoad';
import { dateInNZST, todayNZST } from '@/utils/nzst';
import { logger } from '@/utils/logger';

const QUEUED_KEY = ['attendance', 'queued'] as const;
const ROLL_CALL_KEY = ['attendance', 'roll_call'] as const;

/** Mientras haya algo en la cola, se mira cada pocos segundos si ya se envió */
const QUEUED_POLL_MS = 4000;

const HOUR_MS = 3_600_000;

/** Con la red colgada (hay rayitas, no contesta) no se espera más para enseñar lo del móvil */
const SLOW_MS = 5000;

const NOTHING_QUEUED: { rollCalls: QueuedRollCall[]; people: Picker[] } = { rollCalls: [], people: [] };

/** De hoy, o abierto desde anoche (un turno que pasa de medianoche); más de 14 h es una salida olvidada */
function isCurrentShift(a: AttendanceRecord, today: string, nowHour: number): boolean {
  if (!a.date || a.date === today) return true;
  return !a.check_out && nowHour - Date.parse(a.check_in ?? '') / HOUR_MS < PAY_RULES.maxUnreviewedShiftHours;
}

/** La última lectura no salió: falló, o espera a que vuelva la señal */
const notRead = (q: UseQueryResult) => q.isError || q.fetchStatus === 'paused';

interface RollCallVars {
  action: RollCallAction;
  pickerId: string;
  attendanceId?: string;
}

/**
 * @param wholeOrchard manager: todo el huerto, no un equipo. Sus personas son las del store
 *   (también sin señal); solo se leen los fichajes, y cada vez que se abre, porque a la vez
 *   están fichando los jefes de equipo.
 */
export const useAttendance = (appUser: AppUser | undefined, { wholeOrchard = false } = {}) => {
  const qc = useQueryClient();
  const orchardLoad = useOrchardLoad('team');

  // 1. Fetch Roster
  const rosterQuery = useQuery({
    queryKey: queryKeys.pickers.byTeam(appUser?.id),
    queryFn: () => databaseService.getPickersByTeam(appUser!.id),
    enabled: !!appUser?.id && !wholeOrchard,
  });

  // 2. Fetch Today's Attendance
  const attendanceQuery = useQuery({
    queryKey: queryKeys.attendance.daily(appUser?.orchard_id ?? ''),
    queryFn: () => attendanceService.getDailyAttendance(appUser!.orchard_id!),
    enabled: !!appUser?.orchard_id,
    refetchOnMount: wholeOrchard ? 'always' : true,
  });
  useAttendanceLiveRefresh(() => { void qc.invalidateQueries({ queryKey: queryKeys.attendance.all }); }, { enabled: wholeOrchard });

  // 3. Lo que sigue en la cola de este móvil (fichajes, descansos y altas sin red)
  const queuedQuery = useQuery({
    queryKey: [...QUEUED_KEY, appUser?.id, wholeOrchard],
    queryFn: async () => {
      try {
        const [rollCalls, people] = await Promise.all([rollCallService.listQueued(), rollCallService.listQueuedPeople(wholeOrchard ? undefined : appUser!.id)]);
        return { rollCalls, people };
      } catch (e) {
        logger.warn('[useAttendance] Could not read the offline queue:', e);
        return NOTHING_QUEUED;
      }
    },
    networkMode: 'always',
    staleTime: 0, // es la base del móvil: al volver a esta pestaña se lee otra vez
    enabled: !!appUser?.id,
    refetchInterval: q => ((q.state.data?.rollCalls.length || q.state.data?.people.length) ? QUEUED_POLL_MS : false),
  });

  const { rollCalls: queued, people: queuedPeople } = queuedQuery.data ?? NOTHING_QUEUED;
  // Mientras no se pueda leer del servidor (sin señal), lo que ya está en el móvil
  const crew = useHarvestStore(s => s.crew);
  // Con la app abierta desde ayer y sin cobertura, quien no fichó la salida seguía
  // «presente» y no se le podía fichar la entrada
  const today = todayNZST();
  const nowHour = Math.floor(Date.now() / HOUR_MS); // cambia una vez por hora: no rehace la lista en cada render
  const attendance = useMemo<RollCallRecord[]>(() => {
    const known = (attendanceQuery.data as AttendanceRecord[] | undefined) ?? attendanceOnPhone(crew);
    return applyQueuedRollCall(known.filter(a => isCurrentShift(a, today, nowHour)), queued);
  }, [attendanceQuery.data, crew, queued, today, nowHour]);
  // Con las dadas de alta sin red: se las puede fichar ya, su entrada va detrás del alta
  const roster = useMemo(() => {
    const team = wholeOrchard ? orchardOnPhone(crew, appUser?.orchard_id ?? '', appUser?.id ?? '', attendance)
      : rosterQuery.data ?? rosterOnPhone(crew, appUser?.id);
    return [...team, ...queuedPeople.filter(p => !team.some(q => q.id === p.id))];
  }, [wholeOrchard, attendance, rosterQuery.data, crew, appUser?.orchard_id, appUser?.id, queuedPeople]);
  // ¿Se han podido leer las personas? Las del huerto las carga el store
  const peopleLoading = wholeOrchard ? orchardLoad.status === 'loading' : rosterQuery.isLoading;
  const peopleNotRead = wholeOrchard ? orchardLoad.status === 'failed' || orchardLoad.status === 'stale' : notRead(rosterQuery);
  const reading = peopleLoading || attendanceQuery.isLoading;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!reading) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [reading]);
  const loading = reading && !slow;
  // Equipo vacío sin haberlo podido leer = 'failed'; con algo que enseñar = 'stale' (lo último leído)
  const status: 'loading' | 'ok' | 'stale' | 'failed' = loading ? 'loading'
    : (slow || peopleNotRead) && roster.length === 0 ? 'failed'
      : slow || peopleNotRead || notRead(attendanceQuery) || savedCopyAt('pickers', 'daily_attendance') ? 'stale' : 'ok';
  // ¿Se sabe quién ha fichado hoy? Si no, nadie es «no ha fichado». La copia del móvil vale
  // también tras cerrar y abrir la app sin señal, si se leyó hoy
  const readOnPhone = useHarvestStore(s => s.loadState?.team === 'ok' || s.loadState?.team === 'stale'
    || (!!s.lastSyncAt && dateInNZST(s.lastSyncAt) === today));
  const attendanceKnown = attendanceQuery.data !== undefined || readOnPhone;

  // La cola se vació (se envió todo): volver a leer los fichajes del servidor
  const lastQueued = useRef(0);
  useEffect(() => {
    if (lastQueued.current > 0 && queued.length < lastQueued.current) {
      qc.invalidateQueries({ queryKey: queryKeys.attendance.daily(appUser?.orchard_id ?? '') });
    }
    lastQueued.current = queued.length;
  }, [queued.length, qc, appUser?.orchard_id]);

  // Una sola mutación para entrada, salida y descanso. networkMode 'always':
  // sin red no se queda en pausa; rollCallService la guarda en la cola del
  // móvil (con su hora) y la pantalla cambia al momento.
  const { mutateAsync } = useMutation({
    mutationKey: ROLL_CALL_KEY,
    networkMode: 'always',
    retry: false,
    mutationFn: async ({ action, pickerId, attendanceId }: RollCallVars): Promise<RollCallResult> => {
      if (!appUser?.orchard_id) throw new Error('No orchard assigned.');
      return rollCallService.record(action, {
        pickerId,
        orchardId: appUser.orchard_id,
        attendanceId,
        recordedBy: appUser.id,
      });
    },
    onSuccess: (result, { action, pickerId }) => {
      // Se espera a leer la cola: si no, el botón volvía a salir un instante
      if (result.state === 'queued') return qc.invalidateQueries({ queryKey: QUEUED_KEY });
      // La tarjeta cambia con la respuesta, sin esperar a releer la lista
      const orchardId = appUser?.orchard_id ?? '';
      qc.setQueryData<AttendanceRecord[]>(queryKeys.attendance.daily(orchardId), known => known && applySavedRollCall(known, {
        action, picker_id: pickerId, orchard_id: orchardId, attendance_id: result.attendanceId, at: correctedNow(useHarvestStore.getState().clockSkew || 0),
      }));
      // Solo cambian los fichajes: la cuadrilla es la misma (antes se volvía a
      // bajar también la plantilla tras cada fichaje: 20 fichajes = 40 consultas)
      void qc.invalidateQueries({ queryKey: queryKeys.attendance.all });
    },
    onError: err => {
      logger.error(err);
    },
  });

  const checkIn = useCallback(
    (pickerId: string) => mutateAsync({ action: 'check_in', pickerId }),
    [mutateAsync]
  );
  const findPicker = useCallback(
    (attendanceId: string) => attendance.find(a => a.id === attendanceId)?.picker_id ?? '',
    [attendance]
  );
  const checkOut = useCallback(
    (attendanceId: string) => mutateAsync({ action: 'check_out', pickerId: findPicker(attendanceId), attendanceId }),
    [mutateAsync, findPicker]
  );
  const startBreak = useCallback(
    (attendanceId: string) => mutateAsync({ action: 'break_start', pickerId: findPicker(attendanceId), attendanceId }),
    [mutateAsync, findPicker]
  );
  const endBreak = useCallback(
    (attendanceId: string) => mutateAsync({ action: 'break_end', pickerId: findPicker(attendanceId), attendanceId }),
    [mutateAsync, findPicker]
  );

  // De quién se está enviando algo. Varias a la vez: con mala señal se toca a la siguiente
  // sin esperar, y el botón de la anterior volvía a salir como si no se hubiera tocado
  const sending = useMutationState({
    filters: { mutationKey: ROLL_CALL_KEY, status: 'pending' },
    select: m => (m.state.variables as RollCallVars).pickerId,
  });

  // Derived State
  const mergedList = useMemo(() => {
    return roster.flatMap((picker: Picker) => {
      // Puede haber varios tramos hoy (salió y volvió, o pasó por otro huerto):
      // manda el abierto; si no hay, el último.
      const records = attendance
        .filter(a => a.picker_id === picker.id)
        .sort((x, y) => (x.check_in ?? '').localeCompare(y.check_in ?? ''));
      const record = (records.find(r => !r.check_out) ?? records[records.length - 1]) as RollCallRecord | undefined;
      const isPresent = !!record && !record.check_out;
      // Quien ya no trabaja aquí no sale, salvo que tenga turno de hoy: si le dan la baja con
      // la entrada fichada, alguien tiene que poder ficharle la salida (y solo eso)
      const left = !isStaff(picker);
      if (left && !record) return [];
      return [{
        ...picker,
        left,
        attendanceRecord: record,
        isPresent,
        // Descanso empezado y sin terminar en el tramo abierto
        onBreak: isPresent && !!record?.break_start && !record?.break_end,
        // Algo de esta persona sigue en la cola del móvil
        pending: records.some(r => r.pending) || queuedPeople.some(p => p.id === picker.id),
        // Trabajando hoy más de 4 h sin descanso de comida anotado: avisar al
        // team leader (el pago solo descuenta descansos anotados)
        breakMissing: isPresent && mealBreakMissing(records.map(r => ({
          checkIn: r.check_in, checkOut: r.check_out, breakStart: r.break_start,
        }))),
      }];
    });
  }, [roster, attendance, queuedPeople]);

  const stats = useMemo(() => {
    const present = mergedList.filter(p => p.isPresent).length;
    const absent = mergedList.filter(p => !p.isPresent && !p.left).length;
    return { present, absent, total: mergedList.length };
  }, [mergedList]);

  // Reloj del móvil desfasado (medido con la hora del servidor): se avisa
  const clockSkew = useHarvestStore(s => s.clockSkew) || 0;
  const clockSkewMinutes = Math.abs(clockSkew) > CLOCK_SKEW_WARN_MS ? Math.round(clockSkew / 60000) : 0;

  // Refresh — manually refetch both queries
  const reloadOrchard = orchardLoad.retry;
  const refresh = useCallback(() => Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.attendance.all }),
    wholeOrchard ? reloadOrchard() : qc.invalidateQueries({ queryKey: queryKeys.pickers.all }),
  ]), [qc, wholeOrchard, reloadOrchard]);

  return {
    roster,
    attendance,
    loading,
    status,
    attendanceKnown,
    sending,
    refresh,
    checkIn,
    checkOut,
    startBreak,
    endBreak,
    mergedList,
    stats,
    queuedCount: queued.length,
    clockSkewMinutes,
  };
};
