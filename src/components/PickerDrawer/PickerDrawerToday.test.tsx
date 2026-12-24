/**
 * PickerDrawerToday — el aviso junto al pago por hora es «necesitó complemento»,
 * no «por debajo del mínimo»: con el complemento, nadie cobra menos.
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@/test-utils';
import PickerDrawerToday from './PickerDrawerToday';

const today = { bins: 20, hoursWorked: 3.37, earned: 130, pieceRateEarnings: 130, holidayPremium: 0, topUp: 0, costPerBin: 6.5, empty: false };
const show = (over = {}) => render(<PickerDrawerToday today={{ ...today, ...over }} picker={undefined} crew={[]} minWage={23.95} pieceRate={6.5} />);

describe('PickerDrawerToday', () => {
    it('paid exactly the minimum is not below it (80.71 / 3.37 h = 23.9496)', () => {
        const { container } = show({ earned: 80.71, pieceRateEarnings: 13, bins: 2, topUp: 67.71 });
        expect(screen.getByText('$23.95/hr')).toBeInTheDocument();
        expect(container.textContent).not.toMatch(/below/i);
        expect(container.querySelector('[class*="red"]')).toBeNull();
    });

    it('who reaches it with buckets alone is in green', () => {
        show();
        expect(screen.getByText('$38.58/hr').className).toContain('emerald');
    });
});
