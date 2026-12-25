/**
 * Bucket Corrections Repository — «Corregir cubetas» (migración 20261224120000).
 *
 * Una cubeta guardada solo se cambia con correct_buckets: pasarla a otra persona, quitarla
 * de la paga (deleted_at) o devolverla. El servidor comprueba rol, huerto, día y semana.
 */
import { supabase } from '@/services/supabase';
import { fetchAllRows } from '@/utils/fetchAllRows';

export type CorrectionAction = 'reassign' | 'remove' | 'put_back';

/** Persona con cubetas ese día, o que puede recibirlas */
export interface BucketPerson {
    picker_id: string;
    name: string;
    /** Código de la pegatina */
    code: string;
    buckets: number;
    taken_out: number;
}

export interface PersonBucket {
    id: string;
    scanned_at: string;
    row_number: number | null;
    variety: string | null;
    quality_grade: string | null;
    scanned_by_name: string | null;
    taken_out: boolean;
    /** Último cambio, si lo hubo */
    change: CorrectionAction | null;
    /** De quién era antes de pasarla a esta persona */
    change_from: string | null;
    change_reason: string | null;
    change_by: string | null;
}

export interface BucketCorrection {
    action: CorrectionAction;
    bucketIds: string[];
    /** De quién son en la pantalla: si ya no lo son, el servidor no cambia nada */
    pickerId: string;
    reason: string;
    toPickerId: string | null;
}

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    return data as T;
}

export const bucketCorrectionsRepository = {
    peopleOfDay: (orchardId: string, day: string) =>
        fetchAllRows<BucketPerson>((from, to) =>
            supabase.rpc('bucket_people_of_day', { p_orchard_id: orchardId, p_day: day }).order('name').order('code').range(from, to)),

    bucketsOf: (orchardId: string, pickerId: string, day: string) =>
        call<PersonBucket[]>('buckets_of_person', { p_orchard_id: orchardId, p_picker_id: pickerId, p_day: day }),

    /** Todas o ninguna; devuelve cuántas cambió */
    correct: (c: BucketCorrection) =>
        call<number>('correct_buckets', {
            p_action: c.action,
            p_bucket_ids: c.bucketIds,
            p_picker_id: c.pickerId,
            p_reason: c.reason,
            p_to_picker_id: c.toPickerId,
        }),
};
