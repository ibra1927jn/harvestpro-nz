/** Avisos del sistema que lanza la app abierta: los ve cualquiera en la pantalla bloqueada */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { existsSync } from 'node:fs';
import { act, renderHook } from '@testing-library/react';

type Handler = (payload: { new: Record<string, unknown> }) => void;
const handlers: Record<string, Handler> = {};
vi.mock('../services/supabase', () => ({
  supabase: {
    channel: (name: string) => {
      const channel = {
        on: (_event: string, _filter: unknown, handler: Handler) => { handlers[name] = handler; return channel; },
        subscribe: () => channel,
      };
      return channel;
    },
    removeChannel: vi.fn(),
  },
}));
vi.mock('@/services/message-outbox.service', () => ({ messageOutbox: { flush: vi.fn().mockResolvedValue(0) } }));
vi.mock('@/repositories/messaging.repository', () => ({
  messagingRepository: { getUnreadCounts: vi.fn().mockResolvedValue({}) },
}));

import { useMessagingRealtime } from './useMessagingRealtime';
import type { ChatGroup } from './messaging.types';

const showNotification = vi.fn().mockResolvedValue(undefined);
const SECRET = 'TEST Sione is sick, his pay is $612.40';

const start = () => renderHook(() => useMessagingRealtime({
  setState: vi.fn(),
  userIdRef: { current: 'me' },
  orchardIdRef: { current: 'o1' },
  chatGroupsRef: { current: [
    { id: 'c1', name: 'TEST Manager', isGroup: false },
    { id: 'c2', name: 'TEST Muted', isGroup: true, muted: true },
  ] as ChatGroup[] },
  refresh: async () => undefined,
}));
const chat = (conversation_id = 'c1') => act(async () => {
  handlers['my-chat-messages']({ new: { sender_id: 'boss', content: SECRET, conversation_id } });
});
const announcement = () => act(async () => {
  handlers['public:broadcasts']({ new: { id: 'b1', title: 'TEST Rain', content: 'Stop picking' } });
});
const alerts = (enabled: boolean) => localStorage.setItem('harvestpro_notification_prefs', JSON.stringify({ enabled, types: {} }));

describe('system notifications while the app is open', () => {
  beforeEach(() => {
    localStorage.clear();
    showNotification.mockClear();
    vi.stubGlobal('Notification', { permission: 'granted' });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true, value: { getRegistration: async () => ({ showNotification }) },
    });
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('alerts switched off (or never switched on): nothing, neither for messages nor for announcements', async () => {
    start();
    await chat();
    await announcement();
    alerts(false);
    await chat();
    await announcement();
    expect(showNotification).not.toHaveBeenCalled();
  });

  it('alerts on: says who writes, never what', async () => {
    alerts(true);
    start();
    await chat();
    expect(showNotification).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(showNotification.mock.calls)).toContain('TEST Manager');
    expect(JSON.stringify(showNotification.mock.calls)).not.toContain('Sione');
    expect(existsSync(`public${showNotification.mock.calls[0][1].icon}`)).toBe(true);
  });

  it('a muted conversation says nothing', async () => {
    alerts(true);
    start();
    await chat('c2');
    expect(showNotification).not.toHaveBeenCalled();
  });

  it('an announcement is shown once: with push on this phone, only the one of the server', async () => {
    alerts(true);
    start();
    await announcement();
    expect(showNotification).toHaveBeenCalledTimes(1);
    localStorage.setItem('harvestpro_push_endpoint', 'https://push.test/me');
    await announcement();
    await chat();
    expect(showNotification).toHaveBeenCalledTimes(1);
  });
});
