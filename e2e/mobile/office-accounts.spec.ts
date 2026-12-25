/**
 * Lo que administración cambia en una cuenta se nota en el móvil de esa persona, que tiene la
 * app abierta: otro puesto le abre su pantalla nueva, y una cuenta cerrada deja de entrar sin
 * que se pierda lo que aún no había enviado.
 */
import { devices, type Browser, type Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { PASSWORD, ROLES, collectErrors, loginAs, mainNav } from './helpers';
import { bucketCount, createCheckedInPicker, removePicker, sql } from './db';
import { scanBucketManually, waitForBuckets } from './support/scan';
import { expirePass, signIn } from './support/session';

const PERSON = 'runner2@harvestpro.nz';

test.beforeEach(async ({ page: _page }, info) => {
  test.skip(info.project.name !== 'desktop', 'office screens on a computer');
});

const account = () => sql(`select role, is_active from public.users where email = '${PERSON}'`)[0];

/** Administración → Usuarios, con la lista reducida a esa persona */
async function openAccount(page: Page): Promise<void> {
  await loginAs(page, 'admin');
  await mainNav(page).getByRole('button', { name: /users/i }).click();
  await page.getByRole('textbox', { name: 'Search users' }).fill(PERSON);
  await expect(page.getByRole('combobox', { name: /^Change role for/ })).toHaveCount(1);
  // Cada cambio se pregunta con el nombre de la persona
  page.on('dialog', d => void d.accept());
}

async function phoneOf(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const phone = await context.newPage();
  await phone.goto('/login');
  await signIn(phone, PERSON);
  return phone;
}

/** Vuelve la señal: la app relee la ficha de la persona */
async function backInCoverage(phone: Page) {
  await phone.context().setOffline(true);
  await phone.context().setOffline(false);
}

test('another job for somebody with the app open: their phone moves to the new screen, and back', async ({ page, browser }) => {
  const phone = await phoneOf(browser);
  const errs = collectErrors(page);
  try {
    await openAccount(page);
    const job = page.getByRole('combobox', { name: /^Change role for/ });
    await job.selectOption('qc_inspector');
    await expect.poll(account).toBe('qc_inspector|t');

    await backInCoverage(phone);
    await phone.waitForURL(ROLES.qc.home);
    await phone.goto('/runner');
    await phone.waitForURL(ROLES.qc.home);

    await job.selectOption('runner');
    await expect.poll(account).toBe('runner|t');
    await backInCoverage(phone);
    await phone.waitForURL(ROLES.runner.home);
    expect(errs.errors, errs.errors.join('\n')).toEqual([]);
  } finally {
    await phone.context().close();
    sql(`update public.users set role = 'runner' where email = '${PERSON}'`);
  }
});

test('an account closed with a bucket still on the phone: nobody gets in with it, and the bucket is not lost', async ({ page, browser }) => {
  test.slow();
  const picker = createCheckedInPicker(PERSON);
  const phone = await phoneOf(browser);
  try {
    await phone.context().setOffline(true);
    await scanBucketManually(phone, picker.code);

    await openAccount(page);
    await page.getByRole('button', { name: /^Deactivate / }).click();
    await expect.poll(account).toBe('runner|f');
    expect(sql(`select count(*) from auth.sessions s join auth.users u on u.id = s.user_id where u.email = '${PERSON}'`)).toEqual(['0']);

    // En el móvil: ya no lee nada del huerto, y la cubeta no se da por enviada ni por rechazada
    await phone.context().setOffline(false);
    await phone.reload();
    await expect(phone.getByRole('banner').getByText(/No orchard/)).toBeVisible();
    await expect(phone.getByText(/1 pending/i).first()).toBeVisible();
    expect(bucketCount(picker.id)).toBe(0);

    // Al caducar su pase (una hora como mucho), a la entrada: con esa cuenta no se vuelve a entrar
    await expirePass(phone);
    await phone.reload();
    await phone.waitForURL(/\/login/);
    await expect(phone.getByText('Not sent yet: 1. It stays on this phone and is sent after signing in.')).toBeVisible();
    await phone.locator('input[type="email"]').fill(PERSON);
    await phone.locator('input[type="password"]').fill(PASSWORD);
    await phone.locator('button[type="submit"]').click();
    await expect(phone.getByText(/This account has been closed/)).toBeVisible();
    expect(bucketCount(picker.id)).toBe(0);

    // La persona que sigue con ese móvil la envía, a nombre de quien la escaneó
    await signIn(phone, ROLES.runner.email);
    await waitForBuckets(picker.id, 1);
    expect(
      sql(
        `select scanner.email, sender.email from public.bucket_records b
           join public.users scanner on scanner.id = b.scanned_by
           join public.users sender on sender.id = b.uploaded_by
          where b.picker_id = '${picker.id}'`
      )
    ).toEqual([`${PERSON}|${ROLES.runner.email}`]);

    await page.getByRole('button', { name: /^Reactivate / }).click();
    await expect.poll(account).toBe('runner|t');
  } finally {
    await phone.context().close();
    sql(`update public.users set is_active = true, deactivated_at = null, deactivated_by = null where email = '${PERSON}'`);
    removePicker(picker.id);
  }
});
