/**
 * Fichajes y cubetas de los gráficos de pago del manager (el panel, Análisis y el informe
 * semanal). Son miles de filas y cada visita las bajaba enteras, unos 3 MB: se bajan una
 * vez y, al volver, solo lo que cambió, como las cubetas de hoy (storeSync.ts).
 */
import { queryClient, queryKeys } from '@/config/queryClient';
import { analyticsTrendsRepository, type PayInputs } from '@/repositories/analytics-trends.repository';
import { deltaSinceISO, mergeRowDelta } from '@/stores/storeSyncLogic';
import { logger } from '@/utils/logger';
import { phoneAheadBy } from './storedSession';

/** Ir y volver en menos de esto no pregunta nada */
const CHECK_AGAIN_MS = 60_000;
/** Cuánto siguen en memoria sin que nadie las mire (unos 4 MB en un huerto grande) */
const KEEP_MS = 4 * 60 * 60_000;

interface Kept extends PayInputs {
    /** Hora del servidor hasta la que se sabe todo: los cambios se piden desde ahí */
    upTo: string;
}

/**
 * Cuánto hace que se sabe todo (ms): lo que contestó la copia de este móvil, desde que se
 * guardó. Negativo si el móvil ha corregido su reloj: ya no se sabe desde cuándo pedir.
 */
const ageOf = ({ upTo }: Kept): number => Date.now() - phoneAheadBy() - Date.parse(upTo);

const keyOf = (orchardId: string, from: string, to: string) => [...queryKeys.attendance.payInputs(orchardId), from, to] as const;

/** Las que ya están en memoria y cubren esos días: el panel trae los últimos siete */
function keptKey(orchardId: string, from: string, to: string): ReturnType<typeof keyOf> | undefined {
    return queryClient.getQueriesData<Kept>({ queryKey: queryKeys.attendance.payInputs(orchardId) })
        .flatMap(([key, rows]) => (rows ? [key as ReturnType<typeof keyOf>] : []))
        .find(([, , , first, last]) => first <= from && last >= to);
}

export const arePayInputsKept = (orchardId: string, from: string, to: string): boolean => !!keptKey(orchardId, from, to);

/** Filas de esos días NZ; pueden venir también las de los días de alrededor */
export async function loadPayInputs(orchardId: string, from: string, to: string): Promise<PayInputs> {
    const queryKey = keptKey(orchardId, from, to) ?? keyOf(orchardId, from, to);
    const kept = queryClient.getQueryData<Kept>(queryKey);
    const age = kept ? ageOf(kept) : -1;
    try {
        return await queryClient.fetchQuery({
            queryKey,
            queryFn: () => readPayInputs(queryKey, age < 0 ? undefined : kept),
            // Con 0, lo leído antes de corregir el reloj (fechado «dentro de un rato») seguiría valiendo
            staleTime: age >= 0 && age < CHECK_AGAIN_MS ? Infinity : -Infinity,
            gcTime: KEEP_MS,
            retry: false,
            networkMode: 'always', // sin señal contesta la copia del service worker
            structuralSharing: false, // comparar miles de filas una a una no ahorra nada
        });
    } catch (e) {
        if (!kept) throw e;
        logger.warn('[PayInputs] Changes not read, keeping the last rows:', e);
        return kept;
    }
}

async function readPayInputs([, , orchardId, from, to]: ReturnType<typeof keyOf>, kept: Kept | undefined): Promise<Kept> {
    const askedAt = Date.now();
    const { attendance, buckets, copyAt = askedAt } = kept
        ? await analyticsTrendsRepository.getPayInputs(orchardId, from, to, deltaSinceISO(kept.upTo))
        : await analyticsTrendsRepository.getPayInputs(orchardId, from, to);
    return {
        // También la primera vez: un escaneo que entra entre dos páginas repite una fila
        attendance: mergeRowDelta(kept?.attendance ?? [], attendance),
        buckets: mergeRowDelta(kept?.buckets ?? [], buckets),
        // La copia la fechó este móvil, como askedAt: las dos horas, con la del servidor
        upTo: new Date(Math.min(askedAt, copyAt) - phoneAheadBy()).toISOString(),
    };
}
