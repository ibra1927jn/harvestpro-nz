/**
 * Un móvil para dos personas. A la primera se le cierra la sesión con una cubeta sin subir y
 * sigue otra: la cubeta sale con la cuenta de la segunda, a nombre de quien la escaneó; si
 * esa cuenta no puede enviarla (otro huerto), espera a que vuelva su dueño.
 */
import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import { PASSWORD, ROLES, loginAs, waitForAppIdle } from './helpers';
import { bucketCount, createCheckedInPicker, createOrchard, moveAccount, removeOrchard, removePicker, sql } from './db';
import { scanBucketManually, waitForBuckets } from './support/scan';

const FIRST = ROLES.runner.email;
const SECOND = 'runner2@harvestpro.nz';

async function signIn(page: Page, email: string) {
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(ROLES.runner.home, { timeout: 30_000 });
  await waitForAppIdle(page);
}

/** Horas en el bolsillo: el servidor ha cerrado esta sesión y el pase del móvil ha caducado */
async function loseSession(page: Page) {
  const token = await page.evaluate(() => {
    const key = `sb-harvestpro-auth-${sessionStorage.getItem('harvestpro_tab_id')}`;
    const session = JSON.parse(localStorage.getItem(key) ?? '{}') as { access_token: string; expires_at: number };
    localStorage.setItem(key, JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) - 60 }));
    return session.access_token;
  });
  const { session_id } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { session_id: string };
  expect(sql(`delete from auth.sessions where id = '${session_id}' returning id`)[0]).toBe(session_id);
}

/** Quién escaneó, quién envió y en qué huerto quedó la cubeta de esa persona */
const recorded = (pickerId: string) =>
  sql(
    `select scanner.email, sender.email, b.orchard_id
       from public.bucket_records b
       join public.users scanner on scanner.id = b.scanned_by
       join public.users sender on sender.id = b.uploaded_by
      where b.picker_id = '${pickerId}' and b.deleted_at is null`
  );
const orchardOf = (email: string) => sql(`select orchard_id from public.users where email = '${email}'`)[0];

test('the app is opened again and somebody else signs in: the bucket goes out under the name of who scanned it', async ({ page, context }) => {
  const first = createCheckedInPicker();
  const second = createCheckedInPicker(SECOND);
  try {
    await loginAs(page, 'runner');
    await context.setOffline(true);
    await scanBucketManually(page, first.code);
    await loseSession(page);
    await context.setOffline(false);
    await page.reload();
    await page.waitForURL(/\/login/);
    await expect(page.getByText('Not sent yet: 1. It stays on this phone and is sent after signing in.')).toBeVisible();

    await signIn(page, SECOND);
    await scanBucketManually(page, second.code);
    await waitForBuckets(first.id, 1);
    await waitForBuckets(second.id, 1);
    expect(recorded(first.id)).toEqual([`${FIRST}|${SECOND}|${orchardOf(FIRST)}`]);
    expect(recorded(second.id)).toEqual([`${SECOND}|${SECOND}|${orchardOf(SECOND)}`]);
  } finally {
    removePicker(first.id);
    removePicker(second.id);
  }
});

test('the next person works in another orchard: the unsent bucket waits for its owner', async ({ page, context }) => {
  test.slow();
  const orchard = createOrchard();
  const home = moveAccount(SECOND, orchard.id);
  const first = createCheckedInPicker();
  const second = createCheckedInPicker(SECOND);
  try {
    await loginAs(page, 'runner');
    await context.setOffline(true);
    await scanBucketManually(page, first.code);
    await loseSession(page);
    await context.setOffline(false);

    const expired = page.getByRole('dialog', { name: /Session expired/ });
    await expect(expired).toContainText('1 record', { timeout: 60_000 });
    await expired.getByRole('button', { name: 'Sign in with another account' }).click();
    await signIn(page, SECOND);
    await expect(page.getByTestId('held-banner')).toContainText(/Changes made by .* waiting on this phone: 1/);
    await scanBucketManually(page, second.code);
    await waitForBuckets(second.id, 1);
    expect(recorded(second.id)).toEqual([`${SECOND}|${SECOND}|${orchard.id}`]);
    // La de la primera sigue en el móvil: ni enviada a otro huerto ni dada por rechazada
    expect(bucketCount(first.id)).toBe(0);
    await expect(page.getByTestId('rejected-scans')).toHaveCount(0);

    await page.getByRole('button', { name: 'Open my account' }).click();
    await page.getByRole('dialog', { name: 'My account' }).getByRole('button', { name: /Sign Out/i }).click();
    await page.waitForURL(/\/login/);
    await signIn(page, FIRST);
    await waitForBuckets(first.id, 1);
    expect(recorded(first.id)).toEqual([`${FIRST}|${FIRST}|${orchardOf(FIRST)}`]);
    expect(bucketCount(second.id)).toBe(1);
  } finally {
    moveAccount(SECOND, home);
    removePicker(first.id);
    removeOrchard(orchard.id);
  }
});
