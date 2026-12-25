/**
 * AuditLogViewer — el registro no puede parecer completo cuando no lo es: con 100
 * de 9.000 cambios decía «Complete history» y el archivo llevaba solo esos 100.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@/test-utils';
import { auditRepository, type AuditRow } from '@/repositories/audit.repository';
import { AuditLogViewer } from './AuditLogViewer';

const row = (i: number, extra: Partial<AuditRow> = {}): AuditRow => ({
  id: `r${i}`, created_at: '2026-12-17T01:34:05.123456+00:00', user_id: 'u1', user_email: 'admin@test.com', action: 'INSERT',
  table_name: 'daily_attendance', record_id: `rec${i}`, old_values: null, new_values: { i }, ip_address: null, user_agent: null, ...extra,
});
const show = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AuditLogViewer /></QueryClientProvider>
);
let files: Blob[] = [];
const page = vi.spyOn(auditRepository, 'queryPage');
const all = vi.spyOn(auditRepository, 'queryAll');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-18T04:00:00Z') });
  files = [];
  page.mockReset().mockResolvedValue([row(1)]);
  all.mockReset().mockResolvedValue({ rows: [row(1), row(2)], truncated: false });
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => { files.push(b); return 'blob:x'; }, revokeObjectURL: vi.fn() }));
});
afterEach(() => { vi.useRealTimers(); });

describe('AuditLogViewer', () => {
  it('shows who, what and when in New Zealand time', async () => {
    show();
    expect(await screen.findByText('admin@test.com')).toBeInTheDocument();
    const table = within(screen.getByRole('table'));
    expect(table.getByText('Insert')).toBeInTheDocument();
    expect(table.getByText('Attendance')).toBeInTheDocument();
    expect(table.getByText('17 Dec 2026, 14:34:05')).toBeInTheDocument();
    expect(screen.getByText('Changes shown: 1. There are no more for these filters.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /more/ })).toBeNull();
  });

  // Se leía «pay_weeks» y «picker» tal cual, y los cierres de semana no se podían filtrar
  it('names what the database and the app write under another name', async () => {
    page.mockResolvedValue([row(1, { table_name: 'pay_weeks' }), row(2, { table_name: 'picker' })]);
    show();
    await screen.findAllByText('admin@test.com');
    const table = within(screen.getByRole('table'));
    expect(table.getByText('Pay weeks')).toBeInTheDocument();
    expect(table.getByText('Pickers')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Table'), { target: { value: 'pay_weeks' } });
    await waitFor(() => expect(page.mock.calls.at(-1)?.[0]).toMatchObject({ tableName: 'pay_weeks' }));
  });

  it('says there are more, and loads them', async () => {
    page.mockImplementation(async (_f, { after }) => (after ? [row(500)] : Array.from({ length: 101 }, (_, i) => row(i))));
    show();
    expect(await screen.findByText('Showing the latest 100. There are more for these filters.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load 100 more' }));
    expect(await screen.findByText('Changes shown: 101. There are no more for these filters.')).toBeInTheDocument();
  });

  it('can be asked for one day: from and to are plain calendar dates', async () => {
    show();
    await screen.findByText('admin@test.com');
    expect(page.mock.calls[0][0]).toEqual({ fromDay: '2026-12-11' });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-17' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-17' } });
    fireEvent.change(screen.getByLabelText('Table'), { target: { value: 'harvest_settings' } });
    await waitFor(() => expect(page.mock.calls.at(-1)?.[0]).toEqual({ fromDay: '2026-12-17', toDay: '2026-12-17', tableName: 'harvest_settings' }));
    expect(screen.getByLabelText('From')).toHaveValue('2026-12-17');
  });

  it('a year typed with six digits is not asked for: it is not a date', async () => {
    show();
    await screen.findByText('admin@test.com');
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '202612-12-17' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '202612-12-16' } });
    await waitFor(() => expect(page.mock.calls.at(-1)?.[0]).toEqual({ fromDay: '2026-12-11' }));
    expect(screen.getByLabelText('To')).toHaveAttribute('max', '9999-12-31');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the file has every change of the filters, not only the ones on screen', async () => {
    show();
    await screen.findByText('admin@test.com');
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => expect(files).toHaveLength(1));
    expect(all.mock.calls[0][0]).toEqual({ fromDay: '2026-12-11' });
    const text = await new Promise<string>(resolve => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.readAsText(files[0]); });
    expect(text.split('\n')).toHaveLength(3);
    expect(text).toContain('2026-12-17 14:34:05');
    // Marca UTF-8 para Excel: se miran los bytes, el texto leído ya no la lleva
    const start = await new Promise<number[]>(resolve => { const r = new FileReader(); r.onload = () => resolve([...new Uint8Array(r.result as ArrayBuffer)]); r.readAsArrayBuffer(files[0].slice(0, 3)); });
    expect(start).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('says when the file does not reach the oldest changes, and when it could not be made', async () => {
    all.mockResolvedValueOnce({ rows: [row(1)], truncated: true });
    show();
    await screen.findByText('admin@test.com');
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(await screen.findByText(/The file has the latest 1 changes/)).toBeInTheDocument();
    all.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The file could not be made');
    expect(files).toHaveLength(1);
  });

  it('a failed read is not shown as "no changes"', async () => {
    page.mockRejectedValue(new Error('offline'));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    expect(screen.queryByText('No changes found for these filters')).toBeNull();
  });

  it('a deleted record can be opened to see what it was', async () => {
    page.mockResolvedValue([row(1, { action: 'DELETE', new_values: null, old_values: { reason: 'typo' } })]);
    show();
    fireEvent.click(await screen.findByRole('button', { name: /View changes/ }));
    expect(screen.getByText(/typo/)).toBeInTheDocument();
  });
});
