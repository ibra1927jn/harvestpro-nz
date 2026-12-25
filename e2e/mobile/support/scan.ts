/**
 * Pasos del runner que comparten varias pruebas: una cubeta metida a mano y la cuenta
 * de las que han llegado al servidor.
 */
import { expect, type Page } from '@playwright/test';
import { bucketCount } from '../db';
import { notice } from '../helpers';

/** Abre el escáner de cubetas, mete el código a mano y cierra el lote. */
export async function scanBucketManually(
  page: Page,
  code: string,
  beforeClosingBatch?: () => Promise<void>
): Promise<void> {
  await page.getByRole('button', { name: /Scan Sticker/i }).click();
  await page.getByRole('button', { name: /Enter code manually/i }).click();
  await page.getByRole('textbox', { name: 'Enter bucket code' }).fill(code);
  await page.getByRole('button', { name: 'Submit Code' }).click();
  const done = page.getByRole('button', { name: /Complete Batch \(1\)/ });
  await expect(done).toBeVisible();
  await beforeClosingBatch?.();
  await done.click();
  await expect(notice(page, /1 bucket saved on this phone/)).toBeVisible();
}

/** Espera a que lleguen al servidor justo esas cubetas de la persona */
export async function waitForBuckets(pickerId: string, expected: number, timeoutMs = 45_000): Promise<void> {
  await expect
    .poll(() => bucketCount(pickerId), { timeout: timeoutMs, intervals: [1_000] })
    .toBe(expected);
}
