/**
 * Lo de una persona no acaba en la inspección de otra: ni la foto, ni las notas, ni una
 * nota puesta con un segundo toque.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import InspectTab from './InspectTab';
import type { Picker } from '@/types';
import type { InspectionDetails } from '@/services/qc.service';

const person = (id: string, name: string) => ({ id, name, picker_id: `PK-${id}`, role: 'picker', status: 'active', current_row: 1, total_buckets_today: 0, checked_in_today: true }) as unknown as Picker;
const crew = [person('p1', 'Ana Singh'), person('p2', 'Aroha Brown'), person('p3', 'Tama Wright')];

/** Compresión de la foto a medida: loadPhoto() es cuando el móvil acaba de leerla */
let loadPhoto: () => Promise<void>;
class FakeImage {
  onload: () => void = () => undefined;
  width = 10;
  height = 10;
  set src(_url: string) { loadPhoto = async () => { await act(async () => { this.onload(); }); }; }
}

const saved = vi.fn<(...a: [string, string, boolean, string]) => void>();
/** Con red lenta la nota tarda en guardarse: answer() es cuando contesta */
let answer: () => Promise<void> = async () => undefined;
/** Como useQC: guarda la nota de quien está seleccionado y vacía las notas */
const Screen = ({ error = false, slow = false }: { error?: boolean; slow?: boolean }) => {
  const [selected, setSelected] = React.useState<Picker | null>(null);
  const [notes, setNotes] = React.useState('');
  const [last, setLast] = React.useState<{ grade: 'A' | 'B' | 'C' | 'reject'; picker: string } | null>(null);
  return (
    <InspectTab
      crew={crew} inspections={[]} distribution={{ A: 0, B: 0, C: 0, reject: 0, total: 0 }}
      selectedPicker={selected} setSelectedPicker={setSelected} notes={notes} setNotes={setNotes}
      isSubmitting={false} lastGrade={last} gradeError={error ? 'Inspection for Ana Singh was NOT saved. Try again.' : null}
      onGrade={async (grade, photo, _details?: InspectionDetails) => {
        if (error) return false;
        if (slow) await new Promise<void>(r => { answer = () => act(async () => { r(); }); });
        saved(selected!.name, grade, !!photo, notes);
        setNotes(n => (n === notes ? '' : n));
        setLast({ grade, picker: selected!.name });
        return true;
      }}
    />
  );
};

const select = (name: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
const grade = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
const takePhoto = () => {
  fireEvent.click(screen.getByRole('button', { name: /Attach Visual Proof/ }));
  const input = [...document.querySelectorAll<HTMLInputElement>('input[type=file]')].at(-1)!;
  Object.defineProperty(input, 'files', { value: [new File(['x'], 'fruit.jpg', { type: 'image/jpeg' })] });
  fireEvent.change(input);
};
const wait = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); };

beforeEach(() => {
  vi.useFakeTimers();
  saved.mockClear();
  vi.stubGlobal('Image', FakeImage);
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(cb => cb(new Blob(['x'])));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('photo and notes', () => {
  it("are not carried over to another person's inspection", async () => {
    render(<Screen />);
    select('Ana Singh');
    fireEvent.change(screen.getByLabelText(/notes/i, { selector: 'textarea' }), { target: { value: 'note about Ana' } });
    takePhoto();
    await loadPhoto();
    expect(screen.getByRole('img')).toBeInTheDocument();
    select('Aroha Brown');
    expect(screen.queryByRole('img')).toBeNull();
    await grade('Grade Reject (Severe)');
    expect(saved).toHaveBeenCalledWith('Aroha Brown', 'reject', false, '');
  });

  it('a photo still being read when the person changes does not land on the next one', async () => {
    render(<Screen />);
    select('Ana Singh');
    takePhoto();
    select('Aroha Brown');
    await loadPhoto();
    expect(screen.queryByRole('img')).toBeNull();
    await grade('Grade A (Good)');
    expect(saved).toHaveBeenCalledWith('Aroha Brown', 'A', false, '');
  });

  it('stay when the same person is deselected and selected again', async () => {
    render(<Screen />);
    select('Ana Singh');
    fireEvent.change(screen.getByLabelText(/notes/i, { selector: 'textarea' }), { target: { value: 'note about Ana' } });
    takePhoto();
    await loadPhoto();
    fireEvent.click(screen.getByRole('button', { name: 'Deselect picker' }));
    select('Ana Singh');
    await grade('Grade B (Acceptable)');
    expect(saved).toHaveBeenCalledWith('Ana Singh', 'B', true, 'note about Ana');
  });

  it('a grade waits for the photo that is being read, so it is not saved without it', async () => {
    render(<Screen />);
    select('Ana Singh');
    takePhoto();
    await grade('Grade A (Good)');
    expect(saved).not.toHaveBeenCalled();
    await loadPhoto();
    await grade('Grade A (Good)');
    expect(saved).toHaveBeenCalledWith('Ana Singh', 'A', true, '');
  });

  it('notes written before choosing the next person are kept for them', async () => {
    render(<Screen />);
    select('Ana Singh');
    await grade('Grade A (Good)');
    await wait(2000);
    fireEvent.change(screen.getByLabelText(/notes/i, { selector: 'textarea' }), { target: { value: 'next one' } });
    select('Aroha Brown');
    await grade('Grade B (Acceptable)');
    expect(saved).toHaveBeenLastCalledWith('Aroha Brown', 'B', false, 'next one');
  });
});

describe('a second tap on a grade', () => {
  it.each([400, 700, 1000, 3000])('%i ms later saves nothing: the person is done', async ms => {
    render(<Screen />);
    select('Ana Singh');
    await grade('Grade A (Good)');
    await wait(ms);
    await grade('Grade C (Needs correcting)'); // la pantalla se ha movido: es otro botón
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('in turbo it does not grade the next person either, until their name has been on screen for a while', async () => {
    render(<Screen />);
    fireEvent.click(screen.getByRole('switch'));
    select('Ana Singh');
    for (const b of screen.getAllByRole('button', { name: 'Good' })) fireEvent.click(b);
    await grade('Grade A (Good)');
    for (const ms of [400, 400, 400]) {
      await wait(ms);
      await grade('Grade B (Acceptable)');
    }
    expect(saved).toHaveBeenCalledTimes(1);
    expect(screen.getByText('for Aroha Brown')).toBeInTheDocument();
    await wait(1000);
    await grade('Grade B (Acceptable)');
    expect(saved).toHaveBeenLastCalledWith('Aroha Brown', 'B', false, '');
  });

  it('what was saved is said next to the grades, and stays until the next grade', async () => {
    render(<Screen />);
    select('Ana Singh');
    await grade('Grade A (Good)');
    await wait(10_000);
    const grades = screen.getByRole('button', { name: 'Grade A (Good)' }).parentElement!.parentElement!;
    expect(grades).toHaveTextContent('Logged Grade A (Good) for Ana Singh');
  });

  it('what was not saved is said there too', () => {
    render(<Screen error />);
    const grades = screen.getByRole('button', { name: 'Grade A (Good)' }).parentElement!.parentElement!;
    expect(grades).toHaveTextContent('Inspection for Ana Singh was NOT saved');
  });

  it.each([false, true])('slow network: whoever was chosen while the grade was being saved stays, with their photo (turbo %s)', async turbo => {
    render(<Screen slow />);
    if (turbo) fireEvent.click(screen.getByRole('switch', { name: /turbo/i }));
    select('Ana Singh');
    for (const b of screen.getAllByRole('button', { name: 'Good' })) fireEvent.click(b);
    await grade('Grade A (Good)');
    select('Tama Wright');
    takePhoto();
    await loadPhoto();
    await answer();
    await wait(5000);
    expect(saved).toHaveBeenCalledWith('Ana Singh', 'A', false, '');
    expect(screen.getByText('for Tama Wright')).toBeInTheDocument();
    expect(screen.getByRole('img')).toBeInTheDocument();
  });
});
