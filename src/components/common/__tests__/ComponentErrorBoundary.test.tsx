import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import ComponentErrorBoundary from '@/components/ui/ComponentErrorBoundary';
import React from 'react';
import { loadLocale, setCurrentLocale } from '@/i18n';

// Silence console.error during test runs
const originalError = console.error;
beforeAll(() => { console.error = vi.fn(); });
afterAll(() => { console.error = originalError; });

const ThrowingWidget = () => { throw new Error('Widget crash'); };
const WorkingWidget = () => <div>Widget OK</div>;

describe('ComponentErrorBoundary', () => {
    it('renders children when no error', () => {
        render(
            <ComponentErrorBoundary componentName="TestWidget">
                <WorkingWidget />
            </ComponentErrorBoundary>
        );
        expect(screen.getByText('Widget OK')).toBeInTheDocument();
    });

    it('renders inline error card when child throws', () => {
        render(
            <ComponentErrorBoundary componentName="BrokenWidget">
                <ThrowingWidget />
            </ComponentErrorBoundary>
        );

        expect(screen.getByText('This section failed to load')).toBeInTheDocument();
    });

    it('shows retry button in error state', () => {
        render(
            <ComponentErrorBoundary componentName="CrashWidget">
                <ThrowingWidget />
            </ComponentErrorBoundary>
        );

        expect(screen.getByText('Retry')).toBeInTheDocument();
    });

    // Salía «Tactical Map no se pudo cargar»: el nombre interno, en inglés
    it.each([
        ['es', 'Esta sección no se pudo cargar'],
        ['fr', 'Impossible de charger cette section'],
    ] as const)('%s: no English name on screen; the report still says which part broke', async (locale, title) => {
        await loadLocale(locale);
        setCurrentLocale(locale);
        try {
            const { container } = render(<ComponentErrorBoundary componentName="Tactical Map"><ThrowingWidget /></ComponentErrorBoundary>);
            expect(screen.getByRole('heading')).toHaveTextContent(title);
            expect(container).not.toHaveTextContent('Tactical Map');
            expect(screen.getByRole('link').getAttribute('href')).toContain('Tactical%20Map');
        } finally {
            setCurrentLocale('en');
        }
    });

    it('does not crash the entire page — sibling survives', () => {
        render(
            <div>
                <ComponentErrorBoundary componentName="BrokenOne">
                    <ThrowingWidget />
                </ComponentErrorBoundary>
                <div>Still alive</div>
            </div>
        );

        expect(screen.getByText('Still alive')).toBeInTheDocument();
        expect(screen.getByText('This section failed to load')).toBeInTheDocument();
    });
});
