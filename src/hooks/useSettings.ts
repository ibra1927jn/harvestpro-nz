/**
 * useSettings — State management and handlers for SettingsView
 */
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { settingsService } from '@/services/settings.service';
import { notificationService } from '@/services/notification.service';
import { logger } from '@/utils/logger';
import { PAY_RULES } from '@/services/harvestMetrics/pay';
import type { HarvestSettings } from '@/types';
import { isKnownVariety } from '@/i18n/varietyLabel';

/** Roles que pueden editar el salario mínimo (valor regulado por ley NZ). Igual en la BD (20261224090000) */
const WAGE_EDIT_ROLES = new Set(['admin', 'hr_admin', 'payroll_admin']);

/** Lo que se edita aquí. El precio va aparte («Precio por cubeta — hoy») */
type EditableField = 'min_wage_rate' | 'min_buckets_per_hour' | 'target_tons' | 'shift_start_time';

export interface SettingsFormData {
    /**
     * Precio general de HOY (solo lectura en el formulario: se cambia en
     * «Precio por cubeta — hoy», que escribe piece_rates). Sirve para el
     * objetivo mínimo de cubetas/hora.
     */
    piece_rate: number;
    min_wage_rate: number;
    min_buckets_per_hour: number;
    target_tons: number;
    /** Variedad guardada (no se edita aquí ni se escribe al guardar: fallo B5) */
    variety: string;
    /**
     * Hora prevista de inicio de turno (HH:MM, 24h). No hay hora de fin: cada
     * equipo y runner termina cuando ficha su salida (decisión del dueño 2026-10-21).
     */
    shift_start_time: string;
}

/** Variedades distintas de las filas del huerto (block_rows), en orden alfabético */
export function varietiesOfRows(blocks: ReadonlyArray<{ rowVarieties: Record<number, string> }>): string[] {
    const names = new Set<string>();
    for (const b of blocks) {
        for (const v of Object.values(b.rowVarieties)) {
            const name = (v ?? '').trim();
            if (isKnownVariety(name)) names.add(name);
        }
    }
    return [...names].sort((a, b) => a.localeCompare(b));
}

/** Un picker necesita al menos estos baldes/hora para no caer bajo el salario mínimo */
const bucketsFloor = (wage: number, pieceRate: number) => (pieceRate > 0 ? Math.ceil(wage / pieceRate) : 1);

export function useSettings() {
    const { orchard, settings, currentUser } = useHarvestStore();
    const orchardBlocks = useHarvestStore(s => s.orchardBlocks);
    const orchardId = orchard?.id;
    // Sin leer, el formulario lleva valores por defecto o de otro momento: no se guardan encima de los reales
    const settingsUnread = useHarvestStore(s => s.dataStatus === 'failed');
    // Ni ahora ni antes (los precios del día solo llegan con los ajustes leídos): lo que hay son valores por defecto
    const settingsNeverRead = useHarvestStore(s => (s.dataStatus === 'failed' || s.dataStatus === 'loading') && !s.settings?.piece_rates);

    // Form data
    const [formData, setFormData] = useState<SettingsFormData>({
        piece_rate: settings?.piece_rate ?? 6.5,
        min_wage_rate: settings?.min_wage_rate ?? PAY_RULES.minWageFloor,
        min_buckets_per_hour: settings?.min_buckets_per_hour ?? 8,
        target_tons: settings?.target_tons ?? 40,
        variety: settings?.variety ?? '',
        shift_start_time: settings?.shift_start_time ?? '07:00',
    });

    // Variedades del huerto: las de sus filas (block_rows). El selector de
    // huerto de Ajustes se quitó (B5): el cambio de huerto es el OrchardSwitcher
    // de la cabecera, y guardar con otro huerto elegido chocaba con la RLS.
    const orchardVarieties = useMemo(() => {
        const fromRows = varietiesOfRows(orchardBlocks);
        return fromRows.length > 0 ? fromRows.join(', ') : '—';
    }, [orchardBlocks]);

    // Notification state
    const [notifRefused, setNotifRefused] = useState(false);
    const [notifEnabled, setNotifEnabled] = useState(() => notificationService.getPrefs().enabled);
    const [notifTypes, setNotifTypes] = useState(() => notificationService.getPrefs().types);
    const [notifTestSent, setNotifTestSent] = useState(false);

    // Save state
    const [isSaving, setIsSaving] = useState(false);
    const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle');
    const [saveError, setSaveError] = useState<string | null>(null);
    const [hasChanges, setHasChanges] = useState(false);
    // Campos tocados y aún sin guardar: solo esos se envían, y lo que llega de otra
    // persona no los pisa. Antes se mandaba la pantalla entera y volvía lo viejo
    const edited = useRef(new Set<EditableField>());
    const latestForm = useRef(formData);
    latestForm.current = formData;

    // Permiso de edición del salario mínimo: admin, RRHH y nómina
    const canEditMinWage = WAGE_EDIT_ROLES.has(currentUser?.role ?? '');

    const complianceFloor = bucketsFloor(Number(formData.min_wage_rate), Number(formData.piece_rate));

    // Sync from store
    const editedOrchard = useRef(orchardId);
    useEffect(() => {
        if (editedOrchard.current !== orchardId) {
            // Otro huerto: lo escrito era para el anterior
            editedOrchard.current = orchardId;
            edited.current.clear();
            setHasChanges(false);
        }
        if (settings) {
            setFormData(prev => {
                const keep = <F extends EditableField>(field: F, stored: SettingsFormData[F]) =>
                    (edited.current.has(field) ? prev[field] : stored);
                const wage = keep('min_wage_rate', settings.min_wage_rate);
                return {
                    piece_rate: settings.piece_rate,
                    min_wage_rate: wage,
                    min_buckets_per_hour: Math.max(keep('min_buckets_per_hour', settings.min_buckets_per_hour), bucketsFloor(wage, settings.piece_rate)),
                    target_tons: keep('target_tons', settings.target_tons),
                    variety: settings.variety ?? '',
                    shift_start_time: keep('shift_start_time', settings.shift_start_time ?? '07:00'),
                };
            });
        }
    }, [settings, orchardId]);

    // Auto-sync min_buckets_per_hour al floor de compliance cuando cambia piece_rate o min_wage_rate.
    // Si el valor actual ya es mayor al nuevo floor (override manual), se respeta.
    // Si es menor o igual al floor anterior, se actualiza para reflejar el nuevo mínimo legal.
    useEffect(() => {
        setFormData(prev => {
            if (prev.min_buckets_per_hour <= complianceFloor) {
                return { ...prev, min_buckets_per_hour: complianceFloor };
            }
            return prev;
        });
    }, [complianceFloor]);

    const handleChange = useCallback((field: EditableField, value: string | number) => {
        // De vuelta a lo guardado (o lo escrito no se entendió) no hay nada que guardar.
        // Guardándose ahora otro valor sí: ese va a dejar de ser el guardado
        if (value === settings?.[field] && !isSaving) edited.current.delete(field);
        else edited.current.add(field);
        setFormData(prev => {
            const next = { ...prev, [field]: value };

            // Cuando cambia min_wage_rate, recalcular el floor y actualizar
            // min_buckets_per_hour si estaba en el floor anterior (no era override manual)
            if (field === 'min_wage_rate') {
                if (prev.min_buckets_per_hour <= bucketsFloor(Number(prev.min_wage_rate), Number(prev.piece_rate))) {
                    next.min_buckets_per_hour = bucketsFloor(Number(value), Number(prev.piece_rate));
                }
            }

            // Asegurar que min_buckets_per_hour nunca baje del floor de compliance
            if (field === 'min_buckets_per_hour') {
                next.min_buckets_per_hour = Math.max(Number(value), bucketsFloor(Number(next.min_wage_rate), Number(next.piece_rate)));
            }
            return next;
        });
        setHasChanges(edited.current.size > 0);
        setSaveStatus('idle');
    }, [settings, isSaving]);

    /**
     * Precio general de hoy (lo avisa el editor de precios al cargar o guardar).
     * Ya está guardado: no marca cambios pendientes; sí recalcula el objetivo
     * mínimo de cubetas/hora si estaba en el mínimo legal.
     */
    const setGeneralRate = useCallback((rate: number) => {
        setFormData(prev => {
            if (Number(prev.piece_rate) === rate) return prev;
            const wage = Number(prev.min_wage_rate);
            return {
                ...prev,
                piece_rate: rate,
                min_buckets_per_hour: prev.min_buckets_per_hour <= bucketsFloor(wage, Number(prev.piece_rate)) ? bucketsFloor(wage, rate) : prev.min_buckets_per_hour,
            };
        });
    }, []);

    const handleSave = async () => {
        if (!orchardId || settingsUnread) return;
        setIsSaving(true);
        setSaveStatus('idle');
        setSaveError(null);
        try {
            // Sin piece_rate (el precio de hoy se guarda en «Precio por cubeta — hoy»,
            // tabla piece_rates) y sin variety: antes escribía «Cherry» por defecto
            // en huertos de manzanas (auditoría 23-10, B5)
            const touched = edited.current;
            const payload: Partial<Pick<HarvestSettings, EditableField>> = {};
            if (touched.has('min_wage_rate') && canEditMinWage) payload.min_wage_rate = Number(formData.min_wage_rate);
            const buckets = Number(formData.min_buckets_per_hour);
            if (touched.has('min_buckets_per_hour')) payload.min_buckets_per_hour = buckets;
            if (touched.has('target_tons')) payload.target_tons = Number(formData.target_tons);
            if (touched.has('shift_start_time')) payload.shift_start_time = formData.shift_start_time;
            const result = await settingsService.updateHarvestSettings(orchardId, payload);
            if (!result.ok) {
                // Antes salía "guardado" aunque la BD lo rechazara
                setSaveError(result.reason);
                setSaveStatus('error');
                return;
            }
            // Lo escrito mientras se guardaba sigue pendiente
            for (const field of Object.keys(payload) as EditableField[]) {
                if (latestForm.current[field] === formData[field]) touched.delete(field);
            }
            // Lo que la pantalla subió sola al mínimo legal va aparte y solo hacia arriba:
            // mandado junto, bajaba el objetivo que otra persona acababa de poner
            const raised = payload.min_buckets_per_hour === undefined && buckets > (settings?.min_buckets_per_hour ?? 0)
                && await settingsService.raiseBucketsTarget(orchardId, buckets);
            // Ya está guardado: solo actualizar la pantalla (sin volver a escribir)
            useHarvestStore.setState(state => ({ settings: { ...state.settings, ...payload, ...(raised && { min_buckets_per_hour: buckets }) } }));
            setSaveStatus('saved');
            setHasChanges(touched.size > 0);
        } catch (e) {
            logger.error('[SettingsView] Failed to save settings:', e);
            setSaveStatus('error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleNotifToggle = async (enabled: boolean) => {
        const ok = await notificationService.setEnabled(enabled);
        setNotifRefused(!ok);
        if (ok) setNotifEnabled(enabled);
    };

    const handleNotifType = (type: string, checked: boolean) => {
        const updated = { ...notifTypes, [type]: checked };
        setNotifTypes(updated);
        notificationService.setAlertTypes({ [type]: checked } as Record<string, boolean>);
    };

    const handleSendTest = () => {
        notificationService.sendTest();
        setNotifTestSent(true);
        setTimeout(() => setNotifTestSent(false), 3000);
    };

    const initials = (currentUser?.name || 'M')
        .split(' ')
        .map(w => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

    return {
        // Context
        orchard, currentUser, initials, settingsUnread, settingsNeverRead,
        // Form
        formData, handleChange, setGeneralRate,
        // Permissions & compliance floor
        canEditMinWage,
        complianceFloor,
        // Orchard details
        orchardVarieties,
        // Save
        isSaving, saveStatus, saveError, hasChanges, handleSave,
        // Notifications
        notifEnabled, notifRefused, notifTypes, notifTestSent,
        handleNotifToggle, handleNotifType, handleSendTest,
    };
}
