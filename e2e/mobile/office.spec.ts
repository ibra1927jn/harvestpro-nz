/**
 * La oficina en un ordenador (pantalla de portátil): quién puede abrir qué dirección,
 * los documentos de RR. HH. y el fichero de la semana que descarga nómina.
 */
import { readFileSync } from 'fs';
import { test, expect } from './fixtures';
import { ROLES, type RoleKey, collectErrors, loginAs, mainNav, waitForAppIdle } from './helpers';
import { createCheckedInPicker, createOrchard, moveAccount, removeOrchard, removePicker, sql } from './db';

test.beforeEach(async ({ page: _page }, info) => {
  test.skip(info.project.name !== 'desktop', 'office screens on a computer');
});

/** Lo que puede abrir cada rol escribiendo la dirección (la primera es la suya) */
const MAY_OPEN: Record<RoleKey, string[]> = {
  runner: ['/runner'],
  lead: ['/team-leader'],
  qc: ['/qc'],
  manager: ['/manager', '/qc', '/logistics-dept', '/payroll'],
  hr: ['/hhrr'],
  payroll: ['/payroll'],
  logistics: ['/logistics-dept'],
  admin: ['/admin', '/hhrr'],
};
const ALL_ROLES = Object.keys(MAY_OPEN) as RoleKey[];
const SCREENS = ALL_ROLES.map(role => MAY_OPEN[role][0]);
const pathOf = (url: string) => new URL(url).pathname;

test('nobody opens a screen without signing in', async ({ page }) => {
  for (const screen of SCREENS) {
    await page.goto(screen);
    await expect(page.locator('input[type="email"]'), screen).toBeVisible();
    expect(pathOf(page.url()), screen).toBe('/login');
  }
});

for (const role of ALL_ROLES) {
  test(`${role}: typing the address of a screen only opens the ones of the role`, async ({ page }) => {
    await loginAs(page, role);
    const landed: Record<string, string> = {};
    for (const screen of SCREENS) {
      await page.goto(screen);
      await waitForAppIdle(page);
      await page.waitForURL(url => SCREENS.includes(url.pathname));
      landed[screen] = pathOf(page.url());
    }
    const [home] = MAY_OPEN[role];
    expect(landed).toEqual(Object.fromEntries(SCREENS.map(s => [s, MAY_OPEN[role].includes(s) ? s : home])));
  });
}

test('the manager changes orchard on the computer: it shows who is in today in the new one, and it can go back', async ({ page }) => {
  const other = createOrchard();
  const here = createCheckedInPicker(ROLES.manager.email);
  const there = createCheckedInPicker(ROLES.manager.email, other.id);
  const [home] = sql(`select orchard_id from public.users where email = '${ROLES.manager.email}'`);
  const [homeName] = sql(`select name from public.orchards where id = '${home}'`);
  // La lista es de toda la empresa; quién ha fichado hoy, del huerto en el que se está
  const today = (pickerId: string) => page.getByTestId(`presence-${pickerId}`);
  const change = async (from: string, to: string) => {
    const button = page.getByRole('button', { name: 'Switch orchard' });
    await expect(button).toContainText(from);
    await button.click();
    await page.getByRole('option', { name: to }).click();
    await expect(button).toContainText(to);
    await waitForAppIdle(page);
  };
  try {
    await loginAs(page, 'manager');
    await change(homeName, other.name);
    await mainNav(page).getByRole('button', { name: /team/i }).click();
    await expect(today(there.id)).toHaveAttribute('data-presence', 'on_shift');
    await expect(today(here.id)).toHaveAttribute('data-presence', 'not_in');
    expect(sql(`select orchard_id from public.users where email = '${ROLES.manager.email}'`)).toEqual([other.id]);

    await change(other.name, homeName);
    await mainNav(page).getByRole('button', { name: /team/i }).click();
    await expect(today(here.id)).toHaveAttribute('data-presence', 'on_shift');
    await expect(today(there.id)).toHaveAttribute('data-presence', 'not_in');
  } finally {
    moveAccount(ROLES.manager.email, home);
    removePicker(here.id);
    removeOrchard(other.id);
  }
});

test('HR keeps a document: uploads it, opens the same file and deletes it', async ({ page, context }) => {
  const title = `E2E contract ${Date.now().toString(36)}`;
  const file = Buffer.from(`%PDF-1.4\n% ${title}\n%%EOF\n`);
  const kept = () => sql(`select storage_path from public.hr_documents where title = '${title}' and deleted_at is null`);
  const errs = collectErrors(page);
  await loginAs(page, 'hr');
  await mainNav(page).getByRole('button', { name: /document/i }).click();
  try {
    await page.getByTestId('hr-docs-upload-btn').click();
    await page.getByTestId('upload-person').selectOption({ index: 1 });
    await page.getByTestId('upload-file').setInputFiles({ name: 'contract.pdf', mimeType: 'application/pdf', buffer: file });
    await page.getByTestId('upload-title').fill(title);
    await page.getByTestId('upload-submit').click();

    const row = page.locator('[data-testid^="hr-doc-"]', { has: page.getByRole('heading', { name: title }) });
    await expect(row).toBeVisible();
    const [path] = kept();
    expect(path).toBeTruthy();

    // El enlace firmado (con su token), no la petición que lo pide
    const [opened] = await Promise.all([
      context.waitForEvent('response', r => r.url().includes(path) && r.url().includes('token=')),
      row.getByRole('button', { name: /download/i }).click(),
    ]);
    expect(opened.status()).toBe(200);
    // Se lee otra vez el mismo enlace: el visor de PDF se queda con el cuerpo de la respuesta
    const again = await page.request.get(opened.url());
    expect((await again.body()).toString()).toBe(file.toString());

    page.once('dialog', d => void d.accept());
    await row.getByRole('button', { name: /delete/i }).click();
    await expect(row).toHaveCount(0);
    expect(kept()).toEqual([]);
    expect(sql(`select count(*) from storage.objects where name = '${path}'`)).toEqual(['0']);
    expect(errs.errors, errs.errors.join('\n')).toEqual([]);
  } finally {
    // Que no quede en los datos de demostración (el archivo, solo si algo falló a medias)
    const [left] = kept();
    if (left) sql(`set storage.allow_delete_query = 'true'; delete from storage.objects where name = '${left}'`);
    sql(`delete from public.hr_documents where title = '${title}'`);
  }
});

test('payroll downloads the week: the file has the hours and buckets of the database, and it adds up', async ({ page }) => {
  // El lunes de la semana que sale al abrir (los lunes, la pantalla enseña la anterior)
  const [monday] = sql(
    `select (date_trunc('week', (now() at time zone 'Pacific/Auckland') - interval '1 day'))::date`
  );
  const [orchardId] = sql(`select orchard_id from public.users where email = 'payroll@harvestpro.nz'`);
  const [runnerId] = sql(`select id from public.users where email = 'runner@harvestpro.nz'`);
  const code = `E2EX${Date.now().toString(36).toUpperCase()}`;
  const [pickerId] = sql(
    `insert into public.pickers (picker_id, name, orchard_id, status, safety_verified)
     values ('${code}', 'E2E Export ${code}', '${orchardId}', 'active', true) returning id`
  );
  const exportsLogged = () => sql(`select id from public.payroll_exports order by exported_at desc`);
  let lastExport: string | undefined;
  const at = (time: string) => `(timestamp '${monday} ${time}' at time zone 'Pacific/Auckland')`;
  try {
    sql(
      `insert into public.daily_attendance (picker_id, orchard_id, date, check_in, check_out, status)
       values ('${pickerId}', '${orchardId}', '${monday}', ${at('08:00')}, ${at('11:00')}, 'present')`
    );
    sql(
      `insert into public.bucket_records (picker_id, orchard_id, scanned_by, scanned_at, quality_grade)
       select '${pickerId}', '${orchardId}', '${runnerId}', ${at('08:30')} + n * interval '10 minutes', 'A'
         from generate_series(1, 7) n`
    );

    lastExport = exportsLogged()[0] ?? '';
    const errs = collectErrors(page);
    await loginAs(page, 'payroll');
    await mainNav(page).getByRole('button', { name: 'Export' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /csv/i }).first().click(),
    ]);
    const lines = readFileSync(await download.path(), 'utf-8').replace(/^\uFEFF/, '').split('\n');
    const people = lines.slice(lines.findIndex(l => l.startsWith('Employee ID,')) + 1);
    // Las cifras se cuentan desde el final: un nombre puede llevar comas
    const rows = people.slice(0, people.indexOf('')).map(l => {
      const cells = l.split(',');
      const [buckets, hours, , , , total] = cells.slice(-8);
      return { code: cells[0], buckets, hours, total };
    });

    const mine = rows.find(r => r.code === code);
    expect(mine, `${code} in ${download.suggestedFilename()}`).toMatchObject({ buckets: '7', hours: '3.0' });
    expect(Number(mine?.total)).toBeGreaterThan(0);
    const cents = (text: string) => Math.round(Number(text) * 100);
    const grandTotal = lines.find(l => l.startsWith('Grand Total,'))?.split(',').at(-1) ?? '';
    expect(rows.reduce((sum, r) => sum + cents(r.total), 0)).toBe(cents(grandTotal));

    // Queda apuntado quién se la llevó
    await expect.poll(() => exportsLogged()[0]).not.toBe(lastExport);
    expect(sql(`select filename from public.payroll_exports where id = '${exportsLogged()[0]}'`)).toEqual([
      download.suggestedFilename(),
    ]);
    expect(errs.errors, errs.errors.join('\n')).toEqual([]);
  } finally {
    removePicker(pickerId);
    const mine = exportsLogged()[0];
    if (lastExport !== undefined && mine && mine !== lastExport) {
      sql(`delete from public.payroll_exports where id = '${mine}'`);
    }
  }
});
