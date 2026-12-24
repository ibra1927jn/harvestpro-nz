import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ──────────────────────────────────
vi.mock('@/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@/repositories/admin.repository', () => ({
  adminRepository: {
    getAllOrchards: vi.fn(),
    getAllUsers: vi.fn(),
    getOrchardsToday: vi.fn().mockResolvedValue(new Map()),
  },
}));

import { adminService } from '../admin.service';
import { adminRepository } from '@/repositories/admin.repository';

const { mockInvoke } = vi.hoisted(() => ({ mockInvoke: vi.fn() }));
vi.mock('@/repositories/edge-functions.repository', () => ({
  edgeFunctionsRepository: { invoke: mockInvoke },
}));

const mockGetAllOrchards = adminRepository.getAllOrchards as ReturnType<typeof vi.fn>;
const mockGetAllUsers = adminRepository.getAllUsers as ReturnType<typeof vi.fn>;

describe('adminService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInvoke.mockReset();
  });

  // ═══════════════════════════════════════
  // getAllOrchards (read-only, stays client-side)
  // ═══════════════════════════════════════

  it('getAllOrchards returns enriched orchards on success', async () => {
    const dbRows = [
      {
        id: 'o1',
        name: 'Alpha Orchard',
        total_rows: 50,
        checked_in_today: null,
        buckets_today: null,
      },
      {
        id: 'o2',
        name: 'Beta Orchard',
        total_rows: 0,
        checked_in_today: null,
        buckets_today: null,
      },
    ];
    mockGetAllOrchards.mockResolvedValue(dbRows);

    const result = await adminService.getAllOrchards();

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('o1');
  });

  // Antes []: la pantalla decía «no hay huertos» cuando no se podían leer
  it('getAllOrchards passes the error on', async () => {
    mockGetAllOrchards.mockRejectedValue(new Error('DB error'));
    await expect(adminService.getAllOrchards()).rejects.toThrow('DB error');
  });

  // ═══════════════════════════════════════
  // getAllUsers (read-only)
  // ═══════════════════════════════════════

  it('getAllUsers returns users without filters', async () => {
    const users = [
      {
        id: 'u1',
        email: 'a@b.com',
        full_name: 'Alice',
        role: 'picker',
        is_active: true,
        orchard_id: 'o1',
        created_at: '2026-01-01',
      },
    ];
    mockGetAllUsers.mockResolvedValue(users);

    const result = await adminService.getAllUsers();
    expect(result).toEqual(users);
  });

  it('getAllUsers applies role filter', async () => {
    mockGetAllUsers.mockResolvedValue([]);
    await adminService.getAllUsers({ role: 'manager' });
    expect(mockGetAllUsers).toHaveBeenCalledWith({ role: 'manager' });
  });

  it('getAllUsers passes the error on', async () => {
    mockGetAllUsers.mockRejectedValue(new Error('Crash'));
    await expect(adminService.getAllUsers()).rejects.toThrow('Crash');
  });

  // ═══════════════════════════════════════
  // updateUserRole — via Edge Function
  // ═══════════════════════════════════════

  it('updateUserRole returns null once saved', async () => {
    mockInvoke.mockResolvedValue({ data: { success: true }, error: null });

    expect(await adminService.updateUserRole('u1', 'manager')).toBeNull();
    expect(mockInvoke).toHaveBeenCalledWith('manage-admin', {
      action: 'update_role',
      user_id: 'u1',
      new_role: 'manager',
    });
  });

  it('updateUserRole returns the reason on error', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Denied' } });

    expect(await adminService.updateUserRole('u1', 'admin')).toBe('Denied');
  });

  // ═══════════════════════════════════════
  // deactivateUser — via Edge Function
  // ═══════════════════════════════════════

  it('deactivateUser returns null once saved', async () => {
    mockInvoke.mockResolvedValue({ data: { success: true }, error: null });

    const result = await adminService.deactivateUser('u1');

    expect(result).toBeNull();
    expect(mockInvoke).toHaveBeenCalledWith('manage-admin', {
      action: 'deactivate',
      user_id: 'u1',
    });
  });

  it('deactivateUser returns the reason on error', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Error' } });

    expect(await adminService.deactivateUser('u1')).toBe('Error');
  });

  // ═══════════════════════════════════════
  // reactivateUser — via Edge Function
  // ═══════════════════════════════════════

  it('reactivateUser returns null once saved', async () => {
    mockInvoke.mockResolvedValue({ data: { success: true }, error: null });

    const result = await adminService.reactivateUser('u1');

    expect(result).toBeNull();
    expect(mockInvoke).toHaveBeenCalledWith('manage-admin', {
      action: 'reactivate',
      user_id: 'u1',
    });
  });

  it('reactivateUser returns the reason on error', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Error' } });

    expect(await adminService.reactivateUser('u1')).toBe('Error');
  });
});
