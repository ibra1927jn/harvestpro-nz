// =============================================
// HHRR SERVICE TESTS
// =============================================
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

import {
  fetchHRSummary,
  fetchEmployees,
  fetchPayroll,
  fetchComplianceAlerts,
  loadHRDashboard,
  changeContract,
  correctEmployee,
  saveNewContract,
} from '../hhrr.service';
import { contractRepository2 } from '@/repositories/contract.repository';
import { userRepository2 } from '@/repositories/user.repository';
import { supabase } from '../supabase';

// =============================================
// MOCK DATA
// =============================================

const MOCK_USERS = [
  {
    id: 'u-001',
    full_name: 'James Wilson',
    email: 'james@test.nz',
    role: 'picker',
    is_active: true,
    orchard_id: 'o-001',
  },
  {
    id: 'u-002',
    full_name: 'Sarah Chen',
    email: 'sarah@test.nz',
    role: 'picker',
    is_active: true,
    orchard_id: 'o-001',
  },
  {
    id: 'u-003',
    full_name: 'Mike Brown',
    email: 'mike@test.nz',
    role: 'team_leader',
    is_active: false,
    orchard_id: 'o-001',
  },
];

const MOCK_CONTRACTS = [
  {
    id: 'c-001',
    employee_id: 'u-001',
    type: 'seasonal',
    status: 'active',
    start_date: '2026-01-01',
    end_date: '2026-04-01',
    hourly_rate: 23.5,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    users: { full_name: 'James Wilson' },
  },
  {
    id: 'c-002',
    employee_id: 'u-002',
    type: 'casual',
    status: 'expiring',
    start_date: '2026-01-15',
    end_date: '2026-02-20',
    hourly_rate: 23.5,
    notes: 'Short-term',
    created_at: '2026-01-15T00:00:00Z',
    updated_at: '2026-01-15T00:00:00Z',
    users: { full_name: 'Sarah Chen' },
  },
];

const MOCK_ATTENDANCE = [
  {
    picker_id: 'u-001',
    check_in: '2026-02-13T07:00:00Z',
    check_out: '2026-02-13T15:00:00Z',
  },
  {
    picker_id: 'u-002',
    check_in: '2026-02-13T08:00:00Z',
    check_out: '2026-02-13T14:00:00Z',
  },
];

const MOCK_BUCKET_RECORDS = [
  { picker_id: 'u-001', scanned_at: '2026-02-13T10:00:00Z' },
  { picker_id: 'u-001', scanned_at: '2026-02-13T11:00:00Z' },
  { picker_id: 'u-002', scanned_at: '2026-02-13T12:00:00Z' },
];

/**
 * Consulta de mentira que admite cualquier filtro y responde las filas de su tabla.
 * (Las de antes no encajaban con las consultas de verdad: fallaban, el servicio
 * lo callaba con 0 y [], y la prueba pasaba sin comprobar nada.)
 */
function mockTables(tables: Record<string, unknown[]>) {
  (supabase.from as Mock).mockImplementation((table: string) => {
    const rows = tables[table] ?? [];
    const chain: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
        Promise.resolve({ data: rows, error: null, count: rows.length }).then(ok, ko),
    };
    for (const m of ['select', 'eq', 'in', 'is', 'gte', 'lte', 'lt', 'not', 'or', 'order', 'limit', 'range']) chain[m] = () => chain;
    for (const m of ['single', 'maybeSingle']) chain[m] = () => Promise.resolve({ data: rows[0] ?? null, error: null });
    return chain;
  });
}

// =============================================
// TESTS
// =============================================

describe('HHRR Service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(supabase, 'from');
  });

  // =============================================
  // fetchHRSummary
  // =============================================
  describe('fetchHRSummary', () => {
    it('should return summary with active worker counts', async () => {
      mockTables({ pickers: MOCK_USERS.map(u => ({ ...u, name: u.full_name })), contracts: MOCK_CONTRACTS, daily_attendance: MOCK_ATTENDANCE, bucket_records: MOCK_BUCKET_RECORDS });

      const summary = await fetchHRSummary('o-001');

      expect(summary.activeWorkers).toBe(MOCK_USERS.length);
      expect(summary.pendingContracts).toBe(2); // uno sin copia firmada y otro caducando
      expect(summary.payrollThisWeek).toBeGreaterThan(0);
    });

    it('what cannot be read is null, not zero', async () => {
      (supabase.from as Mock).mockImplementation(() => ({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: null, error: { message: 'fail' } }),
            in: vi.fn().mockResolvedValue({ data: null, error: { message: 'fail' } }),
            gte: vi.fn().mockReturnValue({
              lte: vi.fn().mockResolvedValue({ data: null, error: { message: 'fail' } }),
            }),
          }),
        }),
      }));

      const summary = await fetchHRSummary('o-001');
      expect(summary.activeWorkers).toBeNull();
    });
  });

  // =============================================
  // fetchEmployees
  // =============================================
  describe('fetchEmployees', () => {
    it('should return enriched employee list', async () => {
      let callCount = 0;
      (supabase.from as Mock).mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({
                  data: MOCK_USERS,
                  error: null,
                }),
              }),
            }),
          };
        } else {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({
                data: MOCK_CONTRACTS,
                error: null,
              }),
            }),
          };
        }
      });

      const employees = await fetchEmployees('o-001');
      expect(employees).toBeDefined();
      expect(Array.isArray(employees)).toBe(true);
    });

    it('should return empty array on error', async () => {
      (supabase.from as Mock).mockImplementation(() => ({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({ data: null, error: { message: 'fail' } }),
          }),
        }),
      }));

      const employees = await fetchEmployees('o-001');
      expect(employees).toEqual([]);
    });
  });

  // =============================================
  // fetchPayroll
  // =============================================
  describe('fetchPayroll', () => {
    it('should join attendance + bucket_records for payroll', async () => {
      mockTables({ pickers: MOCK_USERS.map(u => ({ ...u, name: u.full_name })), contracts: MOCK_CONTRACTS, daily_attendance: MOCK_ATTENDANCE, bucket_records: MOCK_BUCKET_RECORDS });

      const payroll = await fetchPayroll('o-001');
      const first = payroll!.find(p => p.employee_id === 'u-001');
      expect(first).toMatchObject({ buckets_picked: 2 });
      expect(first!.total_pay).toBeGreaterThan(0);
    });
  });

  // =============================================
  // fetchComplianceAlerts
  // =============================================
  describe('fetchComplianceAlerts', () => {
    it('should detect expiring contracts', async () => {
      let callCount = 0;
      (supabase.from as Mock).mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                gte: vi.fn().mockReturnValue({
                  lte: vi.fn().mockResolvedValue({
                    data: [
                      {
                        ...MOCK_CONTRACTS[1],
                        end_date: '2026-02-20',
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        } else {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({
                  data: MOCK_USERS,
                  error: null,
                }),
              }),
            }),
          };
        }
      });

      const alerts = await fetchComplianceAlerts('o-001');
      expect(alerts).toBeDefined();
      expect(Array.isArray(alerts)).toBe(true);
    });

    it('should return empty array on error', async () => {
      (supabase.from as Mock).mockImplementation(() => ({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            gte: vi.fn().mockReturnValue({
              lte: vi.fn().mockResolvedValue({ data: null, error: { message: 'fail' } }),
            }),
            eq: vi.fn().mockResolvedValue({ data: null, error: { message: 'fail' } }),
          }),
        }),
      }));

      const alerts = await fetchComplianceAlerts('o-001');
      expect(alerts).toEqual([]);
    });
  });

  // =============================================
  // R9 REGRESSION TESTS
  // =============================================
});

// money-1: terminar un contrato guarda el día en que acaba
describe('changeContract', () => {
  it('terminating goes through terminate (sets the end date); the rest updates as before', async () => {
    const row = { updated_at: 'v2', status: 'active', start_date: '2026-08-01', end_date: null, hourly_rate: 25 };
    const terminate = vi.spyOn(contractRepository2, 'terminate').mockResolvedValue(row);
    const updateOne = vi.spyOn(contractRepository2, 'updateOne').mockResolvedValue(row);
    await changeContract('c-1', { status: 'terminated' }, 'v1');
    expect(terminate).toHaveBeenCalledWith('c-1', {}, 'v1');
    expect(updateOne).not.toHaveBeenCalled();
    await changeContract('c-1', { status: 'terminated', end_date: '2026-12-31' });
    expect(updateOne).toHaveBeenLastCalledWith('c-1', { status: 'terminated', end_date: '2026-12-31' }, undefined);
    expect(await changeContract('c-1', { status: 'active', end_date: '2027-04-30' }, 'v1')).toBe(row);
    expect(updateOne).toHaveBeenLastCalledWith('c-1', { status: 'active', end_date: '2027-04-30' }, 'v1');
    expect(terminate).toHaveBeenCalledTimes(1);
  });
});

describe('saveNewContract', () => {
  it('checks the rate against the legal minimum of the day the contract starts', async () => {
    const insertOne = vi.spyOn(contractRepository2, 'insertOne').mockResolvedValue({ id: 'c-9' });
    const contract = { employee_id: 'e1', orchard_id: 'o1', type: 'seasonal' as const, hourly_rate: 23.5 };
    // Hasta el 31 de marzo de 2026 el mínimo era 23.50
    await expect(saveNewContract({ ...contract, start_date: '2026-03-02' })).resolves.toEqual({ id: 'c-9' });
    insertOne.mockClear();
    await expect(saveNewContract({ ...contract, start_date: '2026-04-01' })).rejects.toThrow('$23.95');
    expect(insertOne).not.toHaveBeenCalled();
  });
});

describe('correctEmployee', () => {
  it('writes only the name or the sticker ID, whichever was corrected', async () => {
    const updatePerson = vi.spyOn(userRepository2, 'updatePerson').mockResolvedValue();
    await correctEmployee('p1', { full_name: 'Ana Tui' });
    expect(updatePerson).toHaveBeenLastCalledWith('p1', { name: 'Ana Tui' });
    await correctEmployee('p1', { code: 'P101' });
    expect(updatePerson).toHaveBeenLastCalledWith('p1', { picker_id: 'P101' });
  });
});

describe('loadHRDashboard', () => {
  it('fails when the staff list cannot be read, instead of answering with an empty company', async () => {
    vi.spyOn(userRepository2, 'getStaff').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(loadHRDashboard()).rejects.toThrow('Failed to fetch');
  });
});
