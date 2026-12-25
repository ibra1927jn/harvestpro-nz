/**
 * Runner en el huerto: escaneo de cubetas (entrada manual), sin cobertura y
 * vuelta de la red. Cada cubeta debe llegar a bucket_records exactamente una vez.
 */
import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import { loginAs, collectErrors, snap, layoutReport } from './helpers';
import { scanBucketManually, waitForBuckets } from './support/scan';
import { createCheckedInPicker, bucketCount, removePicker, type TestPicker } from './db';

let picker: TestPicker;

test.beforeEach(() => {
  picker = createCheckedInPicker();
});

test.afterEach(() => {
  if (picker) removePicker(picker.id);
});

/** En el escáner, el botón de cerrar lote no puede quedar tapado ni fuera de pantalla */
async function checkScannerLayout(page: Page) {
  await snap(page, test.info(), 'runner-scanner-manual-entry');
  const box = await page.getByRole('button', { name: /Complete Batch \(1\)/ }).boundingBox();
  const vp = page.viewportSize();
  expect(box && vp && box.y + box.height <= vp.height).toBeTruthy();
  const layout = await layoutReport(page);
  expect(layout.covered, JSON.stringify(layout.covered)).toEqual([]);
}

test('runner records buckets online and offline; each syncs exactly once', async ({
  page,
  context,
}) => {
  const errs = collectErrors(page);
  await loginAs(page, 'runner');

  // 1. Con red: se guarda en el servidor
  await scanBucketManually(page, picker.code, () => checkScannerLayout(page));
  await waitForBuckets(picker.id, 1);

  // 2. Sin cobertura: dos cubetas quedan en el móvil
  await context.setOffline(true);
  // El aviso, una sola vez (salía dos en la pantalla del runner)
  await expect(page.getByText('You are Offline', { exact: true })).toHaveCount(1, { timeout: 15_000 });
  await snap(page, test.info(), 'runner-offline-banner');
  await scanBucketManually(page, picker.code);
  await page.waitForTimeout(3_500); // el escáner bloquea el mismo código 3 s
  await scanBucketManually(page, picker.code);
  await page.waitForTimeout(6_000);
  expect(bucketCount(picker.id)).toBe(1);
  await snap(page, test.info(), 'runner-offline-pending');

  // 3. Vuelve la red: suben las dos, y solo una vez
  await context.setOffline(false);
  await waitForBuckets(picker.id, 3);
  // Margen para reintentos / ciclos del bridge: no debe duplicar
  await page.waitForTimeout(12_000);
  expect(bucketCount(picker.id)).toBe(3);

  // 4. Recargar no reenvía nada
  await page.reload();
  await page.waitForTimeout(8_000);
  expect(bucketCount(picker.id)).toBe(3);

  const appErrors = errs.errors.filter(e => !/ERR_INTERNET_DISCONNECTED|Failed to fetch/i.test(e));
  expect(appErrors, appErrors.join('\n')).toEqual([]);
});

/** Pantalla bloqueada y desbloqueada: lo que ve la app (visibilitychange) */
async function lockAndUnlock(page: Page) {
  for (const hidden of [true, false]) {
    await page.evaluate(h => {
      Object.defineProperty(document, 'hidden', { value: h, configurable: true });
      Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await page.waitForTimeout(3_000);
  }
}

test('without signal, buckets can still be recorded after locking and unlocking the phone', async ({ page, context }) => {
  await loginAs(page, 'runner');
  await scanBucketManually(page, picker.code);
  await waitForBuckets(picker.id, 1);

  await context.setOffline(true);
  await lockAndUnlock(page);
  await scanBucketManually(page, picker.code);

  await context.setOffline(false);
  await waitForBuckets(picker.id, 2);
});

test('signing out from My account with unsent buckets asks first and does not lose them', async ({ page, context }) => {
  const account = page.getByRole('dialog', { name: 'My account' });
  await loginAs(page, 'runner');
  // Con red una vez: en la primera visita esa pantalla aún no está guardada en el móvil
  await page.getByRole('button', { name: 'Open my account' }).click();
  await expect(account.getByRole('button', { name: /Sign Out/i })).toBeVisible();
  await account.getByRole('button', { name: /close/i }).first().click();
  await expect(account).toBeHidden();

  await context.setOffline(true);
  await scanBucketManually(page, picker.code);

  const questions: string[] = [];
  page.on('dialog', dialog => {
    questions.push(dialog.message());
    void dialog.dismiss();
  });
  await page.getByRole('button', { name: 'Open my account' }).click();
  await account.getByRole('button', { name: /Sign Out/i }).click();
  await expect.poll(() => questions.length).toBe(1);
  expect(questions[0]).toContain('You have 1 records that are not synced');
  await expect(page).toHaveURL(/\/runner/);

  await context.setOffline(false);
  await waitForBuckets(picker.id, 1);
});
