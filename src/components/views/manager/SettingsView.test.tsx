/**
 * SettingsView — Deep render + interaction tests
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent } from '@/test-utils';
import { useHarvestStore } from '@/stores/useHarvestStore';

const mockHandleChange = vi.fn();
const mockHandleSave = vi.fn();
const { over } = vi.hoisted(() => ({ over: {} as Record<string, unknown> }));
const mockHandleNotifToggle = vi.fn();
const mockHandleNotifType = vi.fn();
const mockHandleSendTest = vi.fn();

vi.mock('@/hooks/useSettings', () => ({
    useSettings: () => ({
        orchard: { id: 'o1', name: 'Green Valley Orchard', total_rows: 42 },
        currentUser: { id: 'u1', name: 'John Manager', role: 'manager' },
        initials: 'JM',
        formData: {
            piece_rate: 6.50,
            min_wage_rate: 23.95,
            min_buckets_per_hour: 4,
            target_tons: 12,
            variety: 'Apple',
        },
        handleChange: mockHandleChange,
        setGeneralRate: vi.fn(),
        // Issue 2: permisos de edición de salario mínimo
        canEditMinWage: false,
        // Issue 3: floor de compliance
        complianceFloor: 4,
        orchardVarieties: 'Apple',
        notifEnabled: true,
        notifRefused: false,
        handleNotifToggle: mockHandleNotifToggle,
        notifTypes: {
            visa_expiry: true,
            qc_reject: false,
            transport: true,
            attendance: false,
        },
        handleNotifType: mockHandleNotifType,
        notifTestSent: false,
        handleSendTest: mockHandleSendTest,
        hasChanges: true,
        isSaving: false,
        saveStatus: null,
        handleSave: mockHandleSave,
        ...over,
    }),
}));

vi.mock('@/i18n', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/i18n')>();
    return {
        ...actual,
        useTranslation: () => ({
            locale: 'en' as const,
            setLocale: vi.fn(),
            localeInfo: actual.SUPPORTED_LOCALES[0],
            t: (key: string, params?: Record<string, string | number>) => actual.translate(key, params, 'en'),
        }),
    };
});

vi.mock('./settings/DailyPieceRatesEditor', () => ({
    // Como el de verdad, guarda estado al abrirse (precio de reserva, historial, variedades)
    DailyPieceRatesEditor: ({ orchardId }: { orchardId?: string }) => {
        const [openedFor] = React.useState(orchardId);
        return <div data-testid="daily-piece-rates-editor" data-opened-for={openedFor}>{orchardId}</div>;
    },
}));

vi.mock('./DayClosureButton', () => ({
    DayClosureButton: () => <button data-testid="day-closure-btn">Close Day</button>,
}));

vi.mock('@/components/ui/PageHeader', () => ({
    default: ({ title, subtitle }: any) => (
        <div data-testid="page-header">
            <h1>{title}</h1>
            <p>{subtitle}</p>
        </div>
    ),
}));

vi.mock('./settings/SettingsFormComponents', () => ({
    SettingsSection: ({ title, children }: any) => (
        <section data-testid={`section-${title}`}>
            <h3>{title}</h3>
            {children}
        </section>
    ),
    FormField: ({ label, value, onChange, type }: any) => (
        <div data-testid={`field-${label}`}>
            <label>{label}</label>
            {type === 'select' ? (
                <select value={value} onChange={(e) => onChange(e.target.value)}>
                    <option>{value}</option>
                </select>
            ) : (
                <input value={value} onChange={(e) => onChange(e.target.value)} />
            )}
        </div>
    ),
    ReadonlyField: ({ label, value }: any) => (
        <div data-testid={`readonly-${label}`}>
            <label>{label}</label>
            <span>{value}</span>
        </div>
    ),
    ToggleRow: ({ label, description, checked, onChange, locked }: any) => (
        <div data-testid={`toggle-${label}`}>
            <span>{label}</span>
            {description && <span>{description}</span>}
            <input type="checkbox" checked={checked} onChange={(e) => !locked && onChange(e.target.checked)} />
        </div>
    ),
}));

// Los sub-componentes inline (LockedField, ComplianceTargetField, OrchardSelector)
// viven en SettingsView.tsx y no se mockean — se renderizan como están.

import SettingsView from './SettingsView';

describe('SettingsView', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders Settings page header', () => {
        render(<SettingsView />);
        expect(screen.getByText('Settings')).toBeTruthy();
    });

    it('el precio por cubeta se edita por día (editor de hoy), no como campo general', () => {
        render(<SettingsView />);
        expect(screen.getByTestId('daily-piece-rates-editor').textContent).toBe('o1');
        expect(screen.queryByTestId('field-Piece Rate (per bucket)')).toBeNull();
    });

    it('si pasan a la persona a otro huerto, el editor de precios empieza de cero (no guarda allí con la lista del anterior)', () => {
        const { rerender } = render(<SettingsView />);
        over.orchard = { id: 'o2', name: 'Other Orchard', total_rows: 10 };
        try {
            rerender(<SettingsView />);
            expect(screen.getByTestId('daily-piece-rates-editor').dataset.openedFor).toBe('o2');
        } finally {
            delete over.orchard;
        }
    });

    it('renders user profile card with initials', () => {
        render(<SettingsView />);
        expect(screen.getByText('JM')).toBeTruthy();
    });

    it('renders user name and role', () => {
        render(<SettingsView />);
        expect(screen.getByText('John Manager')).toBeTruthy();
        expect(screen.getByText(/Manager ·/)).toBeTruthy();
    });

    it('renders orchard name', () => {
        render(<SettingsView />);
        // Orchard name appears in both subtitle and profile card
        expect(screen.getAllByText(/Green Valley Orchard/).length).toBeGreaterThanOrEqual(1);
    });

    it('renders profile stats (Rows, Rate, Target)', () => {
        render(<SettingsView />);
        // Stats cards show: ROWS, RATE, TARGET (all-caps from locale; may appear multiple times on mobile/desktop)
        expect(screen.getAllByText('ROWS').length).toBeGreaterThan(0);
        expect(screen.getAllByText('RATE').length).toBeGreaterThan(0);
        expect(screen.getAllByText('TARGET').length).toBeGreaterThan(0);
    });

    it('renders Harvest Configuration section', () => {
        render(<SettingsView />);
        expect(screen.getByText('Harvest Configuration')).toBeTruthy();
    });

    it('renders Orchard Details section', () => {
        render(<SettingsView />);
        expect(screen.getByText('Orchard Details')).toBeTruthy();
    });

    it('renders Compliance Settings section', () => {
        render(<SettingsView />);
        expect(screen.getByText('Compliance Settings')).toBeTruthy();
    });

    it('renders Notifications section', () => {
        render(<SettingsView />);
        expect(screen.getByText('Notifications')).toBeTruthy();
    });

    it('renders Danger Zone section', () => {
        render(<SettingsView />);
        expect(screen.getByText('Danger Zone')).toBeTruthy();
    });

    it('renders Save Changes button when changes exist', () => {
        render(<SettingsView />);
        expect(screen.getByText('Save Changes')).toBeTruthy();
    });

    it('calls handleSave when Save button clicked', () => {
        render(<SettingsView />);
        fireEvent.click(screen.getByText('Save Changes'));
        expect(mockHandleSave).toHaveBeenCalled();
    });

    it('renders DayClosureButton in Danger Zone', () => {
        render(<SettingsView />);
        expect(screen.getByTestId('day-closure-btn')).toBeTruthy();
    });

    // Decía «Finalize payroll…»: cerrar el día no cierra la nómina
    it('renders Day Closure description', () => {
        render(<SettingsView />);
        expect(screen.getByText('Day Closure')).toBeTruthy();
        expect(screen.getByText('Close the harvest day and lock its records. Payroll is closed separately, by week.')).toBeInTheDocument();
    });

    it('no dead controls (B5): no Reset Today\'s Data, no compliance switches, no orchard selector', () => {
        render(<SettingsView />);
        expect(screen.queryByText('Reset')).toBeNull();
        expect(screen.queryByText('NZ Employment Standards')).toBeNull();
        expect(screen.queryByLabelText('Select orchard')).toBeNull();
        expect(screen.queryByRole('combobox', { name: /orchard/i })).toBeNull();
        // El registro de auditoría sigue a la vista como «siempre activo»
        expect(screen.getByText('Audit Trail Logging')).toBeTruthy();
    });

    it('says what is logged (the tables with an audit trigger), not «all actions»', () => {
        render(<SettingsView />);
        expect(screen.queryByText(/All actions/)).toBeNull();
        expect(screen.getByText('Changes to people, attendance, prices, settings and day closures are logged')).toBeTruthy();
    });

    it('settings that could not be read say so', () => {
        act(() => useHarvestStore.setState({ dataStatus: 'failed' }));
        render(<SettingsView />);
        expect(screen.getByRole('alert')).toHaveTextContent('Could not be read');
        act(() => useHarvestStore.setState({ dataStatus: 'ok' }));
    });

    it('settings never read: no default price, wage or target as if they were the orchard ones', () => {
        over.settingsNeverRead = true;
        render(<SettingsView />);
        expect(screen.queryByText('$6.5')).toBeNull();
        expect(screen.queryByText('12t')).toBeNull();
        expect(screen.queryByText(/23\.95/)).toBeNull();
        expect(screen.queryByTestId('section-Harvest Configuration')).toBeNull();
        delete over.settingsNeverRead;
    });

    it('renders language selector', () => {
        render(<SettingsView />);
        expect(screen.getByText('English')).toBeTruthy();
        expect(screen.getByText('Español')).toBeTruthy();
        expect(screen.getByText('Français')).toBeTruthy();
        // Idiomas retirados (2026-10-21)
        for (const removed of ['Te Reo Māori', 'Gagana Samoa', 'हिन्दी', 'Lea Faka-Tonga', 'Filipino']) {
            expect(screen.queryByText(removed)).toBeNull();
        }
    });

    it('renders footer with version info', () => {
        render(<SettingsView />);
        expect(screen.getByText(/HarvestPro NZ/)).toBeTruthy();
        expect(screen.getByText(/v9.9.0/)).toBeTruthy();
    });

    it('renders Send Test Notification button when notifs enabled', () => {
        render(<SettingsView />);
        expect(screen.getByText('Send Test Notification')).toBeTruthy();
    });

    it('calls handleSendTest on test notification button click', () => {
        render(<SettingsView />);
        fireEvent.click(screen.getByText('Send Test Notification'));
        expect(mockHandleSendTest).toHaveBeenCalled();
    });

    // ── Issue 2: Minimum Wage permission gating ──────────────────
    it('shows locked minimum wage field for manager role (canEditMinWage=false)', () => {
        render(<SettingsView />);
        // LockedField muestra un candado y el valor como display-only
        expect(screen.getByText('Minimum Wage (per hour)')).toBeTruthy();
        expect(screen.getByText(/\$23\.95 NZD/)).toBeTruthy();
        // Sólo-lectura: no debe haber input editable para ese campo
        expect(screen.queryByTestId('field-Minimum Wage (per hour)')).toBeNull();
        // Decía «solo RRHH puede cambiarlo», y RRHH no tiene esta pantalla. Se lee sin ratón (era un title)
        expect(screen.getByText(/A higher rate goes in each person’s contract \(HR\)/)).toBeInTheDocument();
    });

    // ── Issue 3: Compliance floor auto-calculation ────────────────
    it('shows compliance formula explanation', () => {
        render(<SettingsView />);
        // ComplianceTargetField muestra la fórmula: "Minimum to meet $X/hr at $Y/bucket = Z b/hr"
        expect(screen.getByText(/Minimum to meet/)).toBeTruthy();
        expect(screen.getByText(/b\/hr/)).toBeTruthy();
    });

    // ── Huerto: solo se enseña (se cambia en la cabecera) ─────────────
    it('renders orchard details section', () => {
        render(<SettingsView />);
        expect(screen.getByText('Orchard Details')).toBeTruthy();
    });

    it('shows orchard name when only one orchard available', () => {
        render(<SettingsView />);
        expect(screen.getByText('Green Valley Orchard')).toBeTruthy();
    });

    // ── Issue 6: Responsive layout ───────────────────────────────
    it('lays the sections out as a masonry (CSS columns), so a short card keeps its own height', () => {
        const { container } = render(<SettingsView />);
        // Antes era un grid: cada fila se estiraba a la tarjeta más alta y
        // «Detalles del huerto» (tres líneas) medía lo que «Cosecha».
        const masonry = container.querySelector('.columns-1');
        expect(masonry).toBeTruthy();
        expect(masonry?.className).toContain('lg:columns-3');
        expect(container.querySelector('.grid.grid-cols-1.md\\:grid-cols-2')).toBeNull();
    });

    it('no shift end time: only the planned start, with the explanation', () => {
        render(<SettingsView />);
        expect(screen.getByLabelText('Shift Start')).toBeTruthy();
        expect(screen.queryByLabelText('Shift End')).toBeNull();
        expect(screen.getByText(/There is no shift end time/)).toBeTruthy();
    });
});
