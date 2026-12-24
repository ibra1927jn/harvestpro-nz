/**
 * Runner en el huerto: escaneo de cubetas (entrada manual), sin cobertura y
 * vuelta de la red. Cada cubeta debe llegar a bucket_records exactamente una vez.
 */
import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import { loginAs, collectErrors, notice, snap, layoutReport } from './helpers';
import { createCheckedInPicker, bucketCount, removePicker, type TestPicker } from './db';

let picker: TestPicker;

test.beforeEach(() => {
  picker = createCheckedInPicker();
});

test.afterEach(() => {
  if (picker) removePicker(picker.id);
});

/** Abre el escáner de cubetas, mete el código a mano y cierra el lote. */
async function scanBucketManually(page: Page, code: string, shotName?: string) {
  const info = test.info();
  await page.getByRole('button', { name: /Scan Sticker/i }).click();
  await page.getByRole('button', { name: /Enter code manually/i }).click();
  const input = page.getByRole('textbox', { name: 'Enter bucket code' });
  await input.fill(code);
  await page.getByRole('button', { name: 'Submit Code' }).click();
  const done = page.getByRole('button', { name: /Complete Batch \(1\)/ });
  await expect(done).toBeVisible();
  if (shotName) {
    await snap(page, info, shotName);
    // En el modal, el botón de cerrar lote no puede quedar tapado ni fuera de pantalla
    const box = await done.boundingBox();
    const vp = page.viewportSize();
    expect(box && vp && box.y + box.height <= vp.height).toBeTruthy();
    const layout = await layoutReport(page);
    expect(layout.covered, JSON.stringify(layout.covered)).toEqual([]);
  }
  await done.click();
  await expect(notice(page, /1 bucket saved on this phone/)).toBeVisible();
}

async function waitForCount(pickerId: string, expected: number, timeoutMs = 45_000) {
  await expect
    .poll(() => bucketCount(pickerId), { timeout: timeoutMs, intervals: [1_000] })
    .toBe(expected);
}

test('runner records buckets online and offline; each syncs exactly once', async ({
  page,
  context,
}) => {
  const errs = collectErrors(page);
  await loginAs(page, 'runner');

  // 1. Con red: se guarda en el servidor
  await scanBucketManually(page, picker.code, 'runner-scanner-manual-entry');
  await waitForCount(picker.id, 1);

  // 2. Sin cobertura: dos cubetas quedan en el móvil
  await context.setOffline(true);
  await expect(page.getByText(/offline/i).first()).toBeVisible({ timeout: 15_000 });
  await snap(page, test.info(), 'runner-offline-banner');
  await scanBucketManually(page, picker.code);
  await page.waitForTimeout(3_500); // el escáner bloquea el mismo código 3 s
  await scanBucketManually(page, picker.code);
  await page.waitForTimeout(6_000);
  expect(bucketCount(picker.id)).toBe(1);
  await snap(page, test.info(), 'runner-offline-pending');

  // 3. Vuelve la red: suben las dos, y solo una vez
  await context.setOffline(false);
  await waitForCount(picker.id, 3);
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
  await waitForCount(picker.id, 1);

  await context.setOffline(true);
  await lockAndUnlock(page);
  await scanBucketManually(page, picker.code);

  await context.setOffline(false);
  await waitForCount(picker.id, 2);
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
  expect(questions[0]).toContain('You have 1 record that is not synced');
  await expect(page).toHaveURL(/\/runner/);

  await context.setOffline(false);
  await waitForCount(picker.id, 1);
});
