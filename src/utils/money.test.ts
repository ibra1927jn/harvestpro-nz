/**
 * money.test.ts — Tests for money utility functions
 *
 * Verifica que los inputs monetarios siempre usen '.' sin importar el locale.
 */
import { describe, it, expect } from 'vitest';
import { parseMoney, formatMoneyInput } from './money';

describe('parseMoney', () => {
    it('reads a dot or a comma as the decimal separator', () => {
        expect(parseMoney('6.50')).toBe(6.5);
        expect(parseMoney('6,50')).toBe(6.5);
        expect(parseMoney(' 25,5 ')).toBe(25.5);
        expect(parseMoney('23')).toBe(23);
        expect(parseMoney('$23.15')).toBe(23.15);
        expect(parseMoney('.5')).toBe(0.5);
        expect(parseMoney('6.')).toBe(6);
        expect(parseMoney('0')).toBe(0);
    });

    // limits-1: antes 'abc' y '' daban 0 (un precio de $0.00) y '1,234.50' daba 1.234
    it.each(['', '  ', 'abc', '6.5x', '-6.50', '1,234', '1,234.50', '1.234,50', '6.505', '1e9', 'Infinity', '6 50'])(
        'does not guess %j', (raw) => expect(parseMoney(raw)).toBeNull(),
    );
});

describe('formatMoneyInput', () => {
    it('formats to 2 decimals by default', () => {
        expect(formatMoneyInput(6.5)).toBe('6.50');
    });

    it('formats to 0 decimals when specified', () => {
        expect(formatMoneyInput(23, 0)).toBe('23');
    });

    it('always uses dot as decimal separator', () => {
        const result = formatMoneyInput(6.5, 2);
        expect(result).not.toContain(',');
        expect(result).toBe('6.50');
    });

    it('rounds correctly', () => {
        // JS IEEE 754: 6.555 is stored as ~6.5549999..., so toFixed(2) → '6.55'
        expect(formatMoneyInput(6.556, 2)).toBe('6.56');
    });
});
