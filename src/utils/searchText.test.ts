import { describe, it, expect } from 'vitest';
import { matchesSearch, searchWords } from './searchText';

describe('matchesSearch', () => {
    it('finds a person whatever the spaces, accents, capitals or order', () => {
        expect(matchesSearch('José ', 'Jose Ngata')).toBe(true);
        expect(matchesSearch('jose', 'José Ngāta')).toBe(true);
        expect(matchesSearch('  ngata   jose', 'José Ngāta')).toBe(true);
        expect(matchesSearch('Ngata, José', 'José Ngāta')).toBe(true);
        expect(matchesSearch('p101', 'Losa Te Rangi', 'P101001')).toBe(true);
    });

    it('every word has to be there', () => {
        expect(matchesSearch('jose smith', 'José Ngāta')).toBe(false);
        expect(matchesSearch('x', null, undefined)).toBe(false);
    });

    it('an empty search or only spaces finds everyone', () => {
        expect(matchesSearch('', 'Ana')).toBe(true);
        expect(matchesSearch(' , ', 'Ana')).toBe(true);
        expect(searchWords(' , ')).toEqual([]);
    });
});
