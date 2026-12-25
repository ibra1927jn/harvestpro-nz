/**
 * Contract Repository Tests
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { supabase } from '@/services/supabase';
import { contractRepository2 } from './contract.repository';
import { FakeTables } from '@/test/fakeTables';
import { ChangedMeanwhileError } from '@/utils/changedMeanwhileError';

function mockChain(result: { data?: unknown; error?: unknown }) {
    const chain: Record<string, unknown> = {
        select: vi.fn(() => chain), eq: vi.fn(() => chain), in: vi.fn(() => chain),
        not: vi.fn(() => chain), lte: vi.fn(() => chain), gte: vi.fn(() => chain),
        lt: vi.fn(() => chain), order: vi.fn(() => chain), range: vi.fn(() => chain), is: vi.fn(() => chain),
        then: (onF?: (v: unknown) => unknown, onR?: (r: unknown) => unknown) =>
            Promise.resolve(result).then(onF, onR),
    };
    return chain;
}

describe('contractRepository2', () => {
    let fromSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        vi.restoreAllMocks();
        fromSpy = vi.spyOn(supabase, 'from').mockReturnValue(mockChain({ data: [], error: null }) as never);
    });

    describe('listOpen', () => {
        it('returns draft, active and expiring contracts, paged with a stable order', async () => {
            const contracts = [{ id: 'c1', employee_id: 'e1', status: 'draft', end_date: null }];
            const chain = mockChain({ data: contracts, error: null });
            fromSpy.mockReturnValue(chain as never);
            const result = await contractRepository2.listOpen();
            expect(result).toEqual(contracts);
            expect(fromSpy).toHaveBeenCalledWith('contracts');
            expect(chain.in).toHaveBeenCalledWith('status', ['draft', 'active', 'expiring']);
            expect(chain.order).toHaveBeenCalledWith('id');
            expect(chain.range).toHaveBeenCalledWith(0, 999);
        });

        it('filters by orchardId', async () => {
            const chain = mockChain({ data: [], error: null });
            fromSpy.mockReturnValue(chain as never);
            const result = await contractRepository2.listOpen('orch-1');
            expect(result).toEqual([]);
            expect(chain.eq).toHaveBeenCalledWith('orchard_id', 'orch-1');
        });

        it('returns empty on null data', async () => {
            fromSpy.mockReturnValue(mockChain({ data: null, error: null }) as never);
            expect(await contractRepository2.listOpen()).toEqual([]);
        });

        it('throws on error', async () => {
            fromSpy.mockReturnValue(mockChain({ data: null, error: { message: 'rls' } }) as never);
            await expect(contractRepository2.listOpen()).rejects.toBeTruthy();
        });
    });

    describe('getAll', () => {
        it('returns all contracts sorted', async () => {
            const contracts = [{ id: 'c1', status: 'active' }];
            fromSpy.mockReturnValue(mockChain({ data: contracts, error: null }) as never);
            const result = await contractRepository2.getAll();
            expect(result).toEqual(contracts);
        });

        it('throws on error', async () => {
            fromSpy.mockReturnValue(mockChain({ data: null, error: { message: 'fail' } }) as never);
            await expect(contractRepository2.getAll()).rejects.toBeTruthy();
        });
    });

    // Antes un fallo volvía como «ninguno»: sin alertas y todos «sin contrato»
    it.each([
        ['getExpiringSoon', () => contractRepository2.getExpiringSoon(undefined, '2026-03-04', '2026-03-18')],
        ['getExpiredButActive', () => contractRepository2.getExpiredButActive()],
        ['getByEmployeeIds', () => contractRepository2.getByEmployeeIds(['e1'])],
    ])('%s throws when it cannot read', async (_name, read) => {
        fromSpy.mockReturnValue(mockChain({ data: null, error: { message: '500' } }) as never);
        await expect(read()).rejects.toMatchObject({ message: '500' });
    });

    describe('getExpiringSoon', () => {
        it('returns expiring contracts', async () => {
            const contracts = [{ id: 'c1', end_date: '2026-03-10' }];
            fromSpy.mockReturnValue(mockChain({ data: contracts, error: null }) as never);
            const result = await contractRepository2.getExpiringSoon('orch-1', '2026-03-04', '2026-03-18');
            expect(result).toEqual(contracts);
        });

        it('returns empty on null', async () => {
            fromSpy.mockReturnValue(mockChain({ data: null, error: null }) as never);
            expect(await contractRepository2.getExpiringSoon(undefined, '2026-03-04', '2026-03-18')).toEqual([]);
        });
    });

    describe('getExpiredButActive', () => {
        it('returns expired-active contracts', async () => {
            const result = await contractRepository2.getExpiredButActive();
            expect(result).toEqual([]);
            expect(fromSpy).toHaveBeenCalledWith('contracts');
        });

        it('filters by orchardId', async () => {
            const result = await contractRepository2.getExpiredButActive('orch-1');
            expect(result).toEqual([]);
        });
    });

    // money-1: sin fecha de fin, la tarifa de los días ya trabajados se perdía
    describe('terminate', () => {
        function updateChain(results: Array<{ id: string } | null>) {
            const chain: Record<string, ReturnType<typeof vi.fn>> = {};
            for (const m of ['update', 'eq', 'or', 'lte', 'select']) chain[m] = vi.fn(() => chain);
            chain.maybeSingle = vi.fn(() => Promise.resolve({ data: results.shift() ?? null, error: null }));
            return chain;
        }

        beforeEach(() => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(new Date('2026-09-10T20:30:00Z')); // viernes 11, 08:30 en NZ
        });
        afterEach(() => vi.useRealTimers());

        it('an open contract ends today (NZ date)', async () => {
            const chain = updateChain([{ id: 'c1' }]);
            fromSpy.mockReturnValue(chain as never);
            await contractRepository2.terminate('c1');
            expect(chain.update).toHaveBeenCalledTimes(1);
            expect(chain.update).toHaveBeenCalledWith({ status: 'terminated', end_date: '2026-09-11' });
            // Sin fecha de fin, o con una pactada más tarde (de temporada): acaba hoy
            expect(chain.or).toHaveBeenCalledWith('end_date.is.null,end_date.gt.2026-09-11');
            expect(chain.lte).toHaveBeenCalledWith('start_date', '2026-09-11');
        });

        it('a contract that had already ended (or has not started) keeps its dates', async () => {
            const chain = updateChain([null, { id: 'c1' }]);
            fromSpy.mockReturnValue(chain as never);
            await contractRepository2.terminate('c1');
            expect(chain.update).toHaveBeenLastCalledWith({ status: 'terminated' });
        });

        it('says so when the contract does not exist or is not allowed', async () => {
            fromSpy.mockReturnValue(updateChain([null, null]) as never);
            await expect(contractRepository2.terminate('c1')).rejects.toThrow(/not found or not allowed/);
        });
    });

    describe('getByEmployeeIds', () => {
        it('returns empty for empty ids', async () => {
            const result = await contractRepository2.getByEmployeeIds([]);
            expect(result).toEqual([]);
        });

        it('returns contracts by employee ids', async () => {
            const contracts = [{ employee_id: 'e1', type: 'permanent' }];
            fromSpy.mockReturnValue(mockChain({ data: contracts, error: null }) as never);
            const result = await contractRepository2.getByEmployeeIds(['e1']);
            expect(result).toEqual(contracts);
        });

        it('returns empty on null data', async () => {
            fromSpy.mockReturnValue(mockChain({ data: null, error: null }) as never);
            expect(await contractRepository2.getByEmployeeIds(['e1'])).toEqual([]);
        });
    });
});

// offices-7: la lista se abrió antes de que otra persona cambiara el contrato
describe('a contract somebody else changed meanwhile', () => {
    const OLD = '2026-12-01T00:00:00Z';
    const setup = (row: Record<string, unknown>) => {
        const db = new FakeTables({ contracts: [{ id: 'c1', status: 'active', start_date: '2026-08-01', end_date: '2027-01-31', hourly_rate: 25, updated_at: OLD, ...row }] });
        vi.spyOn(supabase, 'from').mockImplementation(((t: string) => db.from(t)) as never);
        return db.tables.contracts[0];
    };
    beforeEach(() => vi.restoreAllMocks());

    it('is not renewed from the old copy', async () => {
        const row = setup({ status: 'terminated', end_date: '2026-12-20', updated_at: '2026-12-20T00:00:00Z' });
        await expect(contractRepository2.updateOne('c1', { status: 'active', end_date: '2027-06-30' }, OLD)).rejects.toBeInstanceOf(ChangedMeanwhileError);
        expect(row).toMatchObject({ status: 'terminated', end_date: '2026-12-20' });
    });

    it.each([['a longer contract', { end_date: '2099-06-30' }], ['one that already ended', { end_date: '2020-06-30' }]])('nor terminated from it (%s)', async (_what, now) => {
        const row = setup({ ...now, updated_at: '2026-12-20T00:00:00Z' });
        await expect(contractRepository2.terminate('c1', {}, OLD)).rejects.toBeInstanceOf(ChangedMeanwhileError);
        expect(row).toMatchObject({ status: 'active', ...now });
    });

    // La respuesta del primer intento se perdió: decir «no se guardó» invitaba a renovar dos veces
    it('the same change sent again after a lost answer is already saved, not a clash', async () => {
        const row = setup({ end_date: '2027-06-30', updated_at: '2026-12-20T00:00:00Z' });
        expect(await contractRepository2.updateOne('c1', { status: 'active', end_date: '2027-06-30' }, OLD)).toMatchObject({ updated_at: '2026-12-20T00:00:00Z' });
        Object.assign(row, { status: 'terminated', end_date: '2026-12-20' });
        expect(await contractRepository2.terminate('c1', {}, OLD)).toMatchObject({ updated_at: '2026-12-20T00:00:00Z' });
        expect(row).toMatchObject({ status: 'terminated', end_date: '2026-12-20', updated_at: '2026-12-20T00:00:00Z' });
    });

    it('with the copy up to date it is saved, and the new version comes back for the next change', async () => {
        const row = setup({});
        const next = await contractRepository2.updateOne('c1', { hourly_rate: 26 }, OLD);
        expect(next).toMatchObject({ updated_at: row.updated_at, hourly_rate: 26 });
        await contractRepository2.terminate('c1', {}, next.updated_at!);
        expect(row).toMatchObject({ status: 'terminated', hourly_rate: 26 });
    });

    it('one that cannot be seen or changed keeps its own message', async () => {
        setup({});
        await expect(contractRepository2.updateOne('c2', { hourly_rate: 26 }, OLD)).rejects.toThrow(/not found or not allowed/);
    });
});
