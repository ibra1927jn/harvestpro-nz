/**
 * Smoke tests for runner views — LogisticsView (265L) and WarehouseView (116L)
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { I18nProvider, loadLocale, setCurrentLocale } from '@/i18n';

const retryRefused = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/stores/useHarvestStore', () => ({
  useHarvestStore: (selector: (s: unknown) => unknown) =>
    selector({
      buckets: [
        { orchard_id: 'offline_pending', id: 'b1' },
        { orchard_id: 'o1', id: 'b2' },
      ],
      retryRefused,
      stats: { totalBuckets: 10 },
      orchard: { id: 'o1', name: 'A' },
      orchardBlocks: [],
      loadState: { team: 'ok', bins: 'ok' },
      settings: { piece_rate: 7, piece_rates: [{ orchardId: 'o1', variety: null, effectiveDate: '2000-01-01', pieceRate: 7.4 }] },
    }),
}));

vi.mock('@/hooks/useToast', () => ({
  useToast: () => ({
    toast: null,
    showToast: vi.fn(),
    hideToast: vi.fn(),
  }),
}));

describe('runner LogisticsView', () => {
  let LogisticsView: React.ComponentType<{
    pendingUploads?: number;
    rejectedScans?: { id: string; picker_id: string; timestamp: string; reason: string; scannedBy?: string }[];
    inventory?: { empty_bins?: number; raw?: { status: string }[] };
  }>;

  beforeAll(async () => {
    const mod = await import('./LogisticsView');
    LogisticsView = mod.default;
  });

  it('renders on its own', () => {
    const { container } = render(<LogisticsView />);
    expect(container.firstChild).not.toBeNull();
  });

  // Auditoría 23-10 A4: el runner no enseñaba ningún precio
  it('shows today\'s piece rate of the orchard', () => {
    const { getByTestId } = render(<LogisticsView />);
    expect(getByTestId('runner-price-today').textContent).toContain('$7.40');
  });

  it('renders with inventory data', () => {
    const { container } = render(
      <LogisticsView inventory={{ empty_bins: 5, raw: [{ status: 'full' }] }} />
    );
    expect(container.firstChild).not.toBeNull();
  });

  it('claims nothing that is not measured: no "safe level" and no invented empty buckets', () => {
    const { container } = render(<LogisticsView inventory={{ empty_bins: 200, raw: [{ status: 'full' }] }} />);
    expect(screen.getByText('200')).toBeInTheDocument();
    expect(screen.queryByText('1000')).toBeNull();
    expect(container).not.toHaveTextContent(/Safe Level|Empty Buckets|Stock OK/i);
  });

  it('shows pending uploads badge', () => {
    const { container } = render(<LogisticsView pendingUploads={3} />);
    expect(container.innerHTML).toContain('3');
  });

  it('shows scans the server did not accept, with the code, the time and the reason in words', () => {
    render(
      <LogisticsView
        rejectedScans={[
          { id: 's1', picker_id: 'LOC-018', timestamp: '2026-10-12T10:01:00+13:00', reason: 'PAY_WEEK_CLOSED: the pay week of this bucket is closed.' },
          { id: 's2', picker_id: 'LOC-020', timestamp: '2026-10-12T10:02:00+13:00', reason: 'UNKNOWN_BADGE: "LOC-020"' },
        ]}
      />
    );
    const notice = screen.getByTestId('rejected-scans');
    expect(notice).toHaveTextContent('2 scans not accepted');
    // A la vista sin tocar nada: antes había que abrirlo, y el motivo era el código en inglés
    expect(notice).toHaveTextContent(/LOC-018 · 2026-10-12 10:01 · .*pay week/i);
    expect(notice).toHaveTextContent('LOC-020 · 2026-10-12 10:02 · nobody has this ID');
    expect(notice).not.toHaveTextContent('UNKNOWN_BADGE');
    fireEvent.click(screen.getByRole('button', { name: /2 scans not accepted/ }));
    expect(notice).not.toHaveTextContent('LOC-018');
  });

  it('on a shared phone it says who scanned the ones of another person', () => {
    render(
      <LogisticsView
        rejectedScans={[
          { id: 's1', picker_id: 'LOC-018', timestamp: '2026-10-12T10:01:00+13:00', reason: 'UNKNOWN_BADGE: "LOC-018"', scannedBy: 'TEST Ana' },
          { id: 's2', picker_id: 'LOC-020', timestamp: '2026-10-12T10:02:00+13:00', reason: 'UNKNOWN_BADGE: "LOC-020"' },
        ]}
      />
    );
    const [ofAna, own] = screen.getAllByRole('listitem').map(li => li.textContent);
    expect(ofAna).toMatch(/^LOC-018 · 2026-10-12 10:01 · by TEST Ana · nobody has this ID/);
    expect(own).toMatch(/^LOC-020 · 2026-10-12 10:02 · nobody has this ID/);
  });

  it('they can be sent again (an admin reopened the day), but not those of another orchard', () => {
    const scan = { id: 's1', picker_id: 'LOC-018', timestamp: '2026-10-12T10:01:00+13:00' };
    const { rerender } = render(<LogisticsView rejectedScans={[{ ...scan, reason: 'INSERT_BLOCKED: Day 2026-10-12 is closed' }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(retryRefused).toHaveBeenCalledTimes(1);
    rerender(<LogisticsView rejectedScans={[{ ...scan, reason: 'OTHER_ORCHARD' }]} />);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('says why in the language of the runner, without server codes', async () => {
    await loadLocale('fr');
    setCurrentLocale('fr');
    try {
      render(<I18nProvider><LogisticsView rejectedScans={[
        { id: 's1', picker_id: 'P1', timestamp: '2026-10-12T10:01:00+13:00', reason: 'SCAN_TIME_IN_FUTURE: scanned_at is 90 min ahead of server time (phone clock wrong?)' },
        { id: 's2', picker_id: 'P2', timestamp: '2026-10-12T10:02:00+13:00', reason: 'TOO_MANY_SCANS_SAME_SECOND' },
      ]} /></I18nProvider>);
      const notice = screen.getByTestId('rejected-scans');
      expect(notice).toHaveTextContent(/P1 · .*horloge de ce téléphone.*automatique/);
      expect(notice).not.toHaveTextContent(/[A-Z]{2,}_[A-Z]|server|scanned/);
    } finally {
      setCurrentLocale('en');
    }
  });
});

const warehouseHook = vi.hoisted(() => ({
  zones: [] as unknown[],
  myRequests: [] as unknown[],
  loading: false,
  reload: vi.fn(),
  requestPickup: vi.fn(),
  cancelMine: vi.fn(),
}));
vi.mock('@/hooks/useRunnerWarehouse', () => ({ useRunnerWarehouse: () => warehouseHook }));

describe('WarehouseView', () => {
  let WarehouseView: React.ComponentType<{
    inventory?: { full_bins: number; empty_bins: number; in_progress: number; total: number };
  }>;

  beforeAll(async () => {
    const mod = await import('./WarehouseView');
    WarehouseView = mod.default;
  });

  beforeEach(() => {
    warehouseHook.zones = [];
    warehouseHook.myRequests = [];
    warehouseHook.loading = false;
    warehouseHook.cancelMine.mockClear();
    warehouseHook.requestPickup.mockReset();
    warehouseHook.requestPickup.mockResolvedValue({ id: 'new', bins_count: 10, status: 'pending' });
  });

  it('«Solicitar transporte» crea una solicitud real con los bins llenos del huerto', async () => {
    render(<WarehouseView inventory={{ full_bins: 10, empty_bins: 5, in_progress: 2, total: 17 }} />);
    fireEvent.click(screen.getByText('Request Transport'));
    await waitFor(() => expect(warehouseHook.requestPickup).toHaveBeenCalledWith(10));
  });

  it('renders warehouse inventory header', () => {
    render(<WarehouseView />);
    expect(screen.getByText('Warehouse Inventory')).toBeDefined();
  });

  it('renders bin counts', () => {
    render(
      <WarehouseView inventory={{ full_bins: 10, empty_bins: 5, in_progress: 2, total: 17 }} />
    );
    expect(screen.getByText('10')).toBeDefined();
  });

  it('renders empty state with defaults', () => {
    const { container } = render(<WarehouseView />);
    expect(container.firstChild).not.toBeNull();
    expect(screen.getByText('No Warehouse Inventory')).toBeDefined();
    expect(screen.getByText(/No open requests/)).toBeDefined();
  });

  it('mis solicitudes con estado real; solo las pendientes se pueden cancelar', () => {
    warehouseHook.myRequests = [
      { id: 'q1', requested_by: 'me', requester_name: 'Me', zone: 'Row 4', bins_count: 2, priority: 'normal', status: 'pending', created_at: '2026-10-12T09:00:00+13:00' },
      { id: 'q2', requested_by: 'me', requester_name: 'Me', zone: 'Row 9', bins_count: 1, priority: 'normal', status: 'assigned', assigned_tractor: 't1', created_at: '2026-10-12T08:00:00+13:00' },
    ];
    render(<WarehouseView inventory={{ full_bins: 1, empty_bins: 9, in_progress: 0, total: 10 }} />);
    expect(screen.getAllByTestId('my-request')).toHaveLength(2);
    expect(screen.getByText('Pending')).toBeDefined();
    expect(screen.getByText('Assigned')).toBeDefined();
    expect(screen.getByText(/vehicle assigned/)).toBeDefined();
    const cancelButtons = screen.getAllByLabelText('Cancel request');
    expect(cancelButtons).toHaveLength(1);
    fireEvent.click(cancelButtons[0]);
    expect(warehouseHook.cancelMine).toHaveBeenCalledWith(expect.objectContaining({ id: 'q1' }));
  });

  it('mis solicitudes dicen el sitio en el idioma del runner', async () => {
    const mine = { requested_by: 'me', requester_name: 'Me', bins_count: 2, priority: 'normal', status: 'pending', created_at: '2026-10-12T09:00:00+13:00' };
    warehouseHook.myRequests = [{ ...mine, id: 'q1', zone: 'Row 4' }, { ...mine, id: 'q2', zone: 'Warehouse' }];
    await loadLocale('es');
    setCurrentLocale('es');
    try {
      render(<I18nProvider><WarehouseView /></I18nProvider>);
      expect(screen.getByText('2 bins · Fila 4')).toBeDefined();
      expect(screen.getByText('2 bins · Almacén')).toBeDefined();
    } finally {
      setCurrentLocale('en');
    }
  });

  it('bins agrupados por zona con su estado', () => {
    warehouseHook.zones = [
      { zone: 'B2', full: 2, empty: 1, bins: [
        { id: '1', bin_code: 'B2-01', status: 'full', zone: 'B2', fill_percentage: 100, last_scan: '' },
        { id: '2', bin_code: 'B2-02', status: 'full', zone: 'B2', fill_percentage: 100, last_scan: '' },
        { id: '3', bin_code: 'B2-03', status: 'empty', zone: 'B2', fill_percentage: 0, last_scan: '' },
      ] },
    ];
    render(<WarehouseView inventory={{ full_bins: 2, empty_bins: 1, in_progress: 0, total: 3 }} />);
    expect(screen.getByText('Zone B2')).toBeDefined();
    expect(screen.getByText('Full: 2 · Empty: 1')).toBeDefined();
    expect(screen.getByText('B2-01')).toBeDefined();
    expect(screen.getAllByTestId('zone-card')).toHaveLength(1);
  });

  it('no decorative bell nor fake "dispatch requested" text', () => {
    render(<WarehouseView inventory={{ full_bins: 20, empty_bins: 10, in_progress: 0, total: 30 }} />);
    expect(screen.queryByText(/Dispatch requested/)).toBeNull();
    expect(screen.queryByLabelText('Notifications')).toBeNull();
  });
});
