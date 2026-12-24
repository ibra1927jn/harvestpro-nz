/**
 * Tests for HeroPanel
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import HeroPanel from '../auth/login/HeroPanel';

describe('HeroPanel', () => {
    it('renders app title', () => {
        render(<HeroPanel />);
        expect(screen.getByText('HarvestPro')).toBeTruthy();
    });

    it('renders NZ reference', () => {
        render(<HeroPanel />);
        expect(screen.getByText('NZ')).toBeTruthy();
    });
});
