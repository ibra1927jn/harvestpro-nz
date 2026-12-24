/**
 * Los toques del pase de lista (jefe de equipo y manager): fichar con su aviso, quién está de
 * permiso hoy, y lo que necesita cada tarjeta. Los datos los pone useAttendance.
 */
import { useMemo } from 'react';
import type { useAttendance } from '@/hooks/useAttendance';
import { useLeaveOnDay } from '@/hooks/useLeave';
import { useRestAfterChange } from '@/hooks/useRestAfterChange';
import { useToast } from '@/hooks/useToast';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { useTranslation } from '@/i18n';
import { serverErrorText } from '@/i18n/serverErrorText';

export type RollCall = ReturnType<typeof useAttendance>;
export type RollCallPerson = RollCall['mergedList'][number];

/** Una salida a los pocos minutos de la entrada casi siempre es un segundo toque: se pregunta */
const EARLY_CHECK_OUT_MS = 10 * 60_000;

export function useRollCallActions(orchardId: string | undefined, roll: RollCall) {
    const { t } = useTranslation();
    const { toast, showToast, hideToast } = useToast();
    const { mergedList, processing, checkIn, checkOut, startBreak, endBreak } = roll;
    // Ausencias aprobadas de hoy: «De permiso» (sin el tipo: esta pantalla se mira en el campo)
    const leaveToday = useLeaveOnDay(orchardId);
    // Quien vino a trabajar ya no cuenta como de permiso
    const onLeaveCount = useMemo(
        () => mergedList.filter(i => !i.attendanceRecord && !i.left && leaveToday.has(i.id)).length,
        [mergedList, leaveToday],
    );
    // Lo que cambia los botones de cada tarjeta
    const isResting = useRestAfterChange(useMemo(
        () => new Map(mergedList.map(i => [i.id, [i.isPresent, i.onBreak, !!i.attendanceRecord?.break_start].join()])),
        [mergedList],
    ));
    const clockSkew = useHarvestStore(s => s.clockSkew) || 0;

    /** Lo que contestó el servidor, en palabras de la app y con el nombre de la persona */
    const whyNot = (error: unknown, name: string): string => `${name}: ${serverErrorText(t, error)}`;

    // Sin cobertura el fichaje se guarda en el móvil y se envía solo (rollCall.service):
    // aviso informativo, no error. El toast lo anuncia también al lector de pantalla.
    const run = async (name: string, action: () => Promise<{ state: string }>, saved: string, queued: string) => {
        try {
            const res = await action();
            showToast(t(res.state === 'queued' ? queued : saved, { name }), res.state === 'queued' ? 'info' : 'success');
        } catch (error: unknown) {
            showToast(whyNot(error, name), 'error');
        }
    };

    const onCheckIn = (person: RollCallPerson) => {
        const leave = leaveToday.get(person.id);
        if (leave && !leave.half_day && !person.attendanceRecord && !window.confirm(t('tl.attendance.came_anyway_confirm', { name: person.name }))) return;
        void run(person.name, () => checkIn(person.id), 'tl.attendance.sr_checked_in', 'tl.attendance.queued_check_in');
    };

    const onCheckOut = (person: RollCallPerson) => {
        const shift = person.attendanceRecord;
        if (!shift?.id) return;
        const id = shift.id;
        const since = shift.check_in ? Date.now() + clockSkew - Date.parse(shift.check_in) : Infinity;
        if (since < EARLY_CHECK_OUT_MS && !window.confirm(t('tl.attendance.early_check_out', { name: person.name, n: Math.max(0, Math.round(since / 60_000)) }))) return;
        void run(person.name, () => checkOut(id), 'tl.attendance.sr_checked_out', 'tl.attendance.queued_check_out');
    };

    const onBreak = (person: RollCallPerson) => {
        const id = person.attendanceRecord?.id;
        if (!id) return;
        void run(person.name, () => (person.onBreak ? endBreak(id) : startBreak(id)),
            person.onBreak ? 'tl.attendance.sr_break_ended' : 'tl.attendance.sr_break_started', 'tl.attendance.queued_break');
    };

    return {
        toast, showToast, hideToast, onLeaveCount,
        /** Lo que necesita la tarjeta de esa persona */
        cardProps: (person: RollCallPerson) => ({
            person,
            leave: leaveToday.get(person.id),
            unknown: roll.attendanceKnown === false,
            resting: isResting(person.id),
            busy: processing === person.id || (!!person.attendanceRecord?.id && processing === person.attendanceRecord.id),
            onCheckIn, onCheckOut, onBreak,
        }),
    };
}
