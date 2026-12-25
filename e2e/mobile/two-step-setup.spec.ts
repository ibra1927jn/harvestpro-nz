/**
 * La primera vez que entra un rol de oficina: el alta del código de dos pasos contra el
 * servidor de verdad. En el móvil hay que salir a la app de códigos, y al volver la
 * página se ha recargado.
 */
import { test, expect } from './fixtures';
import { PASSWORD, ROLES, waitForAppIdle } from './helpers';
import { removeTotp, totpAt } from './support/totp';

const { email, home } = ROLES.hr;
const codeNow = (secret: string) => totpAt(secret.trim(), Math.floor(Date.now() / 30_000));

test.beforeEach(async ({ page }) => {
  await removeTotp(email, PASSWORD);
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page.getByRole('heading', { name: 'Two-Factor Authentication Required' })).toBeVisible();
});
// La siguiente prueba que entre con esta cuenta le pone su propio autenticador
test.afterAll(async () => void (await removeTotp(email, PASSWORD)));

test('the page reloads on the way back from the codes app: the key already copied still works', async ({ page }) => {
  await page.getByRole('button', { name: 'Generate QR Code' }).click();
  await page.getByText("Can't scan? Enter manually").click();
  const secret = await page.locator('code').innerText();

  await page.reload();
  await expect(page.getByText(/You stopped halfway/)).toBeVisible();
  await page.getByLabel(/6-digit code/).fill(codeNow(secret));
  await page.keyboard.press('Enter');
  await page.waitForURL(home);
  await waitForAppIdle(page);
  await expect(page.getByRole('heading', { name: 'Two-Factor Authentication Required' })).toHaveCount(0);
});

test('who lost the key gets a new one, and nobody is locked in the screen', async ({ page }) => {
  await page.getByRole('button', { name: 'Generate QR Code' }).click();
  await page.getByText("Can't scan? Enter manually").click();
  const first = await page.locator('code').innerText();
  await page.reload();
  await page.getByRole('button', { name: /Back/ }).click();
  await page.getByRole('button', { name: 'Generate QR Code' }).click();
  await page.getByText("Can't scan? Enter manually").click();
  const second = await page.locator('code').innerText();
  expect(second).not.toBe(first);

  await page.getByRole('button', { name: "I've Scanned the Code" }).click();
  await page.getByLabel(/6-digit code/).fill(codeNow(first));
  await page.keyboard.press('Enter');
  await expect(page.getByText('Invalid code. Please try again.')).toBeVisible();

  await page.getByRole('button', { name: 'Sign Out' }).click();
  await expect(page.locator('input[type="email"]')).toBeVisible();
});
