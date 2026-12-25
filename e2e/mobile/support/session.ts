/**
 * Entrar y perder la sesión, para las pruebas con más de una persona.
 */
import { expect, type Page } from '@playwright/test';
import { sql } from '../db';
import { PASSWORD, ROLES, waitForAppIdle } from '../helpers';

/** Entra una cuenta sin código de dos pasos desde la pantalla de entrada */
export async function signIn(page: Page, email: string, home: RegExp = ROLES.runner.home): Promise<void> {
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(home, { timeout: 30_000 });
  await waitForAppIdle(page);
}

/** El pase del móvil ha caducado: la próxima vez que lo use tendrá que renovarlo. Devuelve su sesión */
export async function expirePass(page: Page): Promise<string> {
  const token = await page.evaluate(() => {
    const key = `sb-harvestpro-auth-${sessionStorage.getItem('harvestpro_tab_id')}`;
    const session = JSON.parse(localStorage.getItem(key) ?? '{}') as { access_token: string; expires_at: number };
    localStorage.setItem(key, JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) - 60 }));
    return session.access_token;
  });
  return (JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { session_id: string }).session_id;
}

/** Horas en el bolsillo: el servidor ha cerrado esta sesión y el pase del móvil ha caducado */
export async function loseSession(page: Page): Promise<void> {
  const sessionId = await expirePass(page);
  expect(sql(`delete from auth.sessions where id = '${sessionId}' returning id`)[0]).toBe(sessionId);
}
