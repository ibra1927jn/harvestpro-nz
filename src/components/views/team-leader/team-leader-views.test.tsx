/**
 * Tests for team-leader views: HomeView
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const { mockOpenPickerProfile } = vi.hoisted(() => ({ mockOpenPickerProfile: vi.fn() }));

// Mock the store — with and without a selector
vi.mock('@/stores/useHarvestStore', () => {
    const state = {
        openPickerProfile: mockOpenPickerProfile,
        currentUser: { id: 'tl1', name: 'Maria Garcia', role: 'team_leader' },
        stats: { totalBuckets: 35, payEstimate: 105, tons: 2.8 },
        crew: [
            // Equipo de tl1, fichados hoy
            { id: 'p1', name: 'Picker A', total_buckets_today: 15, status: 'active', role: 'picker', orchard_id: 'o1', current_row: 2, qcStatus: [1, 1, 1], team_leader_id: 'tl1', check_in: '2026-10-12T07:00:00+13:00' },
            { id: 'p2', name: 'Picker B', total_buckets_today: 20, status: 'active', role: 'picker', orchard_id: 'o1', current_row: 5, qcStatus: [1, 0, 1], team_leader_id: 'tl1', check_in: '2026-10-12T07:00:00+13:00' },
            // De otro team leader: no sale en "mi equipo"
            { id: 'p9', name: 'Other Team', total_buckets_today: 40, status: 'active', role: 'picker', orchard_id: 'o1', current_row: 7, qcStatus: [], team_leader_id: 'tl2', check_in: '2026-10-12T07:00:00+13:00' },
        ],
        settings: { min_buckets_per_hour: 3.6, piece_rate: 6.5, piece_rates: [] },
        bins: [],
        runners: [],
        orchardId: 'orchard1',
        daySettings: { piece_rate_per_bucket: 3.0 },
        loadState: { team: 'ok' },
    };
    return { useHarvestStore: (select?: (s: unknown) => unknown) => (select ? select(state) : state) };
});

vi.mock('@/hooks/useHarvestMetrics', () => ({
    useHarvestMetrics: () => ({ perPicker: [
        { pickerId: 'p1', earned: 100 }, { pickerId: 'p2', earned: 50 }, { pickerId: 'p9', earned: 999 },
    ] }),
}));

vi.mock('@/context/AuthContext', () => ({
    useAuth: () => ({ appUser: { id: 'tl1', full_name: 'Maria Garcia', role: 'team_leader' } }),
}));

import HomeView from './HomeView';

describe('HomeView (TeamLeader)', () => {
    beforeEach(() => mockOpenPickerProfile.mockClear());

    it('renders greeting with user name', () => {
        render(<HomeView />);
        expect(screen.getByText(/Kia Ora, Maria/i)).toBeTruthy();
    });

    it('renders KPI labels', () => {
        render(<HomeView />);
        // 'Buckets' appears multiple times (KPI + crew cards)
        const bucketsElements = screen.getAllByText('Buckets');
        expect(bucketsElements.length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('Pay Est.')).toBeTruthy();
        expect(screen.getByText('Tons')).toBeTruthy();
    });

    it('renders the team buckets (only my team: 15 + 20)', () => {
        render(<HomeView />);
        expect(screen.getAllByText('35').length).toBeGreaterThanOrEqual(1);
        expect(screen.queryByText('Other Team')).toBeNull();
    });

    it('pay estimate is my team only (100 + 50)', () => {
        render(<HomeView />);
        expect(screen.getByText('$150')).toBeTruthy();
    });

    it('renders Morning Huddle when all safe', () => {
        render(<HomeView />);
        expect(screen.getByText('Morning Huddle')).toBeTruthy();
    });

    // Decía «All crew active & verified» siempre, también con gente sin fichar o pendiente de alta
    it('does not claim that everybody is verified: it says what to check', () => {
        render(<HomeView />);
        expect(screen.queryByText(/verified/i)).toBeNull();
        expect(screen.getByText('Check IDs, harness numbers and who is still pending.')).toBeTruthy();
    });

    it('renders Crew Performance section', () => {
        render(<HomeView />);
        expect(screen.getByText('Crew Performance')).toBeTruthy();
    });

    it('renders Active Crew count', () => {
        render(<HomeView />);
        expect(screen.getByText(/Active Crew \(2\)/)).toBeTruthy();
    });

    it('renders picker names in crew list', () => {
        render(<HomeView />);
        expect(screen.getByText('Picker A')).toBeTruthy();
        expect(screen.getByText('Picker B')).toBeTruthy();
    });

    // #7: tocar a un picker del ranking abre su cajón de perfil (el mismo que el manager)
    it('tapping a ranking card opens that picker\'s profile drawer', () => {
        render(<HomeView />);
        const card = screen.getByRole('button', { name: "Open Picker A's profile" });
        fireEvent.click(card);
        expect(mockOpenPickerProfile).toHaveBeenCalledWith('p1');
    });

    it('ranking cards are reachable by keyboard (real buttons)', () => {
        render(<HomeView />);
        const card = screen.getByRole('button', { name: "Open Picker B's profile" });
        expect(card.tagName).toBe('BUTTON');
    });
});
