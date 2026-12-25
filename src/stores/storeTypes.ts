/**
 * Store Types — Shared type definitions for all Zustand slices
 * 
 * This file exists to prevent circular imports between slices and the orchestrator.
 * All slice interfaces are defined here and composed into the full HarvestStoreState.
 */
import type { ContractRates } from '@/services/harvestMetrics/perPicker';
import {
    Picker,
    Bin,
    HarvestSettings,
    BucketRecord,
    Notification,
    RowAssignment,
    OrchardBlock
} from '@/types';
import type { OrchardMapSlice } from './slices/orchardMapSlice';
import type { UISlice } from './slices/uiSlice';
import type { LoadState } from './loadState';

// --- Local Types (used by store but not exported from @/types) ---
export interface ScannedBucket {
    id: string;
    picker_id: string;
    quality_grade: 'A' | 'B' | 'C' | 'reject';
    timestamp: string;
    synced: boolean;
    orchard_id: string;
    /** Fila del picker al escanear (para cobrar al precio de su variedad) */
    row_number?: number;
    bin_id?: string | null;
    /** Rechazado por el servidor: no se reintenta (motivo en failure_reason) */
    failed?: boolean;
    failure_reason?: string;
    /** Corrección (ms) ya sumada a timestamp por el desfase del reloj del móvil */
    clock_skew_ms?: number;
    /** Quién la escaneó: en un móvil compartido puede subirla otra cuenta (ownerRules.ts) */
    scanned_by?: string;
    owner_name?: string;
}

export interface HarvestStats {
    totalBuckets: number;
    payEstimate: number;
    tons: number;
    velocity: number;
    goalVelocity: number;
    binsFull: number;
}

// --- Slice Interfaces ---

export interface SettingsSlice {
    settings: HarvestSettings;
    updateSettings: (newSettings: Partial<HarvestSettings>) => Promise<void>;
}

export interface CrewSlice {
    crew: Picker[];
    presentCount: number;
    addPicker: (picker: Partial<Picker>) => Promise<void>;
    removePicker: (id: string) => Promise<void>;
    updatePicker: (id: string, updates: Partial<Picker>) => Promise<void>;
    unassignUser: (id: string) => Promise<void>;
}

/** Lo que aporta quien escanea; el id, el autor y el estado los pone el store */
export type NewScan = Omit<ScannedBucket, 'id' | 'synced' | 'failed' | 'failure_reason' | 'clock_skew_ms' | 'scanned_by' | 'owner_name'>;

export interface BucketSlice {
    buckets: ScannedBucket[];
    isScanning: boolean;
    lastScanTime: number | null;
    bucketRecords: BucketRecord[];
    /**
     * Guarda un escaneo. La promesa se resuelve cuando ya está en IndexedDB
     * (true) o si no se guardó (false): solo entonces se puede decir "Saved".
     */
    addBucket: (bucket: NewScan) => Promise<boolean>;
    /** Un lote de pegatinas en una sola escritura. Mismo resultado que addBucket, uno por escaneo y en su orden */
    addBuckets: (batch: NewScan[]) => Promise<boolean[]>;
    markAsSynced: (id: string) => void;
    markAsFailed: (id: string, reason: string) => void;
    /** Lo rechazado vuelve a estar pendiente (un admin reabrió el día); se sube como lo demás */
    retryRefused: () => Promise<void>;
    clearSynced: () => void;
}

export interface IntelligenceSlice {
    /** Contratos de la plantilla; sin leer (o quien no los ve), undefined: pago con el mínimo de la empresa */
    contractRates?: ContractRates;
    /** Solo los pide la página del manager: en las demás se queda en 'loading' */
    contractsStatus?: ReadStatus;
    payroll: {
        totalPiece: number;
        totalMinimum: number;
        finalTotal: number;
    };
    notifications: Notification[];
    stats: HarvestStats;
    recalculateIntelligence: () => void;
}

export interface RowSlice {
    rowAssignments: RowAssignment[];
    assignRow: (rowNumber: number, side: 'north' | 'south', pickerIds: string[]) => Promise<void>;
    assignRows: (rowNumbers: number[], side: 'north' | 'south', pickerIds: string[]) => Promise<void>;
    /** Team leader: lleva a gente de su equipo a una fila que el manager asignó a su equipo */
    moveTeamToRow: (rowNumber: number, pickerIds: string[]) => Promise<void>;
    updateRowProgress: (rowId: string, percentage: number) => Promise<void>;
    completeRow: (rowId: string) => Promise<void>;
}

// Orchestrator-only state (not in any slice)
/** ¿Se ha podido leer? 'loading' = todavía no se sabe */
export type ReadStatus = 'loading' | 'ok' | 'failed';

export interface OrchestratorSlice {
    /**
     * Última lectura de gente, cubetas y ajustes de pago del huerto. 'failed' =
     * lo que hay en memoria puede faltar o ser viejo: las pantallas lo dicen en
     * vez de enseñar ceros como si fueran el dato.
     */
    dataStatus: ReadStatus;
    /** orchard_id: el huerto que tiene en el servidor (null = ninguno; undefined = no se sabe) */
    currentUser: { name: string; role: string | null; id?: string; orchard_id?: string | null } | null;
    inventory: Bin[];
    orchard: { id: string; name?: string; total_rows?: number } | null;
    serverTimestamp: number | null;
    clockSkew: number;
    dayClosed: boolean;
    /** Día (NZ) al que se refiere dayClosed; null = aún no se sabe */
    dayClosedOn: string | null;
    /** ISO timestamp of last successful data sync from Supabase */
    lastSyncAt: string | null;
    // 🔧 U9: Changed from scalar to list to prevent event squashing
    recentQcInspections: Record<string, unknown>[];
    recentTimesheetUpdates: Record<string, unknown>[];
    /** Hora (ms) del último cambio de daily_attendance llegado en vivo; 0 = ninguno */
    attendanceChangedAt: number;
    /** Qué se ha podido leer del huerto en esta sesión (no se guarda en el navegador) */
    loadState: LoadState;
    // Orchestrator actions
    setGlobalState: (data: Partial<HarvestStoreState>) => void;
    fetchGlobalData: (orchardId?: string) => Promise<void>;
    setDayClosed: (closed: boolean) => void;
    reset: () => void;
}

// --- Full Store Type (Intersection of all slices) ---
export type HarvestStoreState = SettingsSlice
    & CrewSlice
    & BucketSlice
    & IntelligenceSlice
    & RowSlice
    & OrchardMapSlice
    & UISlice
    & OrchestratorSlice;

// Re-export for convenience
export type { OrchardMapSlice, OrchardBlock, UISlice };
