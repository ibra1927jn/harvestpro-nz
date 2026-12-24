/**
 * Bins con dos móviles sin cobertura: la misma pegatina nueva es un solo bin, y un
 * cambio que llega tarde no deshace lo que la oficina hizo después.
 */
import { test, expect } from './fixtures';
import { devices, type Page } from '@playwright/test';
import { sql } from './db';
import { loginAs, collectErrors } from './helpers';

const SYNC_MS = 45_000;

async function scanBin(page: Page, code: string) {
  await page.getByRole('button', { name: 'Scan Bin' }).click();
  await page.getByRole('button', { name: /Enter code manually/i }).click();
  await page.getByRole('textbox').fill(code);
  await page.getByRole('button', { name: 'Submit Code' }).click();
}

test('two phones without signal: one bin per sticker, and a late change does not undo a newer one', async ({ browser }) => {
  test.setTimeout(180_000);
  const tag = Date.now().toString(36).toUpperCase();
  const [fresh, known] = [`E2EBIN-N${tag}`, `E2EBIN-K${tag}`];
  const [orchardId] = sql(`select orchard_id from public.users where email = 'runner@harvestpro.nz'`);
  const [knownId] = sql(`insert into public.bins (orchard_id, bin_code, status) values ('${orchardId}', '${known}', 'empty') returning id`);
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ ...devices['Pixel 7'] })));
  try {
    const [a, b] = await Promise.all(contexts.map(c => c.newPage()));
    const errs = [collectErrors(a), collectErrors(b)];
    await Promise.all([loginAs(a, 'runner'), loginAs(b, 'runner')]);
    // Con cobertura una vez: el escáner y el inventario ya están en cada móvil
    for (const p of [a, b]) {
      await scanBin(p, known);
      await expect(p.getByText(`Bin ${known} active`).first()).toBeVisible();
    }
    await expect.poll(() => sql(`select status from public.bins where id = '${knownId}'`)[0], { timeout: SYNC_MS }).toBe('partial');
    sql(`update public.bins set status = 'empty' where id = '${knownId}'`);
    await expect.poll(() => a.evaluate(() => navigator.onLine)).toBe(true);
    await a.waitForTimeout(6_000); // llega en vivo que está vacío

    await Promise.all(contexts.map(c => c.setOffline(true)));
    for (const p of [a, b]) {
      await scanBin(p, fresh);
      await expect(p.getByText(`New bin ${fresh} registered and active`).first()).toBeVisible();
    }
    // A vuelve a usar el bin conocido; después, la oficina lo da por recogido
    await a.waitForTimeout(3_500);
    await scanBin(a, known);
    await expect(a.getByText(`Bin ${known} active`).first()).toBeVisible();
    await a.waitForTimeout(1_500);
    expect(sql(`select status from public.bins where id = '${knownId}'`)).toEqual(['empty']);
    sql(`update public.bins set status = 'collected' where id = '${knownId}'`);

    await Promise.all(contexts.map(c => c.setOffline(false)));
    await expect.poll(() => sql(`select count(*) from public.bins where bin_code = '${fresh}'`)[0], { timeout: SYNC_MS }).not.toBe('0');
    await a.waitForTimeout(15_000); // margen para que suban las dos colas
    expect(sql(`select count(*) from public.bins where bin_code = '${fresh}'`)).toEqual(['1']);
    expect(sql(`select status from public.bins where id = '${knownId}'`)).toEqual(['collected']);

    for (const e of errs) {
      const own = e.errors.filter(m => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|409/i.test(m));
      expect(own, own.join('\n')).toEqual([]);
    }
  } finally {
    await Promise.all(contexts.map(c => c.close()));
    sql(`delete from public.bins where bin_code in ('${fresh}', '${known}')`);
  }
});
