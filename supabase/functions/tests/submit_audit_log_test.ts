/**
 * submit-audit-log: la entrada se guarda a nombre de quien llama (no del
 * user_id/user_email del cuerpo) y con la hora del servidor.
 */
import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { RUN, call, cleanupAll, onCleanup, seededId, seededToken, service, show, testOpts } from './_helpers.ts'

Deno.test({ name: 'submit-audit-log records the caller, not the body', ...testOpts, fn: async () => {
    onCleanup(() => service.from('audit_logs').delete().eq('new_values->details->>run', RUN))
    onCleanup(() => service.from('audit_logs').delete().eq('new_values->>event', 'eft_huge'))
    try {
        const runnerId = await seededId('runner')
        const adminId = await seededId('admin')
        const r = await call('submit-audit-log', {
            token: await seededToken('runner'),
            headers: { 'X-Forwarded-For': '203.0.113.7' },
            body: {
                entries: [{
                    event_type: 'eft.test',
                    severity: 'info',
                    action: 'eft_forged',
                    user_id: adminId,                 // intenta firmar como admin
                    user_email: 'admin@harvestpro.nz',
                    created_at: '2000-01-01T00:00:00Z', // e inventar la hora
                    details: { run: RUN, nested: { ok: true } },
                }],
            },
        })
        assertEquals(r.status, 200, show(r))
        assertEquals(r.json.count, 1)

        const { data, error } = await service.from('audit_logs')
            .select('user_id, user_email, created_at, action, new_values')
            .eq('new_values->details->>run', RUN)
        assertEquals(error, null)
        assertEquals(data?.length, 1)
        const row = data![0]
        assertEquals(row.user_id, runnerId)
        assertEquals(row.user_email, 'runner@harvestpro.nz')
        assertEquals(row.action, 'CUSTOM')
        assertEquals(row.new_values.event, 'eft_forged')
        assertEquals(row.new_values.details.nested, { ok: true })
        assert(Date.now() - new Date(row.created_at).getTime() < 10 * 60_000, `created_at was not server time: ${row.created_at}`)

        // Una entrada que la BD no admite no tira el lote: el móvil lo reenvía
        // entero y ya no se auditaba nada más de esa sesión
        const event = (name: string, details: Record<string, unknown>) => ({ event_type: 'eft.test', severity: 'info', action: name, details: { run: RUN, ...details } })
        const odd = await call('submit-audit-log', { token: await seededToken('runner'), body: { entries: [
            event('eft_cut_emoji', { name: 'Ana \ud83d', code: 'A\u00001' }),
            { ...event('eft_no_email', {}), user_email: 'ana@localhost' },
            { ...event('eft_huge', {}), details: { run: RUN, dump: 'x'.repeat(300_000) } },
            // Lo raro también puede ser el nombre de un campo, o un dato suelto del evento
            event('eft_odd_keys', { 'k\u0000': 1, nested: [{ 'n\ud83d': '\\u0000' }] }),
            { ...event('eft_odd_fields', {}), orchard_id: null, entity_id: 5 },
        ] } })
        assertEquals(odd.status, 200, show(odd))
        const { data: rows } = await service.from('audit_logs').select('new_values').like('new_values->>event', 'eft_%').gte('created_at', row.created_at)
        const details = (name: string) => rows!.find(x => x.new_values.event === name)?.new_values.details
        assertEquals(details('eft_cut_emoji'), { run: RUN, name: 'Ana \ufffd', code: 'A1' })
        assertEquals(details('eft_no_email'), { run: RUN })
        assertEquals(details('eft_huge').truncated, true)
        assertEquals(details('eft_odd_keys'), { run: RUN, k: 1, nested: [{ 'n\ufffd': '\\u0000' }] })
        assertEquals(details('eft_odd_fields'), { run: RUN })
        assert(JSON.stringify(details('eft_huge')).length < 30_000)
    } finally {
        await cleanupAll()
    }
} })
