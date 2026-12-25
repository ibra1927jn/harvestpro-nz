/**
 * SettingsFormComponents — SettingsSection, FormField, ReadonlyField, ToggleRow tests
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SettingsSection, FormField, ReadonlyField, ToggleRow } from './SettingsFormComponents';
import { ComplianceTargetField } from './SettingsFields';

describe('SettingsSection', () => {
    it('renders title', () => {
        render(
            <SettingsSection icon="settings" iconBg="bg-indigo-100" iconColor="text-indigo-600" title="Wage Settings" accentColor="border-indigo-500" stagger={1}>
                <div>Content</div>
            </SettingsSection>
        );
        expect(screen.getByText('Wage Settings')).toBeTruthy();
    });

    it('renders subtitle', () => {
        render(
            <SettingsSection icon="settings" iconBg="bg-indigo-100" iconColor="text-indigo-600" title="Rates" subtitle="NZ Minimum Wage" accentColor="border-indigo-500" stagger={1}>
                <div>Content</div>
            </SettingsSection>
        );
        expect(screen.getByText('NZ Minimum Wage')).toBeTruthy();
    });

    it('renders children', () => {
        render(
            <SettingsSection icon="settings" iconBg="bg-indigo-100" iconColor="text-indigo-600" title="Test" accentColor="border-indigo-500" stagger={1}>
                <div data-testid="child">Child Content</div>
            </SettingsSection>
        );
        expect(screen.getByTestId('child')).toBeTruthy();
    });
});

describe('FormField', () => {
    it('shows the number that is saved: a target of 12.5 t is not 13', () => {
        const Field = () => {
            const [tons, setTons] = React.useState<string | number>(10);
            return <><FormField label="Target" value={tons} onChange={setTons} type="number" step="1" /><output>{tons}</output></>;
        };
        render(<Field />);
        const input = screen.getByLabelText('Target');
        expect(input).toHaveValue('10');
        fireEvent.change(input, { target: { value: '12,5' } });
        fireEvent.blur(input);
        expect(screen.getByRole('status')).toHaveTextContent('12.5');
        expect(input).toHaveValue('12.5');
    });

    it('typed key by key, a text that ends up ambiguous goes back to the value there was, not to half of it', () => {
        const Field = () => {
            const [wage, setWage] = React.useState<string | number>(40);
            return <><FormField label="Rate" value={wage} onChange={setWage} type="number" step="1" /><output>{wage}</output></>;
        };
        render(<Field />);
        const input = screen.getByLabelText('Rate');
        for (const typed of ['1,500', '23.955']) {
            fireEvent.focus(input);
            for (let n = 1; n <= typed.length; n++) fireEvent.change(input, { target: { value: typed.slice(0, n) } });
            expect(input).toHaveValue(typed);
            fireEvent.blur(input);
            expect(screen.getByRole('status')).toHaveTextContent(/^40$/);
            expect(input).toHaveValue('40');
            // Volvía el de antes sin decir nada: parecía que se había guardado lo escrito
            expect(screen.getByRole('alert')).toHaveTextContent(`“${typed}” was not understood`);
        }
        fireEvent.change(input, { target: { value: '15' } });
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('an emptied field goes back to its value without an error', () => {
        render(<FormField label="Rate" value={40} onChange={vi.fn()} type="number" step="1" />);
        const input = screen.getByLabelText('Rate');
        fireEvent.change(input, { target: { value: ' ' } });
        fireEvent.blur(input);
        expect(input).toHaveValue('40');
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('renders label', () => {
        render(<FormField label="Minimum Wage" value={23.5} onChange={vi.fn()} type="number" />);
        expect(screen.getByText('Minimum Wage')).toBeTruthy();
    });

    it('renders prefix', () => {
        render(<FormField label="Rate" value={23.5} onChange={vi.fn()} prefix="$" type="number" />);
        expect(screen.getByText('$')).toBeTruthy();
    });

    it('renders suffix', () => {
        render(<FormField label="Rate" value={23.5} onChange={vi.fn()} suffix="/hr" type="number" />);
        expect(screen.getByText('/hr')).toBeTruthy();
    });

    it('calls onChange for number input', () => {
        const onChange = vi.fn();
        render(<FormField label="Rate" value={23.5} onChange={onChange} type="number" />);
        // type="number" inputs render as type="text" with inputMode="decimal" to force '.' decimal separator
        const input = screen.getByRole('textbox', { name: 'Rate' });
        fireEvent.change(input, { target: { value: '25' } });
        expect(onChange).toHaveBeenCalledWith(25);
    });

    it('text that is not a number changes nothing and goes back to the last value on leaving', () => {
        const onChange = vi.fn();
        render(<FormField label="Rate" value={23.95} onChange={onChange} type="number" step="0.05" />);
        const input = screen.getByRole('textbox', { name: 'Rate' }) as HTMLInputElement;
        for (const typed of ['', 'abc', '2.395.0']) {
            fireEvent.change(input, { target: { value: typed } });
            fireEvent.blur(input);
            expect(input.value).toBe('23.95');
        }
        expect(onChange).not.toHaveBeenCalled();
        fireEvent.change(input, { target: { value: '24,50' } });
        expect(onChange).toHaveBeenLastCalledWith(24.5);
    });

    it('renders select with options', () => {
        render(<FormField label="Variety" value="Gala" onChange={vi.fn()} type="select" options={['Gala', 'Fuji', 'Jazz']} />);
        expect(screen.getByText('Gala')).toBeTruthy();
        expect(screen.getByText('Fuji')).toBeTruthy();
        expect(screen.getByText('Jazz')).toBeTruthy();
    });
});

describe('ComplianceTargetField', () => {
    const setup = () => {
        const Field = () => {
            const [target, setTarget] = React.useState(8);
            return <><ComplianceTargetField value={target} floor={4} minWage={23.95} pieceRate={6.5} onChange={setTarget} /><output>{target}</output></>;
        };
        render(<Field />);
        const input = screen.getByLabelText('Target Buckets / Hour');
        const type = (value: string) => fireEvent.change(input, { target: { value } });
        return { input, type, target: () => screen.getByRole('status').textContent };
    };

    // El 1 se volvía 4 (el mínimo) y al escribir el 2 quedaba 42
    it('writes 12 key by key without the minimum getting in between', () => {
        const { input, type, target } = setup();
        type('1');
        expect(input).toHaveValue(1);
        type('12');
        expect([(input as HTMLInputElement).value, target()]).toEqual(['12', '12']);
        fireEvent.blur(input);
        expect(target()).toBe('12');
    });

    it('below the minimum goes up to it on leaving; emptied, back to what it was', () => {
        const { input, type, target } = setup();
        type('5');
        type('');
        expect(input).toHaveValue(null);
        fireEvent.blur(input);
        expect([(input as HTMLInputElement).value, target()]).toEqual(['8', '8']);
        type('2');
        fireEvent.blur(input);
        expect([(input as HTMLInputElement).value, target()]).toEqual(['4', '4']);
    });
});

describe('ReadonlyField', () => {
    it('renders label and value', () => {
        render(<ReadonlyField label="Orchard" value="Hawke's Bay" />);
        expect(screen.getByText('Orchard')).toBeTruthy();
        expect(screen.getByText("Hawke's Bay")).toBeTruthy();
    });

    it('renders icon', () => {
        render(<ReadonlyField label="Location" value="NZ" icon="location_on" />);
        expect(screen.getByText('location_on')).toBeTruthy();
    });
});

describe('ToggleRow', () => {
    it('renders label', () => {
        render(<ToggleRow label="Auto-sync" checked={true} onChange={vi.fn()} />);
        expect(screen.getByText('Auto-sync')).toBeTruthy();
    });

    it('renders description', () => {
        render(<ToggleRow label="Auto-sync" description="Sync every 30s" checked={true} onChange={vi.fn()} />);
        expect(screen.getByText('Sync every 30s')).toBeTruthy();
    });

    it('calls onChange when toggled', () => {
        const onChange = vi.fn();
        render(<ToggleRow label="Auto-sync" checked={false} onChange={onChange} />);
        fireEvent.click(screen.getByRole('switch'));
        expect(onChange).toHaveBeenCalledWith(true);
    });

    it('does not call onChange when locked', () => {
        const onChange = vi.fn();
        render(<ToggleRow label="Premium Feature" checked={false} onChange={onChange} locked={true} />);
        fireEvent.click(screen.getByRole('switch'));
        expect(onChange).not.toHaveBeenCalled();
    });

    it('shows lock icon when locked', () => {
        render(<ToggleRow label="Premium" checked={false} onChange={vi.fn()} locked={true} />);
        expect(screen.getByText('lock')).toBeTruthy();
    });
});
