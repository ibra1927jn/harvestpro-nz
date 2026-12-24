/**
 * Dos personas a la vez, dos móviles: el runner pide una recogida, el manager la
 * ve llegar sola, asigna un vehículo, el runner lo ve, y al completarla el viaje
 * sale en el historial. Nadie recarga la página.
 */
import { test, expect } from './fixtures';
import { devices } from '@playwright/test';
import { sql } from './db';
import { loginAs, mainNav, collectErrors } from './helpers';

/** Realtime + 2 s de agrupado + la recarga */
const LIVE_MS = 20_000;

test('a pickup goes from the runner to the manager and back without reloading', async ({ browser }) => {
  test.setTimeout(180_000);
  const vehicle = `E2E Tractor ${Date.now().toString(36)}`;
  const [startedAt] = sql('select now()');
  const [orchardId] = sql(`select orchard_id from public.users where email = 'manager@harvestpro.nz'`);
  const [vehicleId] = sql(
    `insert into public.fleet_vehicles (orchard_id, name, driver_name, zone)
     values ('${orchardId}', '${vehicle}', 'E2E Driver', 'E2E') returning id`
  );
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ ...devices['Pixel 7'] })));
  try {
    const [manager, runner] = await Promise.all(contexts.map(c => c.newPage()));
    const errs = [collectErrors(manager), collectErrors(runner)];
    await Promise.all([loginAs(manager, 'manager'), loginAs(runner, 'runner')]);

    await mainNav(manager).getByRole('button', { name: 'Logistics' }).click();
    await expect(manager.getByRole('tab', { name: /Requests/ })).toHaveAttribute('aria-selected', 'true');
    await mainNav(runner).getByRole('button', { name: 'Warehouse' }).click();

    // El runner pide; al manager le llega sin tocar nada
    await runner.getByRole('button', { name: 'Request Transport' }).click();
    const card = manager.locator('div.group', { hasText: 'Full bins at the warehouse need a pickup' })
      .filter({ has: manager.getByRole('button', { name: 'Assign Vehicle' }) }).first();
    await expect(card).toBeVisible({ timeout: LIVE_MS });

    // El manager asigna; el runner lo ve
    await card.getByRole('button', { name: 'Assign Vehicle' }).click();
    const select = card.getByLabel('Select vehicle', { exact: false });
    await select.selectOption(vehicleId);
    await manager.getByRole('button', { name: 'Confirm' }).click();
    const assigned = manager.locator('div.group', { hasText: `Assigned to ${vehicle}` });
    await expect(assigned).toBeVisible({ timeout: LIVE_MS });
    await expect(runner.locator('section[aria-labelledby="my-requests-title"]').getByText('Assigned').first())
      .toBeVisible({ timeout: LIVE_MS });

    // Completada: pasa al historial de hoy con el vehículo y quien conduce
    await assigned.getByRole('button', { name: /Mark Completed/ }).click();
    await expect(assigned).toHaveCount(0, { timeout: LIVE_MS });
    await manager.getByRole('tab', { name: /History/ }).click();
    await expect(manager.getByText(vehicle)).toBeVisible({ timeout: LIVE_MS });
    await expect(manager.getByText('E2E Driver')).toBeVisible();

    for (const e of errs) expect(e.errors, e.errors.join('\n')).toEqual([]);
  } finally {
    await Promise.all(contexts.map(c => c.close()));
    sql(
      `delete from public.transport_requests where created_at >= '${startedAt}'
       and (assigned_vehicle = '${vehicleId}' or requested_by = (select id from public.users where email = 'runner@harvestpro.nz'))`
    );
    sql(`delete from public.broadcasts where created_at >= '${startedAt}' and title = 'Pickup needed'`);
    sql(`delete from public.fleet_vehicles where id = '${vehicleId}'`);
  }
});
