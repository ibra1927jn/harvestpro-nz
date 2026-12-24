/**
 * Nómina → fichajes: quien tiene una ausencia aprobada hoy sale marcado
 * (el pago de la ausencia lo hace el programa de nóminas).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/repositories/edge-functions.repository', () => ({ edgeFunctionsRepository: { invoke: vi.fn() } }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));
const useLeaveOnDay = vi.hoisted(() => vi.fn((_orchardId?: string, opts?: { withType?: boolean }) => new Map([
  ['p1', { picker_id: 'p1', half_day: true, ...(opts?.withType ? { type: 'sick' } : {}) }],
  ['p9', { picker_id: 'p9', half_day: false, ...(opts?.withType ? { type: 'annual' } : {}) }],
])));
vi.mock('@/hooks/useLeave', () => ({ useLeaveOnDay }));

import { payrollService } from '@/services/payroll.service';
import { TimesheetsTab } from './TimesheetsTab';
import { useHarvestStore } from '@/stores/useHarvestStore';

const asRole = (role: string) => useHarvestStore.setState({
  crew: [{ id: 'p9', name: 'Rua Hall' }] as never,
  currentUser: { id: 'u1', name: 'Me', role },
});

describe('TimesheetsTab — leave', () => {
  beforeEach(() => {
    useLeaveOnDay.mockClear();
    vi.spyOn(payrollService, 'fetchTimesheets').mockResolvedValue([{
      id: 'att-1', picker_id: 'p1', picker_name: 'Aroha', date: '2026-10-23', check_in: '2026-10-22T19:00:00Z',
      check_out: '2026-10-22T23:00:00Z', hours_worked: 4, verified_by: null, is_verified: false, orchard_id: 'o1',
      updated_at: '2026-10-22T23:00:00Z',
    }]);
  });

  it('payroll sees who is on leave today and the type (the payroll program needs it)', async () => {
    asRole('payroll_admin');
    render(<TimesheetsTab orchardId="o1" />);
    expect((await screen.findByTestId('ts-on-leave-p1')).textContent).toBe('On leave (Sick leave)');
    const banner = screen.getByTestId('ts-on-leave-today');
    expect(banner.textContent).toContain('On approved leave today: 2');
    expect(banner.textContent).toContain('Rua Hall (Annual leave)');
    expect(banner.textContent).toMatch(/Aroha \(Sick leave · Half day\)/);
  });

  it('the manager sees who is on leave today, without the type (nor asks for it)', async () => {
    asRole('manager');
    render(<TimesheetsTab orchardId="o1" />);
    expect((await screen.findByTestId('ts-on-leave-p1')).textContent).toBe('On leave');
    const banner = screen.getByTestId('ts-on-leave-today');
    expect(banner.textContent).toContain('Aroha (Half day), Rua Hall');
    expect(banner.textContent).not.toMatch(/Sick|Annual/);
    expect(useLeaveOnDay).not.toHaveBeenCalledWith('o1', { withType: true });
  });
});
