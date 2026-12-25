/**
 * admin.service.ts — HR/Admin Service
 * 
 * Provides cross-orchard management capabilities for system administrators.
 * Read operations stay client-side (RLS-protected).
 * Write operations delegate to server-side Edge Function (owner-only).
 */
import { logger } from '@/utils/logger';
import { adminRepository } from '@/repositories/admin.repository';
import { attendanceRepository } from '@/repositories/attendance.repository';
import { edgeFunctionsRepository } from '@/repositories/edge-functions.repository';
import { listDocumentsToRenew } from '@/services/hhrr.service';
import { payrollService } from '@/services/payroll.service';
import { totalHourlyPay } from '@/services/payroll/hourlyPay';
import { payWeekOf, round2 } from '@/services/harvestMetrics/pay';
import { addDaysYMD, todayNZST } from '@/utils/nzst';

/** Cifras de hoy de un huerto; null = no se han podido leer (se pinta «—», no 0) */
export interface OrchardToday {
    /** Personas con entrada fichada hoy */
    checked_in_today: number | null;
    /** Cubetas válidas de hoy (sin rechazos) */
    buckets_today: number | null;
}

export interface OrchardOverview extends OrchardToday {
    id: string;
    name: string;
    total_rows: number;
}

/** Lo que hay que revisar en la empresa; null = no se ha podido leer */
export interface ComplianceFacts {
    /** Semana de pago: a cuánta gente hubo que completarle hasta el mínimo */
    pay: { toppedUp: number; people: number; topUp: number } | null;
    documents: { expired: number; expiring: number } | null;
    /** Turnos sin hora de salida (días pasados, o de hoy con más de 14 h) */
    openShifts: number | null;
    /** Días trabajados y sin cerrar de los últimos UNCLOSED_DAYS días, por huerto */
    daysNotClosed: Map<string, string[]> | null;
}

export const UNCLOSED_DAYS = 7;

export interface UserRecord {
    id: string;
    email: string;
    full_name: string;
    role: string;
    is_active: boolean;
    orchard_id: string | null;
    orchard_name?: string;
    created_at: string;
}

/** done = quitado; none = no tenía 2FA; failed = no se pudo (sin red, sin permiso…) */
export type Reset2faResult = 'done' | 'none' | 'failed';

export const adminService = {
    /** Huertos en uso con lo de hoy. Lanza si no se pueden leer los huertos */
    async getAllOrchards(): Promise<OrchardOverview[]> {
        const orchards = await adminRepository.getAllOrchards();
        try {
            const today = await adminRepository.getOrchardsToday(orchards.map(o => o.id), todayNZST());
            return orchards.map(o => ({ ...o, ...today.get(o.id) }));
        } catch (error) {
            logger.warn('[AdminService] Failed to read today per orchard:', error);
            return orchards;
        }
    },

    /** Todas las cuentas (filtros opcionales). Lanza si no se pueden leer */
    async getAllUsers(filters?: {
        role?: string;
        orchardId?: string;
        search?: string;
    }): Promise<UserRecord[]> {
        return adminRepository.getAllUsers(filters);
    },

    /**
     * Lo que hay que revisar, contado con datos reales (sin nota ni porcentaje de
     * «cumplimiento»: la app no puede certificar que se cumple la ley). Cada
     * parte falla por separado.
     */
    async getComplianceFacts(): Promise<ComplianceFacts> {
        const today = todayNZST();
        const week = payWeekOf(today);
        const read = async <T>(what: string, job: Promise<T>): Promise<T | null> => {
            try {
                return await job;
            } catch (error) {
                logger.warn(`[AdminService] Failed to read ${what}:`, error);
                return null;
            }
        };
        const [payroll, documents, openShifts, daysNotClosed] = await Promise.all([
            read('the pay week', payrollService.calculatePayroll(undefined, week.start, week.end)),
            read('document expiries', listDocumentsToRenew()),
            read('open shifts', attendanceRepository.getUnclosedPastShifts(today)),
            read('day closures', adminRepository.getDaysNotClosed(addDaysYMD(today, -UNCLOSED_DAYS), today)),
        ]);
        const expired = documents?.filter(d => (d.expires_at ?? today) < today).length ?? 0;
        return {
            pay: payroll && {
                toppedUp: payroll.compliance.workers_below_minimum,
                people: payroll.compliance.workers_total,
                topUp: round2(payroll.summary.total_top_up - totalHourlyPay(payroll.picker_breakdown)),
            },
            documents: documents && { expired, expiring: documents.length - expired },
            openShifts: openShifts?.length ?? null,
            daysNotClosed,
        };
    },

    /**
     * Update a user's role — via Edge Function (server-side, owner-only)
     */
    async updateUserRole(userId: string, newRole: string): Promise<boolean> {
        try {
            const { error } = await edgeFunctionsRepository.invoke('manage-admin', {
                action: 'update_role',
                user_id: userId,
                new_role: newRole,
            });
            if (error) throw new Error(error.message);
            return true;
        } catch (error) {
            logger.error('[AdminService] Failed to update user role:', (error as Error).message);
            return false;
        }
    },

    /**
     * Deactivate a user (soft-delete) — via Edge Function (server-side, owner-only)
     */
    async deactivateUser(userId: string): Promise<boolean> {
        try {
            const { error } = await edgeFunctionsRepository.invoke('manage-admin', {
                action: 'deactivate',
                user_id: userId,
            });
            if (error) throw new Error(error.message);
            return true;
        } catch (error) {
            logger.error('[AdminService] Failed to deactivate user:', (error as Error).message);
            return false;
        }
    },

    /**
     * Reactivate a user — via Edge Function (server-side, owner-only)
     */
    async reactivateUser(userId: string): Promise<boolean> {
        try {
            const { error } = await edgeFunctionsRepository.invoke('manage-admin', {
                action: 'reactivate',
                user_id: userId,
            });
            if (error) throw new Error(error.message);
            return true;
        } catch (error) {
            logger.error('[AdminService] Failed to reactivate user:', (error as Error).message);
            return false;
        }
    },

    /**
     * Quitar el 2FA a quien perdió el móvil del autenticador: el servidor cierra
     * sus sesiones y, al entrar con su contraseña, la app le pide configurarlo otra vez
     */
    async resetTwoFactor(userId: string): Promise<Reset2faResult> {
        try {
            const { data, error } = await edgeFunctionsRepository.invoke<{ factors_removed?: number }>('manage-admin', {
                action: 'reset_2fa',
                user_id: userId,
            });
            if (error) throw new Error(error.message);
            return (data?.factors_removed ?? 0) > 0 ? 'done' : 'none';
        } catch (error) {
            logger.error('[AdminService] Failed to reset 2FA:', (error as Error).message);
            return 'failed';
        }
    },
};

