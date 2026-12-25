/**
 * Manager Page Tests
 *
 * Verifies: renders page shell with header, navigation, and default dashboard view
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// ── Mocks ────────────────────────────────────────────
const { blocks } = vi.hoisted(() => ({ blocks: { blocksStatus: 'ok' } }));
vi.mock('@/stores/useHarvestStore', () => {
  const state = {
    get blocksStatus() { return blocks.blocksStatus; },
    fetchGlobalData: vi.fn(),
    orchard: {
      id: 'orch-1',
      name: 'Sunrise Orchard',
      bucket_rate: 3.5,
      daily_target_tons: 10,
      total_rows: 20,
    },
    crew: [],
    todayBuckets: [],
    collections: [],
    inventory: [],
    stats: { totalBuckets: 0, totalWeight: 0 },
    settings: { piece_rate: 3.5, target_tons: 10 },
    updateSettings: vi.fn(),
    addPicker: vi.fn(),
    removePicker: vi.fn(),
    presentCount: 0,
    bucketRecords: [],
    updatePicker: vi.fn(),
    assignRow: vi.fn(),
    fetchTodayBuckets: vi.fn(),
    fetchCollections: vi.fn(),
    addBucket: vi.fn(),
  };
  const useHarvestStore = vi.fn((selector?: (s: typeof state) => unknown) => {
    if (typeof selector === 'function') return selector(state);
    return state;
  }) as ReturnType<typeof vi.fn> & { setState: ReturnType<typeof vi.fn> };
  useHarvestStore.setState = vi.fn();
  return { useHarvestStore };
});

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    appUser: { id: 'u1', full_name: 'Test Manager', role: 'manager' },
    signOut: vi.fn(),
    isAuthenticated: true,
    availableOrchards: [],
    orchardId: 'test-orchard',
    switchOrchard: vi.fn(),
  }),
}));

vi.mock('@/context/MessagingContext', () => ({
  useMessaging: () => ({
    unreadCount: 0,
    sendMessage: vi.fn(),
    sendBroadcast: vi.fn(),
    getOrCreateConversation: vi.fn(),
  }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => false, // render mobile layout
}));

vi.mock('@/stores/contractRates', () => ({ useContractRates: vi.fn(), loadContractRates: vi.fn() }));
vi.mock('@/hooks/useOfflineQueue', () => ({
  useOfflineQueue: vi.fn(),
}));

vi.mock('@/services/offline.service', () => ({
  offlineService: { getPendingCount: vi.fn().mockResolvedValue(0) },
}));

vi.mock('@/services/notification.service', () => ({
  notificationService: {
    getPrefs: () => ({ enabled: false }),
    startChecking: vi.fn(),
    stopChecking: vi.fn(),
  },
}));

vi.mock('@/services/user.service', () => ({
  userService: { unassignUserFromOrchard: vi.fn() },
}));

vi.mock('@/services/db', () => ({
  db: { sync_queue: { put: vi.fn() } },
}));

vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

// Mock all views
vi.mock('@/components/views/manager/DashboardView', () => ({
  default: (p: { onOpenTimesheets: (day: string) => void }) => (
    <div data-testid="dashboard-view">Dashboard View<button onClick={() => p.onOpenTimesheets('2026-12-01')}>Fix that day</button></div>
  ),
}));
vi.mock('@/components/views/manager/TeamsView', () => ({
  default: () => <div>Teams</div>,
}));
vi.mock('@/components/views/manager/MoreMenuView', () => ({
  default: (p: { onNavigate: (tab: string) => void }) => <div>More Menu<button onClick={() => p.onNavigate('timesheets')}>Hours</button></div>,
}));
vi.mock('@/components/views/manager/LogisticsView', () => ({
  default: () => <div>Logistics</div>,
}));
vi.mock('@/components/views/manager/MessagingView', () => ({
  default: () => <div>Messaging</div>,
}));
vi.mock('@/components/views/manager/MapToggleView', () => ({
  default: () => <div>Map</div>,
}));
vi.mock('@/components/views/manager/InsightsView', () => ({
  default: () => <div>Insights</div>,
}));
vi.mock('@/components/views/manager/SettingsView', () => ({
  default: () => <div>Settings</div>,
}));
vi.mock('@/components/views/manager/PeopleHoursView', () => ({
  default: (p: { orchardId: string; initialDate?: string }) => <div data-testid="people-hours">{JSON.stringify(p)}</div>,
}));

// Mock all modals
vi.mock('@/components/modals/DaySettingsModal', () => ({
  default: () => <div>Day Settings</div>,
}));
vi.mock('@/components/modals/AddPickerModal', () => ({
  default: () => <div>Add Picker</div>,
}));
vi.mock('@/components/views/manager/BroadcastModal', () => ({
  default: () => <div>Broadcast</div>,
}));
vi.mock('@/components/views/manager/RowAssignmentModal', () => ({
  default: () => <div>Row Assignment</div>,
}));
vi.mock('@/components/modals/PickerDetailsModal', () => ({
  default: () => <div>Picker Details</div>,
}));
vi.mock('@/components/ui/ComponentErrorBoundary', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/common/NotificationPanel', () => ({
  default: () => <div>Notifications</div>,
}));
vi.mock('@/components/ui/ThemeToggle', () => ({
  default: () => <div>Theme</div>,
}));
// «Mi cuenta» (revisión 2026-10-21, #10): el avatar la abre; antes abría Ajustes del día
vi.mock('@/hooks/useAvatarUrl', () => ({ useAvatarSignedUrl: () => null, useUserAvatarUrl: () => null }));
vi.mock('@/components/common/account/AccountSheet', () => ({
  default: () => <div role="dialog" aria-label="My account">Account</div>,
}));

import Manager from './Manager';
import { fireEvent } from '@testing-library/react';

describe('Manager Page', () => {
  it('renders without crashing', () => {
    const { container } = render(<Manager />);
    expect(container).toBeTruthy();
  });

  it('renders the Harvest Manager title', () => {
    render(<Manager />);
    expect(screen.getAllByText('Harvest Manager').length).toBeGreaterThan(0);
  });

  it('the header names the orchard, without saying «Live» (it said so with no signal too)', () => {
    render(<Manager />);
    expect(screen.queryByText(/\bLive\b/)).toBeNull();
  });

  it('renders the dashboard view by default', () => {
    render(<Manager />);
    expect(screen.getByTestId('dashboard-view')).toBeTruthy();
  });

  it.each([['ok', 1], ['loading', 0], ['failed', 0]])('"no blocks or rows" banner only when they were read (%s)', (blocksStatus, banners) => {
    blocks.blocksStatus = blocksStatus;
    render(<Manager />);
    expect(screen.queryAllByTestId('no-rows-banner')).toHaveLength(banners);
  });

  it('opens My account from the header avatar (not the day settings modal)', async () => {
    render(<Manager />);
    fireEvent.click(screen.getByRole('button', { name: 'Open my account' }));
    expect(await screen.findByRole('dialog', { name: 'My account' })).toBeTruthy();
    expect(screen.queryByText('Day Settings')).toBeNull();
  });

  // El corredor lee «el manager lo corrige», y el manager no tenía dónde
  it('has the hours of the whole orchard, from More and from the alert about shifts without a check-out', async () => {
    render(<Manager />);
    fireEvent.click(screen.getByRole('button', { name: 'Fix that day' }));
    expect(JSON.parse((await screen.findByTestId('people-hours')).textContent ?? '')).toEqual({ orchardId: 'orch-1', initialDate: '2026-12-01' });
    // El botón flotante taparía los botones de fichar
    expect(screen.queryByText('Broadcast')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /More/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Hours' }));
    expect(JSON.parse((await screen.findByTestId('people-hours')).textContent ?? '')).toEqual({ orchardId: 'orch-1' });
  });
});
