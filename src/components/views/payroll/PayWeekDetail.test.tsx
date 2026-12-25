import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/repositories/pay-rates.repository', () => ({
    loadOrchardNames: vi.fn().mockResolvedValue({ A: 'Orchard A', B: 'Orchard B' }),
}));

import { PayWeekDetail } from './PayWeekDetail';

describe('PayWeekDetail', () => {
    it('muestra cada tramo con su huerto y el día NZ correcto', async () => {
        render(<PayWeekDetail onClose={() => undefined} picker={{
            picker_id: 'p1', picker_name: 'Ana', buckets: 30, hours_worked: 8.5, piece_rate_earnings: 210,
            hourly_rate: 24.7, minimum_required: 203.58, top_up_required: 0, total_earnings: 210, is_below_minimum: false,
            days: [{
                date: '2026-10-12',
                segments: [
                    { orchardId: 'A', checkIn: '2026-10-11T18:00:00Z', checkOut: '2026-10-11T22:00:00Z', open: false, breakStart: null, grossHours: 4, travelHours: 0.25 },
                    { orchardId: 'B', checkIn: '2026-10-11T22:30:00Z', checkOut: '2026-10-12T03:30:00Z', open: false, breakStart: null, grossHours: 5, travelHours: 0.25 },
                ],
                hours: 9, breakMinutes: 30, travelMinutes: 30, buckets: 30, bucketsByVariety: { 'Royal Gala': 20, Braeburn: 10 },
                pieceEarnings: 210, topUp: 0, total: 210, belowMinimum: false, estimated: false, isPublicHoliday: false,
            }],
        }} />);
        expect(await screen.findByText('Orchard B')).toBeInTheDocument();
        expect(screen.getByText(/Mon, 12 Oct/)).toBeInTheDocument();
        expect(screen.getByText('11:30')).toBeInTheDocument();
        expect(screen.getByText('20 Royal Gala · 10 Braeburn')).toBeInTheDocument();
        expect(screen.getByText(/Travel \(paid/)).toBeInTheDocument();
        expect(screen.getAllByText('0.25')).toHaveLength(2);
    });

    it('the wage of who is paid by the hour is not called a top-up', () => {
        const day = {
            segments: [], hours: 8, breakMinutes: 30, travelMinutes: 0, bucketsByVariety: {}, belowMinimum: true, estimated: false, isPublicHoliday: false,
        };
        const { container } = render(<PayWeekDetail onClose={() => undefined} picker={{
            picker_id: 'tl', picker_name: 'Tama', buckets: 4, hours_worked: 16, piece_rate_earnings: 26, hourly: true,
            hourly_rate: 1.6, minimum_required: 480, top_up_required: 454, total_earnings: 480, is_below_minimum: true,
            days: [
                { ...day, date: '2026-10-12', buckets: 0, pieceEarnings: 0, topUp: 240, total: 240 },
                // Un día en que también recogió: sus cubetas y lo que falta
                { ...day, date: '2026-10-13', buckets: 4, pieceEarnings: 26, topUp: 214, total: 240 },
            ],
        }} />);
        expect(screen.getByTestId('pay-day-2026-10-12')).toHaveTextContent('Paid hourly $240.00');
        expect(screen.getByTestId('pay-day-2026-10-12')).not.toHaveTextContent('Top-up');
        expect(screen.getByTestId('pay-day-2026-10-13')).toHaveTextContent('Top-up: $214.00');
        expect(document.body).toHaveTextContent('$26.00 piece + $240.00 paid hourly + $214.00 top-up');
        expect(container).toBeTruthy();
    });
});
