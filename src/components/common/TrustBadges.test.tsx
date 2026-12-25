/**
 * TrustBadges — solo dice lo que la app ha comprobado
 */
import React from 'react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen } from '@/test-utils';

const mocks = vi.hoisted(() => ({
    crew: [] as unknown[],
    bucketRecords: [] as unknown[],
    dataStatus: 'ok' as string,
}));

vi.mock('../../stores/useHarvestStore', () => ({
    useHarvestStore: (selector: (s: typeof mocks) => unknown) => selector(mocks),
}));

import TrustBadges from './TrustBadges';

const records = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i) }));

describe('TrustBadges', () => {
    beforeEach(() => Object.assign(mocks, { crew: [], bucketRecords: [], dataStatus: 'ok' }));

    it('claims nothing it has not checked: no security, compliance or live badge', () => {
        mocks.bucketRecords = records(3);
        render(<TrustBadges />);
        expect(screen.queryByText(/RLS|Security|Compliant|^Live$|alerts/i)).toBeNull();
    });

    it('shows the buckets read today', () => {
        mocks.bucketRecords = records(3);
        render(<TrustBadges />);
        expect(screen.getByText('Records synced: 3')).toBeTruthy();
    });

    it('with no buckets says 0, not the number of people', () => {
        mocks.crew = records(2);
        render(<TrustBadges />);
        expect(screen.getByText('Records synced: 0')).toBeTruthy();
    });

    it.each(['loading', 'failed'])('says no figure while the buckets are not read (%s)', status => {
        mocks.dataStatus = status;
        mocks.crew = records(2);
        const { container } = render(<TrustBadges />);
        expect(container.textContent).toBe('');
    });
});
