/**
 * Mínimo por hora de cada persona un día: el de la empresa (el más alto de sus
 * huertos) o, si es mayor, la tarifa de su contrato LOS DÍAS que cubre (nadie
 * cobra menos de lo firmado). También los contratos ya terminados: terminar uno
 * el viernes bajaba al mínimo la semana ya trabajada. El legal de cada día lo
 * pone dayPay. Lo usan calculate-payroll y check-compliance.
 */
import { companyMinWageOn, contractRateOn, PAY_CONTRACT_STATUSES, type ContractRate, type MinWageSetting } from './pay-rules.ts'
import { dbFailure } from './errors.ts'
import { fetchAllRows } from './fetch-all-rows.ts'

// deno-lint-ignore no-explicit-any
type SupabaseLike = any

export async function minWageReader(
    settings: ReadonlyArray<MinWageSetting>,
    /** Con los permisos de quien pregunta: quien no lee contratos (team leader) recibe el de la empresa */
    supabase: SupabaseLike,
    /** Solo estas personas; sin lista, todas */
    pickerIds?: string[],
): Promise<(pickerId: string, dateYMD: string) => number> {
    const byPerson = new Map<string, ContractRate[]>()
    try {
        // Por páginas (con los terminados se pasa de 1000 filas) y con error si no se
        // pueden leer: antes se ignoraba y todos cobraban el mínimo sin avisar
        const rows = await fetchAllRows<ContractRate & { employee_id: string }>((from, to) => {
            const q = supabase
                .from('contracts')
                .select('employee_id, hourly_rate, hourly_rate_history, start_date, end_date, status, updated_at')
                // Un contrato borrado no sube el mínimo de nadie
                .is('deleted_at', null)
                .in('status', [...PAY_CONTRACT_STATUSES])
            return (pickerIds ? q.in('employee_id', pickerIds) : q).order('id').range(from, to)
        })
        for (const k of rows) byPerson.set(k.employee_id, [...(byPerson.get(k.employee_id) ?? []), k])
    } catch (e) {
        throw dbFailure('Contracts', e as { message: string; code?: string })
    }
    return (pickerId, dateYMD) => Math.max(companyMinWageOn(settings, dateYMD), contractRateOn(byPerson.get(pickerId) ?? [], dateYMD))
}
