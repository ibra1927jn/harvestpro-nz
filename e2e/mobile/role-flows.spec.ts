/**
 * Los 16 flujos entre roles (docs/audits/2026-10-23-wiring/live-app-audit.md), con las dos, tres o
 * cuatro personas de cada uno a la vez y la app abierta: lo que hace una tiene que verlo la otra sin
 * recargar. El campo va en móviles y la oficina en el ordenador.
 *
 * Todo pasa en una empresa de prueba aparte (support/company.ts): aquí se cierra el día, se cambian
 * precios y se aprueban hojas. Cada comprobación es suelta (`expect.soft`): si un flujo falla a
 * medias, el informe dice qué parte, y cada una lleva apuntado cómo llegó y en cuántos segundos.
 */
import { devices, type Browser, type Locator, type Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { PASSWORD, loginAs, mainNav, notice, waitForAppIdle, type RoleKey } from './helpers';
import { bucketCount } from './db';
import { scanBucketManually, waitForBuckets } from './support/scan';
import { NZ_TODAY, addPerson, addShift, createCompany, lit, removeCompany, sql, type Company, type Person } from './support/company';

/** Realtime + 2 s de agrupado + la recarga */
const LIVE_MS = 20_000;
/** Nómina y las hojas de horas se vuelven a pedir como mucho una vez por minuto */
const HOURS_MS = 80_000;

const PHONE = new Set<RoleKey>(['runner', 'lead', 'qc']);

let company: Company;
const open = new Map<RoleKey, Page>();

test.describe.configure({ timeout: 420_000 });

test.beforeAll(async ({ browserName: _ }, info) => {
  if (info.project.name !== 'desktop') return;
  company = await createCompany();
});

test.beforeEach(async ({ browserName: _ }, info) => {
  test.skip(info.project.name !== 'desktop', 'the office is on a computer; the field roles open their own phones');
});

test.afterAll(async () => {
  for (const page of open.values()) await page.context().close();
  open.clear();
  if (company) removeCompany(company);
});

// ── Pantallas abiertas ────────────────────────────────────────────

async function refresh(page: Page): Promise<void> {
  await page.reload();
  await waitForAppIdle(page);
}

async function goTo(page: Page, tab: string): Promise<void> {
  await mainNav(page).getByRole('button', { name: new RegExp(`^${tab}`) }).first().click();
  // En la del manager, las hojas de horas son la segunda mitad de la pantalla
  const sheets = page.locator('main').getByRole('button', { name: 'Timesheets', exact: true });
  if (tab === 'Timesheets' && page === open.get('manager')) await sheets.click();
}

/** La pantalla de ese rol: entra una vez y sigue abierta para los demás flujos */
async function screenOf(browser: Browser, role: RoleKey, tab: string): Promise<Page> {
  let page = open.get(role);
  if (page) {
    // La gente de este flujo se dio de alta después de abrirla
    await refresh(page);
  } else {
    const context = await browser.newContext(PHONE.has(role) ? { ...devices['Pixel 7'] } : {});
    page = await context.newPage();
    // «¿Seguro?»: que sí. Lo que pregunta cada pantalla lo miran sus propias pruebas
    page.on('dialog', dialog => void dialog.accept());
    open.set(role, page);
    await loginAs(page, role, company.accounts[role].email);
  }
  await goTo(page, tab);
  return page;
}

async function screens<K extends RoleKey>(browser: Browser, tabs: Record<K, string>): Promise<Record<K, Page>> {
  const entries = Object.entries(tabs) as [K, string][];
  const pages = await Promise.all(entries.map(([role, tab]) => screenOf(browser, role, tab)));
  return Object.fromEntries(entries.map(([role], i) => [role, pages[i]])) as Record<K, Page>;
}

// ── Lo que ve la otra persona ─────────────────────────────────────

type Arrival = 'live' | 'after changing tab' | 'after reloading' | 'never';

/**
 * Lo que hoy no llega solo (docs/audits/2026-12-25-lista-de-arreglos.md, «Encontrado y sin arreglar»).
 * Al arreglar uno su prueba falla, para que se quite de aquí; si deja de llegar del todo, también.
 */
const NOT_LIVE_YET = new Set([
  'team leader, Chat: the first message of a new conversation',
  'team leader, Roll Call: on leave',
  'manager, Teams: on leave',
  'HR, Employees: terminated',
  'manager, Teams: the new name',
]);

/**
 * Lo que hizo uno llega a la pantalla del otro sin que toque nada. Si no llega, se cambia de
 * pestaña y se recarga, para saber qué hace falta y si al menos quedó guardado.
 */
async function arrives(
  page: Page,
  what: string,
  tab: string,
  seen: (timeout: number) => Promise<unknown>,
  within = LIVE_MS
): Promise<void> {
  const seenNow = (timeout: number) => seen(timeout).then(() => true, () => false);
  const started = Date.now();
  let arrival: Arrival = 'live';
  if (!(await seenNow(within))) {
    await mainNav(page).getByRole('button').filter({ hasNotText: new RegExp(`${tab}`) }).first().click();
    await page.waitForTimeout(1_000);
    await goTo(page, tab);
    arrival = 'after changing tab';
    if (!(await seenNow(6_000))) {
      await refresh(page);
      await goTo(page, tab);
      arrival = (await seenNow(10_000)) ? 'after reloading' : 'never';
    }
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  test.info().annotations.push({ type: arrival, description: `${what} (${seconds} s)` });
  if (NOT_LIVE_YET.has(what)) expect.soft(arrival, `${what}: known, it needs a reload or another tab`).toMatch(/^after/);
  else expect.soft(arrival, what).toBe('live');
}

/** Lo que ninguna pantalla enseña: se apunta, no es un fallo de esta prueba */
const gap = (what: string) => test.info().annotations.push({ type: 'no screen', description: what });

/** Volver a la pestaña del navegador: las pantallas de horas se ponen al día */
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

const bell = (page: Page) => page.getByRole('button', { name: /^Notifications/ }).filter({ visible: true }).first();

/** El número de la campana (0 si no hay) */
async function unread(page: Page): Promise<number> {
  const label = (await bell(page).getAttribute('aria-label')) ?? '';
  const badge = (await bell(page).innerText()).replace(/notifications(_active)?/i, '');
  return Number(/(\d+)/.exec(`${label} ${badge}`)?.[1] ?? 0);
}

const moreUnreadThan = (page: Page, before: number) => (timeout: number) =>
  expect.poll(() => unread(page), { timeout }).toBeGreaterThan(before);

const named = (person: Person) => new RegExp(person.name);
const rowOf = (page: Page, person: Person) => page.getByRole('row', { name: named(person) });

/** Hojas de nómina de esa gente: nómina ve toda la empresa, también el huerto de la demo */
async function findSheets(payroll: Page, name: string): Promise<(person: Person) => Locator> {
  await payroll.getByLabel('Search by name...').fill(name);
  return person => payroll.getByTestId(/^ts-row-/).filter({ hasText: person.name });
}

/** Cubetas ya recogidas hoy, sin pasar por el escáner */
function addBuckets(person: Person, n: number, row: number | null = null): void {
  sql(
    `insert into public.bucket_records (picker_id, orchard_id, season_id, scanned_by, scanned_at, row_number, quality_grade)
     select ${lit(person.id)}, ${lit(company.orchardId)}, ${lit(company.seasonId)}, ${lit(company.accounts.runner.id)},
            greatest(now() - (i || ' minutes')::interval, (${NZ_TODAY})::timestamp at time zone 'Pacific/Auckland' + interval '2 minutes'),
            ${row ?? 'null'}, 'A'
     from generate_series(1, ${n}) i`
  );
}

/** «14:05» tal como lo escriben las hojas de nómina, en 24 o en 12 horas */
function nzClockPattern(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const twelve = `0?${h % 12 || 12}:${String(m).padStart(2, '0')}\\s*(am|pm)?`;
  return `(${hhmm}|${twelve})`;
}

// ── Los flujos ────────────────────────────────────────────────────

test('1. the runner scans a bucket: the team leader, the manager and payroll see it', async ({ browser }) => {
  const picker = addPerson(company, 'Flow One');
  addShift(company, picker, 3);
  const { runner, lead, manager, payroll } = await screens(browser, {
    runner: 'Logistics', lead: 'Home', manager: 'Dashboard', payroll: 'Dashboard',
  });
  const produced = manager.locator('main .card-hover', { hasText: 'Production' }).locator('h3');
  const before = Number(await produced.innerText());

  await scanBucketManually(runner, picker.code);
  await waitForBuckets(picker.id, 1);

  await arrives(lead, 'team leader, Home: the bucket of the person', 'Home', timeout =>
    expect(lead.getByRole('button', { name: named(picker) }).first()).toContainText(/(^|\D)1\s*buckets?/i, { timeout }));
  await arrives(manager, 'manager, Dashboard: production', 'Dashboard', timeout =>
    expect(produced).toHaveText(String(before + 1), { timeout }));
  await comeBack(payroll);
  await arrives(payroll, 'payroll, Dashboard: buckets of the week', 'Dashboard', timeout =>
    expect(rowOf(payroll, picker).getByRole('cell').nth(1)).toHaveText('1', { timeout }), HOURS_MS);
});

test('2. the team leader records who comes and goes: the manager and payroll see it', async ({ browser }) => {
  const picker = addPerson(company, 'Flow Two');
  const { lead, manager, payroll } = await screens(browser, { lead: 'Roll Call', manager: 'Teams', payroll: 'Timesheets' });
  const presence = manager.getByTestId(`presence-${picker.id}`);
  await expect(presence).toHaveAttribute('data-presence', 'not_in');
  const sheetOf = await findSheets(payroll, picker.name);

  await lead.getByRole('button', { name: `Check in ${picker.name}` }).click();
  await arrives(manager, 'manager, Teams: clocked in', 'Teams', timeout =>
    expect(presence).toHaveAttribute('data-presence', 'on_shift', { timeout }));
  await comeBack(payroll);
  await arrives(payroll, 'payroll, Timesheets: shift without check-out', 'Timesheets', async timeout => {
    if ((await payroll.getByLabel('Search by name...').inputValue()) === '') await findSheets(payroll, picker.name);
    await expect(sheetOf(picker)).toContainText(/→ Active/i, { timeout });
  }, HOURS_MS);

  await lead.getByRole('button', { name: `Check out ${picker.name}` }).click();
  await arrives(manager, 'manager, Teams: left', 'Teams', timeout =>
    expect(presence).toHaveAttribute('data-presence', 'left', { timeout }));
  await comeBack(payroll);
  await arrives(payroll, 'payroll, Timesheets: the shift can be approved', 'Timesheets', async timeout => {
    if ((await payroll.getByLabel('Search by name...').inputValue()) === '') await findSheets(payroll, picker.name);
    await expect(sheetOf(picker).getByRole('button', { name: 'Approve' })).toBeEnabled({ timeout });
  }, HOURS_MS);
  gap('HR has no screen with who is clocked in today');
});

test('3. the team leader corrects an approved timesheet: payroll reviews it again and the audit log says who did it', async ({ browser }) => {
  const picker = addPerson(company, 'Flow Three');
  const shift = addShift(company, picker, 5, 1);
  sql(`update public.daily_attendance set verified_by = ${lit(company.accounts.payroll.id)}, verified_at = now() where id = ${lit(shift)}`);
  const { lead, payroll, admin } = await screens(browser, { lead: 'Timesheet', payroll: 'Timesheets', admin: 'Audit Log' });
  const sheetOf = await findSheets(payroll, picker.name);
  await expect(sheetOf(picker), 'approved: nothing to review').toHaveCount(0);

  const [leftAt] = sql(
    `select to_char((check_out - interval '20 minutes') at time zone 'Pacific/Auckland', 'HH24:MI') from public.daily_attendance where id = ${lit(shift)}`
  );
  await lead.getByRole('button', { name: `Edit ${picker.name}'s timesheet` }).click();
  await lead.getByLabel('Check-out time').fill(leftAt);
  await lead.getByPlaceholder('Reason for correction *').fill('Left twenty minutes earlier');
  await lead.getByRole('button', { name: 'Save correction' }).click();
  await expect(rowOf(lead, picker)).toContainText('Corrected');

  await comeBack(payroll);
  await arrives(payroll, 'payroll, Timesheets: to be reviewed again, with the new time', 'Timesheets', async timeout => {
    if ((await payroll.getByLabel('Search by name...').inputValue()) === '') await findSheets(payroll, picker.name);
    await expect(sheetOf(picker)).toContainText(new RegExp(`→ ${nzClockPattern(leftAt)}`), { timeout });
  }, HOURS_MS);

  await admin.getByRole('button', { name: 'Refresh' }).click();
  await expect
    .soft(admin.getByRole('row', { name: new RegExp(`${company.accounts.lead.email}.*Attendance`) }).first(), 'admin, Audit Log: the correction and its author')
    .toBeVisible({ timeout: LIVE_MS });
});

test('4. payroll approves and rejects timesheets: the team leader and the manager see it', async ({ browser }) => {
  const [approved, rejected, rest, last] = ['Flow Four Approved', 'Flow Four Rejected', 'Flow Four Rest', 'Flow Four Last'].map(n => addPerson(company, n));
  for (const person of [approved, rejected, rest, last]) addShift(company, person, 5, 1);
  const { payroll, lead, manager } = await screens(browser, { payroll: 'Timesheets', lead: 'Timesheet', manager: 'Timesheets' });
  const sheetOf = await findSheets(payroll, 'Flow Four');

  await sheetOf(approved).getByRole('button', { name: 'Approve' }).click();
  await expect(notice(payroll, `Timesheet approved for ${approved.name}`)).toBeVisible();
  await sheetOf(rejected).getByRole('button', { name: 'Reject' }).click();
  await payroll.getByLabel('Reason for rejection').fill('Wrong finish time');
  await sheetOf(rejected).getByRole('button', { name: 'Reject' }).click();
  await expect(notice(payroll, `Timesheet rejected for ${rejected.name}`)).toBeVisible();
  await payroll.getByRole('button', { name: /^Approve all \(2\)/ }).click();
  await expect(notice(payroll, 'Timesheets approved: 2')).toBeVisible();

  for (const [page, who, tab] of [[lead, 'team leader, Timesheet', 'Timesheet'], [manager, 'manager, Timesheets', 'Timesheets']] as const) {
    await comeBack(page);
    await arrives(page, `${who}: approved`, tab, timeout => expect(rowOf(page, approved)).toContainText('Approved by payroll', { timeout }), HOURS_MS);
    await arrives(page, `${who}: rejected, with the reason`, tab, timeout => expect(rowOf(page, rejected)).toContainText('Rejected: Wrong finish time', { timeout }), HOURS_MS);
    await arrives(page, `${who}: approved with «Approve all»`, tab, timeout => expect(rowOf(page, rest)).toContainText('Approved by payroll', { timeout }), HOURS_MS);
  }
});

test('5. quality control fails a picker: the team leader and the manager are told', async ({ browser }) => {
  const picker = addPerson(company, 'Flow Five');
  addShift(company, picker, 3);
  const { qc, lead, manager } = await screens(browser, { qc: 'Inspect', lead: 'Home', manager: 'Dashboard' });
  const [leadBefore, managerBefore] = [await unread(lead), await unread(manager)];

  await qc.getByLabel('Search pickers').fill(picker.name);
  await qc.getByRole('button', { name: named(picker) }).first().click();
  await qc.getByRole('group', { name: 'Ladder use' }).getByRole('button', { name: 'Bad' }).click();
  await qc.locator('[data-grade="reject"]').click();
  await expect.poll(() => sql(`select count(*) from public.qc_inspections where picker_id = ${lit(picker.id)}`)[0]).toBe('1');

  await arrives(lead, 'team leader, Home: quality of the day', 'Home', timeout =>
    expect(lead.getByTestId('tl-quality-today')).toContainText(picker.name, { timeout }));
  await arrives(lead, 'team leader: the bell', 'Home', moreUnreadThan(lead, leadBefore));
  await arrives(manager, 'manager: the bell', 'Dashboard', moreUnreadThan(manager, managerBefore));
  await bell(manager).click();
  await expect.soft(manager.getByText(`Quality alert: ${picker.name}`), 'manager: what the alert says').toBeVisible();
});

test('6. the runner asks for a pickup: logistics sends a vehicle and the runner follows it', async ({ browser }) => {
  const vehicle = `E2E Tractor ${company.run}`;
  const [vehicleId] = sql(
    `insert into public.fleet_vehicles (orchard_id, name, driver_name, zone) values (${lit(company.orchardId)}, ${lit(vehicle)}, 'E2E Driver', 'E2E') returning id`
  );
  sql(
    `insert into public.bins (orchard_id, bin_code, status) values (${lit(company.orchardId)}, 'E2E-F6A', 'full'), (${lit(company.orchardId)}, 'E2E-F6B', 'full')`
  );
  const { runner, logistics, manager } = await screens(browser, { runner: 'Warehouse', logistics: 'Requests', manager: 'Logistics' });
  await runner.getByRole('button', { name: 'Request Transport' }).click();

  const waiting = (page: Page) => page.locator('div.group').filter({ has: page.getByRole('button', { name: 'Assign Vehicle' }) });
  await arrives(logistics, 'logistics, Requests: the request', 'Requests', timeout => expect(waiting(logistics).first()).toBeVisible({ timeout }));
  await arrives(manager, 'manager, Logistics: the request', 'Logistics', timeout => expect(waiting(manager).first()).toBeVisible({ timeout }));

  await waiting(logistics).first().getByRole('button', { name: 'Assign Vehicle' }).click();
  await logistics.getByLabel('Select vehicle').selectOption(vehicleId);
  await logistics.getByRole('button', { name: 'Confirm' }).click();
  const mine = runner.getByTestId('my-request').first();
  await arrives(runner, 'runner, Warehouse: vehicle assigned', 'Warehouse', timeout => expect(mine).toContainText('Assigned', { timeout }));

  await logistics.locator('div.group', { hasText: `Assigned to ${vehicle}` }).getByRole('button', { name: /Mark Completed/ }).click();
  // Las terminadas salen de «mis solicitudes»
  await arrives(runner, 'runner, Warehouse: finished', 'Warehouse', timeout => expect(mine).toHaveCount(0, { timeout }));
});

test('7. the manager sends a broadcast: the phones get it, and only the chosen roles', async ({ browser }) => {
  const { manager, lead, runner, qc } = await screens(browser, { manager: 'Dashboard', lead: 'Home', runner: 'Logistics', qc: 'Inspect' });
  const phones = [[lead, 'team leader', 'Home'], [runner, 'runner', 'Logistics'], [qc, 'quality control', 'Inspect']] as const;
  const before = await Promise.all(phones.map(([page]) => unread(page)));
  const send = async (title: string, audience?: string) => {
    await manager.getByRole('button', { name: 'Broadcast' }).click();
    const dialog = manager.getByRole('dialog', { name: 'Broadcast message' });
    await dialog.getByPlaceholder('e.g. Weather Alert').fill(title);
    await dialog.getByPlaceholder('Type your message here...').fill('Rain in one hour');
    if (audience) await dialog.getByRole('button', { name: audience }).or(dialog.getByRole('checkbox', { name: audience })).first().click();
    await dialog.getByRole('button', { name: 'Send Broadcast' }).click();
    await expect(dialog).toHaveCount(0);
  };

  const everyone = `E2E everyone ${company.run}`;
  await send(everyone);
  for (const [i, [page, who, tab]] of phones.entries()) {
    await arrives(page, `${who}: the bell`, tab, moreUnreadThan(page, before[i]));
    await bell(page).click();
    await expect.soft(page.getByText(everyone).filter({ visible: true }).first(), `${who}: the message`).toBeVisible();
  }

  const onlyQc = `E2E only quality ${company.run}`;
  const seenByQc = await unread(qc);
  await send(onlyQc, 'QC');
  await arrives(qc, 'quality control: a message only for them', 'Inspect', moreUnreadThan(qc, seenByQc));
  await expect.soft(qc.getByText(onlyQc).filter({ visible: true }).first(), 'quality control: the message').toBeVisible();
  await refresh(runner);
  await bell(runner).click();
  await expect.soft(runner.getByText(onlyQc), 'runner: a message for others').toHaveCount(0);
});

test('8. the manager and the team leader write to each other', async ({ browser }) => {
  const { manager, lead } = await screens(browser, { manager: 'Messaging', lead: 'Chat' });
  const write = async (page: Page, text: string) => {
    await page.getByPlaceholder('Type a message...').fill(text);
    await page.getByRole('button', { name: 'Send message' }).click();
  };
  const body = (page: Page, text: string) => page.getByTestId('chat-msg-body').filter({ hasText: text });

  await manager.getByRole('button', { name: 'New Chat' }).first().click();
  const dialog = manager.getByRole('dialog', { name: 'New Chat' });
  await dialog.getByPlaceholder('Search people...').fill(company.accounts.lead.name);
  await dialog.getByRole('button', { name: new RegExp(company.accounts.lead.name) }).click();
  await write(manager, 'Can you move to row 7?');

  /** El mensaje, abriendo la conversación si no está abierta */
  const reads = (page: Page, from: string, text: string) => async (timeout: number) => {
    if (!(await page.getByPlaceholder('Type a message...').isVisible())) {
      const conversation = page.getByText(from).filter({ visible: true }).first();
      await expect(conversation).toBeVisible({ timeout });
      await conversation.click();
    }
    await expect(body(page, text)).toBeVisible({ timeout });
  };
  const { manager: boss, lead: leader } = company.accounts;
  await arrives(lead, 'team leader, Chat: the first message of a new conversation', 'Chat', reads(lead, boss.name, 'Can you move to row 7?'));
  await write(lead, 'On our way');
  await arrives(manager, 'manager, Messaging: the answer', 'Messaging', reads(manager, leader.name, 'On our way'));
  await write(manager, 'Thanks');
  await arrives(lead, 'team leader, Chat: another message in it', 'Chat', reads(lead, boss.name, 'Thanks'));
});

test('9. HR records a leave: HR, the team leader and the manager see who is away', async ({ browser }) => {
  const picker = addPerson(company, 'Flow Nine');
  const { hr, lead, manager } = await screens(browser, { hr: 'Calendar', lead: 'Roll Call', manager: 'Teams' });
  await expect(lead.getByTestId(`roll-${picker.id}`)).toBeVisible();

  await hr.getByRole('button', { name: 'New leave' }).click();
  const form = hr.getByTestId('new-leave-modal');
  await form.getByPlaceholder('Search by name…').fill(picker.name);
  await form.getByTestId('person-results').getByRole('button', { name: named(picker) }).click();
  await form.getByLabel('Type').selectOption('sick');
  await form.getByLabel('Register as already approved').check();
  await form.getByRole('button', { name: 'Save leave' }).click();
  await expect(notice(hr, `Leave saved for ${picker.name}`)).toBeVisible();

  await goTo(hr, 'Employees');
  await arrives(hr, 'HR, Employees: on leave', 'Employees', async timeout => {
    await hr.getByPlaceholder(/search/i).first().fill(picker.name);
    await expect(hr.getByTestId(`derived-status-${picker.id}`)).toHaveText('On leave', { timeout });
  });
  await arrives(lead, 'team leader, Roll Call: on leave', 'Roll Call', timeout =>
    expect(lead.getByTestId(`on-leave-${picker.id}`)).toContainText('On leave', { timeout }));
  await arrives(manager, 'manager, Teams: on leave', 'Teams', timeout =>
    expect(manager.getByTestId(`presence-${picker.id}`)).toHaveAttribute('data-presence', 'on_leave', { timeout }));
});

test('10. HR raises an hourly rate: payroll pays the new one', async ({ browser }) => {
  const picker = addPerson(company, 'Flow Ten');
  addShift(company, picker, 4, 1);
  sql(
    `insert into public.contracts (employee_id, orchard_id, type, status, start_date, end_date, hourly_rate)
     values (${lit(picker.id)}, ${lit(company.orchardId)}, 'seasonal', 'active', ${NZ_TODAY} - 10, ${NZ_TODAY} + 60, 25)`
  );
  const { hr, payroll } = await screens(browser, { hr: 'Contracts', payroll: 'Dashboard' });
  const total = rowOf(payroll, picker).getByRole('cell').nth(5);
  const dollars = async () => Number((await total.innerText()).replace(/[^\d.]/g, ''));
  await expect(total).toBeVisible();
  const before = await dollars();

  await hr.getByPlaceholder(/search/i).first().fill(picker.name);
  await hr.getByRole('button', { name: /\$\s*25/ }).first().click();
  await hr.locator('input[inputmode="decimal"], input[type="number"]').filter({ visible: true }).first().fill('40');
  await hr.keyboard.press('Enter');
  await expect.poll(() => sql(`select hourly_rate from public.contracts where employee_id = ${lit(picker.id)}`)[0]).toMatch(/^40/);

  // Sin cubetas, todo lo que cobra son horas: 40 / 25 = 1,6 veces (también en un festivo)
  await comeBack(payroll);
  await arrives(payroll, 'payroll, Dashboard: paid at the new rate', 'Dashboard', timeout =>
    expect.poll(async () => Math.round(((await dollars()) / before) * 10) / 10, { timeout }).toBe(1.6), HOURS_MS);
});

test('11. the manager changes the price of a bucket: the field and payroll have it, and past days keep theirs', async ({ browser }) => {
  const picker = addPerson(company, 'Flow Eleven');
  addShift(company, picker, 1);
  addBuckets(picker, 10);
  const { manager, lead, runner, payroll } = await screens(browser, {
    manager: 'Settings', lead: 'Home', runner: 'Logistics', payroll: 'Dashboard',
  });
  const piece = rowOf(payroll, picker).getByRole('cell').nth(3);
  await expect(piece).toHaveText('$65');

  const line = (variety: string) => manager.getByTestId(`piece-rate-${variety}`);
  for (const [variety, price] of [['general', '7.20'], ['Envy', '9.10']] as const) {
    await line(variety).getByRole('textbox').fill(price);
    await line(variety).getByRole('button', { name: 'Save' }).click();
    await expect(line(variety)).toContainText(`$${price}`);
  }
  await expect.soft(line('general'), 'manager, Settings: yesterday keeps its price').toContainText('yesterday $6.50');

  await arrives(lead, 'team leader, Home: price of today', 'Home', timeout =>
    expect(lead.getByTestId('tl-price-today')).toContainText('$7.20', { timeout }));
  await arrives(runner, 'runner, Logistics: price of today', 'Logistics', timeout =>
    expect(runner.getByTestId('runner-price-today')).toContainText('$7.20', { timeout }));
  await comeBack(payroll);
  await arrives(payroll, 'payroll, Dashboard: the buckets of today at the new price', 'Dashboard', timeout =>
    expect(piece).toHaveText('$72', { timeout }), HOURS_MS);
});

test('12. the manager gives a row to a team: its leader sees it, and not as theirs the row of another', async ({ browser }) => {
  addPerson(company, 'Flow Twelve');
  addPerson(company, 'Flow Twelve Other', 'otherLead');
  const { manager, lead } = await screens(browser, { manager: 'Orchard Map', lead: 'Map' });
  const assign = async (row: number, leaderId: string) => {
    await manager.getByRole('button', { name: 'List' }).click();
    await manager.getByTestId(`row-${row}`).click();
    const dialog = manager.getByRole('dialog').first();
    await dialog.getByLabel('Assign team leader to row').selectOption(leaderId);
    await dialog.getByRole('button', { name: 'Confirm Assignment' }).click();
    await expect(manager.getByRole('dialog')).toHaveCount(0);
  };
  await assign(3, company.accounts.lead.id);
  await assign(8, company.accounts.otherLead.id);

  const openBlock = async () => {
    const block = lead.getByRole('button', { name: /E2E Block/ }).first();
    if (await block.isVisible()) await block.click();
  };
  const row = (n: number) => lead.locator('button[data-team], button.row-card-bg').filter({ hasText: new RegExp(`R${n}(?!\\d)`) }).first();
  await arrives(lead, 'team leader, Map: my row', 'Map', async timeout => {
    await openBlock();
    await expect(row(3)).toHaveAttribute('data-team', 'mine', { timeout });
  });
  await arrives(lead, 'team leader, Map: the row of another team', 'Map', async timeout => {
    await openBlock();
    await expect(row(8)).toHaveAttribute('data-team', 'other', { timeout });
  });
});

test('13. an admin closes an account: that person cannot get in, and HR sees it', async ({ browser }) => {
  const leaver = company.accounts.leaver;
  const { admin, hr } = await screens(browser, { admin: 'Users', hr: 'Employees' });
  await admin.getByLabel('Search users').fill(leaver.email);
  await admin.getByRole('button', { name: `Deactivate ${leaver.name}` }).click();
  await expect.poll(() => sql(`select is_active from public.users where id = ${lit(leaver.id)}`)[0]).toBe('f');

  const context = await browser.newContext({ ...devices['Pixel 7'] });
  try {
    const phone = await context.newPage();
    await phone.goto('/login');
    await phone.locator('input[type="email"]').fill(leaver.email);
    await phone.locator('input[type="password"]').fill(PASSWORD);
    await phone.locator('button[type="submit"]').click();
    await expect.soft(phone.getByText(/This account has been closed/), 'the person: told why').toBeVisible({ timeout: LIVE_MS });
    await phone.waitForTimeout(2_000);
    expect.soft(phone.url(), 'the person: does not get in').toMatch(/\/login/);
  } finally {
    await context.close();
  }

  await arrives(hr, 'HR, Employees: terminated', 'Employees', async timeout => {
    await hr.getByPlaceholder(/search/i).first().fill(leaver.name);
    await expect(hr.getByTestId(`employee-row-${leaver.id}`)).toContainText('Terminated', { timeout });
  });
});

test('14. logistics changes a bin: the runner sees it', async ({ browser }) => {
  sql(`insert into public.bins (orchard_id, bin_code, status) values (${lit(company.orchardId)}, 'E2E-F14', 'empty')`);
  const { logistics, runner } = await screens(browser, { logistics: 'Bin Inventory', runner: 'Warehouse' });
  const chip = runner.getByTestId('zone-card').locator('li', { hasText: 'E2E-F14' });
  await expect(chip).toContainText('Empty');
  const full = runner.locator('main, body').getByText('Full Cherry Bins', { exact: true }).first().locator('xpath=preceding-sibling::p');
  const before = Number(await full.innerText());

  await logistics.getByLabel('Status of bin E2E-F14').selectOption('full');
  await arrives(runner, 'runner, Warehouse: one more full bin', 'Warehouse', timeout => expect(full).toHaveText(String(before + 1), { timeout }));
  // La lista por zonas se vuelve a leer una vez por minuto
  await arrives(runner, 'runner, Warehouse: that bin is full', 'Warehouse', timeout => expect(chip).toContainText('Full', { timeout }), HOURS_MS);
});

test('15. the team leader changes their name: the manager sees the new one', async ({ browser }) => {
  const { lead, manager } = await screens(browser, { lead: 'Home', manager: 'Teams' });
  const renamed = `E2E Renamed ${company.run}`;
  await lead.getByRole('button', { name: /my account/i }).filter({ visible: true }).first().click();
  await lead.getByLabel('Display name').fill(renamed);
  await lead.getByLabel('Display name').locator('xpath=ancestor::form').getByRole('button', { name: 'Save' }).click();
  await expect(notice(lead, 'Details saved')).toBeVisible();

  await arrives(manager, 'manager, Teams: the new name', 'Teams', timeout =>
    expect(manager.getByRole('button', { name: new RegExp(renamed) }).first()).toBeVisible({ timeout }));
});

// El último: después de cerrar el día ya no se puede apuntar nada de hoy
test('16. the manager closes the day: the field is told and nothing else goes in', async ({ browser }) => {
  const picker = addPerson(company, 'Flow Sixteen');
  addShift(company, picker, 4);
  const late = addPerson(company, 'Flow Sixteen Late');
  sql(`update public.daily_attendance set check_out = now() where orchard_id = ${lit(company.orchardId)} and check_out is null`);
  const { manager, lead, runner } = await screens(browser, { manager: 'Settings', lead: 'Home', runner: 'Logistics' });

  await manager.getByRole('button', { name: /End & Lock Day/ }).click();
  await manager.getByRole('dialog').getByRole('button', { name: /Confirm Closure/ }).click();
  await expect(manager.getByTestId('day-closed-status')).toBeVisible();

  await arrives(lead, 'team leader: the day is closed', 'Home', timeout => expect(lead.getByTestId('day-closed-banner')).toBeVisible({ timeout }));
  await arrives(runner, 'runner: the day is closed', 'Logistics', timeout => expect(runner.getByTestId('day-closed-banner')).toBeVisible({ timeout }));

  await runner.getByRole('button', { name: /Scan Sticker/i }).click();
  const blocked = notice(runner, 'The day is closed: this bucket was not recorded').first();
  if (!(await blocked.isVisible())) {
    await runner.getByRole('button', { name: /Enter code manually/i }).click();
    await runner.getByRole('textbox', { name: 'Enter bucket code' }).fill(picker.code);
    await runner.getByRole('button', { name: 'Submit Code' }).click();
  }
  await expect.soft(blocked, 'runner: the bucket is refused').toBeVisible();
  expect.soft(bucketCount(picker.id), 'no bucket recorded').toBe(0);

  await goTo(lead, 'Roll Call');
  const checkIn = lead.getByRole('button', { name: `Check in ${late.name}` });
  if (await checkIn.isEnabled()) await checkIn.click();
  await lead.waitForTimeout(3_000);
  expect.soft(sql(`select count(*) from public.daily_attendance where picker_id = ${lit(late.id)}`)[0], 'no shift recorded').toBe('0');
  await expect.soft(lead.getByTestId(`roll-${late.id}`), 'team leader: not shown as clocked in').toContainText('Not checked in');
});
