/**
 * OrchardMapView: la cabecera del mapa no dice «0 cubetas, 0 filas» de lo que no se ha leído
 */
import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@/test-utils';
import { useHarvestStore } from '@/stores/useHarvestStore';
import OrchardMapView from './OrchardMapView';

const state = (dataStatus: 'ok' | 'failed', blocksStatus: 'ok' | 'failed') => act(() => useHarvestStore.setState({
    orchard: { id: 'o1', name: 'Sunrise' }, crew: [], bucketRecords: [], orchardBlocks: [], rowTargets: {}, dataStatus, blocksStatus,
}));
const counts = () => screen.getByTestId('map-counts').textContent;

describe('OrchardMapView header', () => {
    beforeEach(() => state('ok', 'ok'));

    it('read and empty: zeros are true', () => {
        render(<OrchardMapView crew={[]} bucketRecords={[]} />);
        expect(counts()).toMatch(/0 active.*0 buckets.*0 blocks.*0 rows/);
    });

    it('not read: a dash, never a zero', () => {
        state('failed', 'failed');
        render(<OrchardMapView crew={[]} bucketRecords={[]} />);
        expect(counts()).toMatch(/— active.*— buckets.*— blocks.*— rows/);
        expect(counts()).not.toMatch(/0/);
    });

    it('only the blocks failed: people and buckets keep their figure', () => {
        state('ok', 'failed');
        render(<OrchardMapView crew={[]} bucketRecords={[]} />);
        expect(counts()).toMatch(/0 active.*0 buckets.*— blocks.*— rows/);
    });
});
