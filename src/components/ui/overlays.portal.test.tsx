/**
 * Los diálogos y avisos se pintan en document.body: dentro de una pestaña la
 * animación de entrada deja un `transform` y el «fixed» se medía desde la
 * pestaña, no desde la pantalla (botones y mensajes fuera del móvil).
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { useState } from 'react';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ModalOverlay from './ModalOverlay';
import Toast from './Toast';

describe('overlays are drawn on the screen, not inside the tab', () => {
  it('ModalOverlay goes to document.body and can always scroll to its buttons', () => {
    const { container } = render(
      <div className="animate-fade-in">
        <ModalOverlay onClose={() => {}} ariaLabel="New leave"><button>Save</button></ModalOverlay>
      </div>
    );
    const dialog = screen.getByRole('dialog', { name: 'New leave' });
    expect(container).not.toContainElement(dialog);
    expect(dialog).toHaveClass('dialog-panel');
  });

  it('Toast goes to document.body', () => {
    const { container } = render(<div className="animate-fade-in"><Toast message="Not saved" type="error" onClose={() => {}} /></div>);
    expect(container).not.toContainElement(screen.getByText('Not saved'));
    expect(screen.getByText('Not saved')).toBeInTheDocument();
  });

  it('closing a second dialog leaves the page locked while the first one is open', () => {
    const { rerender } = render(<><ModalOverlay onClose={vi.fn()} ariaLabel="A">a</ModalOverlay><ModalOverlay onClose={vi.fn()} ariaLabel="B">b</ModalOverlay></>);
    rerender(<><ModalOverlay onClose={vi.fn()} ariaLabel="A">a</ModalOverlay></>);
    expect(document.body.style.overflow).toBe('hidden');
    rerender(<></>);
    expect(document.body.style.overflow).toBe('');
  });

  it('touching the backdrop closes, touching the dialog does not', () => {
    const onClose = vi.fn();
    render(<ModalOverlay onClose={onClose} ariaLabel="D"><p>inside</p></ModalOverlay>);
    fireEvent.click(screen.getByText('inside'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('dialog', { name: 'D' }).parentElement!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('keyboard with one dialog opened from another', () => {
  // jsdom no calcula layout: sin esto ningún control cuenta como visible
  const original = HTMLElement.prototype.getClientRects;
  beforeAll(() => { HTMLElement.prototype.getClientRects = () => [new DOMRect(0, 0, 10, 10)] as unknown as DOMRectList; });
  afterAll(() => { HTMLElement.prototype.getClientRects = original; });

  function Two() {
    const [outer, setOuter] = useState(false);
    const [inner, setInner] = useState(false);
    return (
      <>
        <button onClick={() => setOuter(true)}>Open</button>
        {outer && (
          <ModalOverlay onClose={() => setOuter(false)} ariaLabel="Outer">
            <button onClick={() => setInner(true)}>More</button>
            {inner && <ModalOverlay onClose={() => setInner(false)} ariaLabel="Inner"><button>First</button><button>Last</button></ModalOverlay>}
          </ModalOverlay>
        )}
      </>
    );
  }

  it('Escape closes only the top one; focus stays inside and goes back to the opener', async () => {
    render(<Two />);
    const open = screen.getByText('Open');
    open.focus();
    fireEvent.click(open);
    const more = screen.getByText('More');
    expect(more).toHaveFocus();
    fireEvent.click(more);
    expect(screen.getByText('First')).toHaveFocus();
    // Tab no sale del de arriba
    screen.getByText('Last').focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(screen.getByText('First')).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Inner' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Outer' })).toBeInTheDocument();
    await waitFor(() => expect(more).toHaveFocus());
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(open).toHaveFocus());
  });
});

describe('dialogs and messages with their own full-screen layer', () => {
  // Se dibujan a nivel de página (fuera de cualquier pestaña animada)
  const PAGE_LEVEL = ['pages/Runner.tsx', 'common/DesktopLayout.tsx', 'modals/ScannerModal.tsx'];
  const root = path.resolve(__dirname, '../..');
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map(f => f.split(path.sep).join('/'))
    .filter(f => f.endsWith('.tsx') && !/\.(test|stories)\.tsx$/.test(f) && !PAGE_LEVEL.some(p => f.endsWith(p)));

  it('every one goes through createPortal', () => {
    const offenders = files.filter(f => {
      const src = readFileSync(path.join(root, f), 'utf8');
      return /["'`]fixed (inset-0|top-4|right-0)/.test(src) && !src.includes('createPortal');
    });
    expect(offenders).toEqual([]);
  });
});
