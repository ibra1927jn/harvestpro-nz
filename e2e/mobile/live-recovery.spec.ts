/**
 * Cobertura débil: el canal en vivo se corta pero el móvil cree que sigue
 * conectado (ni «offline» ni «online»). Lo que pasa mientras tanto no se reenvía:
 * al volver el canal la pantalla tiene que ponerse al día sola.
 */
import { test, expect } from './fixtures';
import type { Page, WebSocketRoute } from '@playwright/test';
import { sql, createCheckedInPicker, removePicker, type TestPicker } from './db';
import { loginAs } from './helpers';

let picker: TestPicker;
test.beforeEach(() => { picker = createCheckedInPicker('manager@harvestpro.nz'); });
test.afterEach(() => { if (picker) removePicker(picker.id); });

/** La conexión en vivo de la página, que se puede cortar y volver a dejar pasar */
async function cuttableLive(page: Page) {
  const open = new Set<WebSocketRoute>();
  const state = { down: false, joins: 0 };
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, ws => {
    if (state.down) { void ws.close({ code: 3000 }); return; }
    const server = ws.connectToServer();
    open.add(ws);
    ws.onMessage(m => { if (String(m).includes('harvest-live') && String(m).includes('phx_join')) state.joins++; server.send(m); });
  });
  return {
    joins: () => state.joins,
    cut: async () => { state.down = true; await Promise.all([...open].map(ws => ws.close({ code: 3000 }))); open.clear(); },
    restore: () => { state.down = false; },
  };
}

const addBuckets = (n: number) => sql(
  `insert into public.bucket_records (picker_id, orchard_id, scanned_at, quality_grade)
   select '${picker.id}', '${picker.orchardId}', now() - g * interval '1 ms', 'A' from generate_series(1, ${n}) g`
);

test('the manager sees the buckets scanned while the live channel was cut', async ({ page }) => {
  test.setTimeout(120_000);
  const live = await cuttableLive(page);
  await loginAs(page, 'manager');
  const total = async () => Number((await page.getByText('Production', { exact: true }).locator('xpath=ancestor::div[2]').locator('h3').innerText()).replace(/\D/g, ''));
  await expect.poll(live.joins).toBeGreaterThan(0);
  await page.waitForTimeout(3_000);
  const start = await total();

  addBuckets(2); // en vivo
  await expect.poll(total, { timeout: 20_000 }).toBe(start + 2);

  const joined = live.joins();
  await live.cut();
  addBuckets(3);
  await page.waitForTimeout(4_000);
  expect(await page.evaluate(() => navigator.onLine)).toBe(true);
  expect(await total()).toBe(start + 2);

  live.restore();
  await expect.poll(live.joins, { timeout: 30_000 }).toBeGreaterThan(joined);
  await expect.poll(total, { timeout: 20_000 }).toBe(start + 5);
});
