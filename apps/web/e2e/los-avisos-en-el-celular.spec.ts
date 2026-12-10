import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Los cuatro canales y sus controles caben en la pantalla de avisos móvil.
 */
const auth = JSON.parse(readFileSync(join(__dirname, '.auth.json'), 'utf8'));

test('los avisos a 390 px: los cuatro canales con nombre y sin scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((a) => {
    localStorage.setItem('iaxti-tenant', a.campaignTenantId);
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      access_token: a.accessToken, token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'e2e',
      user: { id: a.userId, aud: 'authenticated', email: 'supervisora@e2e.cl' },
    }));
  }, auth);
  await page.goto('/ajustes/notificaciones');
  const tabla = page.getByRole('table', { name: 'Preferencias por tipo de aviso y canal' });
  for (const nombre of ['Aviso', 'Correo', 'Celular', 'WhatsApp']) {
    await expect(tabla.getByRole('columnheader', { name: nombre, exact: true })).toBeVisible();
    const casilla = tabla.getByRole('checkbox', { name: `${nombre} para Calidad del número de WhatsApp`, exact: true });
    await expect(casilla).toBeVisible();
    const caja = await casilla.boundingBox();
    expect(caja).not.toBeNull();
    expect(caja!.x + caja!.width).toBeLessThanOrEqual(390);
  }
  expect(await tabla.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(tabla.getByRole('columnheader', { name: 'Campana', exact: true })).toHaveCount(0);
});
