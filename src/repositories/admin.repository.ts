/**
 * Admin Repository — Domain queries for admin operations
 * Provides cross-orchard management capabilities.
 */
import { supabase } from '@/services/supabase';
import { fetchAllRows } from '@/utils/fetchAllRows';
import { searchWords } from '@/utils/searchText';
import { nzMidnight } from '@/utils/nzst';
import type { OrchardOverview, OrchardToday, UserRecord } from '@/services/admin.service';

export const adminRepository = {
    /** Huertos en uso, por nombre. Las cifras de hoy se piden aparte (null = sin leer) */
    async getAllOrchards(): Promise<OrchardOverview[]> {
        const { data, error } = await supabase
            .from('orchards')
            .select('id, name, total_rows')
            .is('deleted_at', null)
            .order('name');

        if (error) throw error;
        return (data || []).map(o => ({
            id: o.id,
            name: o.name,
            total_rows: o.total_rows || 0,
            checked_in_today: null,
            buckets_today: null,
        }));
    },

    /** Personas con entrada fichada y cubetas válidas (sin rechazos) de un día, por huerto */
    async getOrchardsToday(orchardIds: string[], date: string): Promise<Map<string, OrchardToday>> {
        const [attendance, buckets] = await Promise.all([
            fetchAllRows<{ orchard_id: string | null; picker_id: string }>((from, to) => supabase
                .from('daily_attendance')
                .select('orchard_id, picker_id')
                .eq('date', date)
                .not('check_in', 'is', null)
                .is('deleted_at', null)
                .order('id')
                .range(from, to)),
            // Contadas en el servidor: bajar las cubetas de toda la empresa eran miles de filas
            Promise.all(orchardIds.map(async id => {
                const { data, error } = await supabase.rpc('bucket_daily_grades', { p_orchard_id: id, p_since: nzMidnight(date) });
                if (error) throw error;
                return ((data ?? []) as { day: string; quality_grade: string | null; buckets: number }[])
                    .filter(r => String(r.day).slice(0, 10) === date && r.quality_grade !== 'reject')
                    .reduce((sum, r) => sum + Number(r.buckets), 0);
            })),
        ]);
        const people = new Map<string, Set<string>>();
        for (const a of attendance) {
            if (!a.orchard_id) continue;
            people.set(a.orchard_id, (people.get(a.orchard_id) ?? new Set()).add(a.picker_id));
        }
        return new Map(orchardIds.map((id, i) => [id, { checked_in_today: people.get(id)?.size ?? 0, buckets_today: buckets[i] }]));
    },

    /** Días con gente fichada en [since, until) que el manager no ha cerrado, por huerto */
    async getDaysNotClosed(since: string, until: string): Promise<Map<string, string[]>> {
        const [worked, closures] = await Promise.all([
            fetchAllRows<{ orchard_id: string | null; date: string }>((from, to) => supabase
                .from('daily_attendance')
                .select('orchard_id, date')
                .gte('date', since)
                .lt('date', until)
                .not('check_in', 'is', null)
                .is('deleted_at', null)
                .order('id')
                .range(from, to)),
            fetchAllRows<{ orchard_id: string; date: string }>((from, to) => supabase
                .from('day_closures')
                .select('orchard_id, date')
                .eq('status', 'closed')
                .is('deleted_at', null)
                .gte('date', since)
                .lt('date', until)
                .order('id')
                .range(from, to)),
        ]);
        const closed = new Set(closures.map(c => `${c.orchard_id}|${c.date}`));
        const open = new Map<string, string[]>();
        for (const key of [...new Set(worked.filter(w => w.orchard_id).map(w => `${w.orchard_id}|${w.date}`))].sort()) {
            if (closed.has(key)) continue;
            const [orchardId, date] = key.split('|');
            open.set(orchardId, [...(open.get(orchardId) ?? []), date]);
        }
        return open;
    },

    /** Get all users with optional filters */
    async getAllUsers(filters?: {
        role?: string;
        orchardId?: string;
        search?: string;
    }): Promise<UserRecord[]> {
        // Por páginas: con más de 1000 cuentas los totales de la pantalla se quedaban cortos
        return fetchAllRows<UserRecord>((from, to) => {
            let query = supabase
                .from('users')
                .select('id, email, full_name, role, is_active, orchard_id, created_at')
                .order('full_name')
                .order('id');

            if (filters?.role) query = query.eq('role', filters.role);
            if (filters?.orchardId) query = query.eq('orchard_id', filters.orchardId);
            // Un filtro por palabra (se exigen todas), entre comillas y con % y _ como texto
            for (const word of searchWords(filters?.search ?? '')) {
                const pattern = `"%${word.replace(/[\\%_]/g, '\\$&').replace(/[\\"]/g, '\\$&')}%"`;
                query = query.or(`full_name.ilike.${pattern},email.ilike.${pattern}`);
            }
            return query.range(from, to);
        });
    },

    /** Update a user's role */
    async updateUserRole(userId: string, newRole: string): Promise<void> {
        const { error } = await supabase
            .from('users')
            .update({ role: newRole, updated_at: new Date().toISOString() })
            .eq('id', userId);
        if (error) throw error;
    },

    /** Deactivate a user (soft-delete) */
    async deactivateUser(userId: string): Promise<void> {
        const { error } = await supabase
            .from('users')
            .update({ is_active: false, updated_at: new Date().toISOString() })
            .eq('id', userId);
        if (error) throw error;
    },

    /** Reactivate a user */
    async reactivateUser(userId: string): Promise<void> {
        const { error } = await supabase
            .from('users')
            .update({ is_active: true, updated_at: new Date().toISOString() })
            .eq('id', userId);
        if (error) throw error;
    },
};
