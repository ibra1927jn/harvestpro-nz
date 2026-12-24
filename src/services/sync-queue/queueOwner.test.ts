/**
 * ¿La base rechazó algo porque a la persona la cambiaron de huerto? De eso depende que
 * el cambio espere con SU huerto o se dé por malo. Ninguno de los 11 fallos plantados
 * aquí (condición, comparación, caché) lo notaba un test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authContextRepository } from '@/repositories/auth-context.repository';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { isHeldForOwner, isMissing2FA, isRefusedForOrchard } from './queueOwner';

const RLS = 'new row violates row-level security policy for table "daily_attendance"';
let userNo = 0;
let userId = '';
let profile: ReturnType<typeof vi.spyOn>;
const signedInAt = (orchard_id: string | null | undefined) =>
  useHarvestStore.setState({ currentUser: { id: userId, name: 'TEST', role: 'runner', ...(orchard_id === undefined ? {} : { orchard_id }) } as never });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  userId = `u${++userNo}`; // la lectura se guarda por persona
  profile = vi.spyOn(authContextRepository, 'readOwnProfile').mockResolvedValue({ orchard_id: 'o1' } as never);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('isRefusedForOrchard', () => {
  it('the phone already knows that the person is in another orchard', async () => {
    signedInAt('o2');
    expect(await isRefusedForOrchard('o1', RLS)).toBe(true);
    expect(profile).not.toHaveBeenCalled();
  });

  it('the phone does not know yet: it asks the server', async () => {
    signedInAt('o1');
    expect(await isRefusedForOrchard('o1', RLS)).toBe(false);
    userId = `u${++userNo}`;
    signedInAt('o1');
    profile.mockResolvedValue({ orchard_id: 'o2' } as never);
    expect(await isRefusedForOrchard('o1', RLS)).toBe(true);
    userId = `u${++userNo}`;
    signedInAt(undefined);
    expect(await isRefusedForOrchard('o1', RLS)).toBe(true);
  });

  it('left without an orchard is also another place; what could not be read is not', async () => {
    signedInAt('o1');
    profile.mockResolvedValue({ orchard_id: null } as never);
    expect(await isRefusedForOrchard('o1', RLS)).toBe(true);
    userId = `u${++userNo}`;
    signedInAt('o1');
    profile.mockRejectedValue(new Error('Failed to fetch'));
    expect(await isRefusedForOrchard('o1', RLS)).toBe(false);
    userId = `u${++userNo}`;
    signedInAt('o1');
    profile.mockResolvedValue(null as never);
    expect(await isRefusedForOrchard('o1', RLS)).toBe(false);
  });

  it('another reason, a change without an orchard or nobody signed in: not that', async () => {
    signedInAt('o2');
    expect(await isRefusedForOrchard('o1', 'DAY_CLOSED: day 2026-02-10 is closed')).toBe(false);
    expect(await isRefusedForOrchard(undefined, RLS)).toBe(false);
    useHarvestStore.setState({ currentUser: null as never });
    expect(await isRefusedForOrchard('o1', RLS)).toBe(false);
    expect(profile).not.toHaveBeenCalled();
  });

  it('one read serves a whole refused batch, for ten seconds and only for that person', async () => {
    signedInAt('o1');
    vi.setSystemTime(1_000_000);
    await isRefusedForOrchard('o1', RLS);
    vi.setSystemTime(1_010_000);
    await isRefusedForOrchard('o1', RLS);
    expect(profile).toHaveBeenCalledTimes(1);
    vi.setSystemTime(1_010_001);
    await isRefusedForOrchard('o1', RLS);
    expect(profile).toHaveBeenCalledTimes(2);
    userId = `u${++userNo}`;
    signedInAt('o1');
    await isRefusedForOrchard('o1', RLS);
    expect(profile).toHaveBeenLastCalledWith(userId);
    expect(profile).toHaveBeenCalledTimes(3);
  });
});

describe('whose change it is', () => {
  it('waits for its person; without an owner, or without knowing who is in, it does not', () => {
    expect(isHeldForOwner({ owner_id: 'a' }, 'b')).toBe(true);
    expect(isHeldForOwner({ owner_id: 'a' }, null)).toBe(true);
    expect(isHeldForOwner({ owner_id: 'a' }, 'a')).toBe(false);
    expect(isHeldForOwner({ owner_id: 'a' }, undefined)).toBe(false);
    expect(isHeldForOwner({}, 'b')).toBe(false);
  });

  it('recognises the server asking for the second factor', () => {
    expect(isMissing2FA(new Error('Two-factor authentication required for this role'))).toBe(true);
    expect(isMissing2FA(new Error('Forbidden'))).toBe(false);
    expect(isMissing2FA(null)).toBe(false);
  });
});
