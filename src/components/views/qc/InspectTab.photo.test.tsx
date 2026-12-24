/** La foto de evidencia que el móvil no puede leer (dañada, HEIC en Chrome) y la de otra persona. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import InspectTab from './InspectTab';
import type { Picker } from '@/types';

const person = (id: string, name: string) =>
    ({ id, name, picker_id: `PK-${id}`, status: 'active', current_row: 1, total_buckets_today: 0, hours: 0, orchard_id: 'o1', role: 'picker', checked_in_today: true }) as unknown as Picker;
const crew = [person('p1', 'Alice'), person('p2', 'Bob')];
const props = (selected: Picker) => ({
    crew, inspections: [], distribution: { A: 0, B: 0, C: 0, reject: 0, total: 0 }, selectedPicker: selected, setSelectedPicker: vi.fn(),
    notes: '', setNotes: vi.fn(), isSubmitting: false, lastGrade: null, onGrade: vi.fn(),
});

/** ¿Puede el navegador leer la foto elegida? */
let readable = false;
class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    width = 10;
    height = 10;
    set src(_: string) { setTimeout(() => (readable ? this.onload?.() : this.onerror?.()), 0); }
}
const choosePhoto = async () => {
    fireEvent.click(screen.getByText('Attach Visual Proof'));
    const input = [...document.body.querySelectorAll<HTMLInputElement>('input[type="file"]')].at(-1)!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'IMG_1.heic', { type: 'image/heic' })] });
    await act(async () => {
        input.dispatchEvent(new Event('change'));
        await new Promise(r => setTimeout(r, 10));
    });
};

describe('InspectTab: the photo', () => {
    beforeEach(() => {
        vi.stubGlobal('Image', FakeImage);
        URL.createObjectURL = vi.fn(() => 'blob:photo');
        URL.revokeObjectURL = vi.fn();
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never);
        vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(new Blob(['x'])));
        vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
    });
    afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

    it('says when it could not be read, until a good one is taken', async () => {
        render(<InspectTab {...props(crew[0])} />);
        readable = false;
        await choosePhoto();
        expect(screen.getByRole('alert')).toHaveTextContent('This photo could not be read');
        readable = true;
        await choosePhoto();
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByAltText('QC inspection photo')).toBeTruthy();
    });

    it('neither the message nor the photo go on to the next person', async () => {
        const { rerender } = render(<InspectTab {...props(crew[0])} />);
        readable = false;
        await choosePhoto();
        rerender(<InspectTab {...props(crew[1])} />);
        expect(screen.queryByRole('alert')).toBeNull();
        readable = true;
        await choosePhoto();
        expect(screen.getByAltText('QC inspection photo')).toBeTruthy();
        rerender(<InspectTab {...props(crew[0])} />);
        expect(screen.queryByAltText('QC inspection photo')).toBeNull();
    });
});
