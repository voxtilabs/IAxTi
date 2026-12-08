import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CitaDto } from '../lib/api';
import { comoAdmin } from './como-admin';

const auth = JSON.parse(readFileSync(join(__dirname, '.auth.json'), 'utf8'));
const contactoId = '00000000-0000-4000-8000-000000000101';
const visita = 'Visita por instalación y revisión de detalles para la sede de la cordillera';
const base: CitaDto = {
  id: '00000000-0000-4000-8000-000000000102',
  contactId: contactoId,
  ownerId: contactoId,
  title: visita,
  startsAt: '2026-12-08T14:00:00Z',
  endsAt: '2026-12-08T14:45:00Z',
  status: 'confirmed',
  cancelReason: null,
  googleEventId: null,
  googleSyncError: null,
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript((auth) => {
    localStorage.setItem('pulso-mode', 'noche');
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      access_token: auth.accessToken, token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'e2e',
      user: { id: auth.userId, aud: 'authenticated', email: 'agenda@e2e.cl' },
    }));
  }, auth);
  await comoAdmin(page, auth);
  await page.route('**/v1/agenda/huecos?*', (route) => route.fulfill({ json: [] }));
});

function comprobarAncho(page: Page) {
  return expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const width of [1064, 360]) {
  test(`Agenda a ${width} px deja las citas y su menú accesibles`, async ({ page }) => {
    await page.setViewportSize({ width, height: 726 });
    const citas: CitaDto[] = [
      base,
      {
        ...base,
        id: '00000000-0000-4000-8000-000000000103',
        title: 'Cita cancelada de muestra',
        status: 'cancelled',
        cancelReason: 'El contacto pidió otra fecha para la visita.',
        googleSyncError: 'Google Calendar no pudo sincronizar la cita.',
      },
    ];
    const escrituras: string[] = [];
    await page.route(/\/v1\/agenda(?:[/?]|$)/, async (route) => {
      const solicitud = route.request();
      const { pathname } = new URL(solicitud.url());
      if (!['GET', 'HEAD', 'OPTIONS'].includes(solicitud.method())) {
        escrituras.push(solicitud.method());
        await route.abort();
        return;
      }
      if (pathname === '/v1/agenda') await route.fulfill({ json: citas });
      else if (pathname === '/v1/agenda/huecos') await route.fulfill({ json: [] });
      else await route.fallback();
    });

    await page.goto('/agenda?origen=revision');
    const pestañaCitas = page.getByRole('tab', { name: 'Citas', exact: true });
    await expect(pestañaCitas).toHaveAttribute('aria-selected', 'true');
    const reservar = page.getByRole('button', { name: 'Dar una hora', exact: true });
    const cita = page.getByRole('link', { name: visita, exact: true });
    await expect(reservar).toBeInViewport();
    await expect(cita).toHaveAttribute('href', `/contactos/${contactoId}`);
    await expect(cita).toBeInViewport();
    await expect(page.getByRole('region', { name: 'Google Calendar', exact: true })).toBeHidden();

    const fila = page.getByRole('row').filter({ has: cita });
    const acciones = fila.getByRole('button', { name: 'Acciones de cita', exact: true });
    await acciones.press('Enter');
    const menu = page.getByRole('menu');
    for (const etiqueta of ['Mover', 'Vino', 'No llegó', 'Cancelar']) {
      await expect(menu.getByRole('menuitem', { name: etiqueta, exact: true })).toBeVisible();
    }
    await menu.getByRole('menuitem', { name: 'Mover', exact: true }).press('Enter');
    const mover = page.getByRole('dialog', { name: 'Mover esta hora', exact: true });
    await expect(mover.getByLabel('Nueva hora de la cita')).not.toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(mover).toBeHidden();
    await expect(acciones).toBeFocused();

    await acciones.press('Enter');
    await menu.getByRole('menuitem', { name: 'Cancelar', exact: true }).press('Enter');
    const cancelar = page.getByRole('dialog', { name: 'Cancelar esta hora', exact: true });
    await expect(cancelar.getByLabel('Motivo de la cancelación')).toBeVisible();
    await cancelar.getByRole('button', { name: 'Volver', exact: true }).click();
    await expect(cancelar).toBeHidden();
    await expect(acciones).toBeFocused();

    const terminal = page.getByRole('row').filter({ hasText: 'Cita cancelada de muestra' });
    await expect(terminal).toContainText('El contacto pidió otra fecha para la visita.');
    await expect(terminal).toContainText('Google Calendar no pudo sincronizar la cita.');
    await expect(terminal.getByRole('button', { name: 'Acciones de cita', exact: true })).toHaveCount(0);
    if (width === 360) {
      const horaConfirmada = await fila.locator('time').nth(1).boundingBox();
      const horaCancelada = await terminal.locator('time').nth(1).boundingBox();
      expect(horaConfirmada).not.toBeNull();
      expect(horaCancelada).not.toBeNull();
      expect(Math.abs(horaConfirmada!.x - horaCancelada!.x)).toBeLessThanOrEqual(1);
    }
    await comprobarAncho(page);

    await page.getByRole('tab', { name: 'Disponibilidad', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Horario de atención', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Google Calendar', exact: true })).toBeVisible();
    await expect(cita).toBeHidden();
    await expect.poll(() => new URL(page.url()).searchParams.get('vista')).toBe('disponibilidad');
    const duracion = page.getByRole('spinbutton', { name: /dura/i }).first();
    await duracion.fill('45');
    await page.getByRole('tab', { name: 'Recordatorios', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Recordatorios de cita', exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Disponibilidad', exact: true }).click();
    await expect(duracion).toHaveValue('45');
    await pestañaCitas.click();
    await expect(cita).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.toString()).toBe('origen=revision');
    expect(escrituras).toEqual([]);
  });
}

test('Agenda distingue error de lectura y lista vacía al reintentar', async ({ page }) => {
  let fallo = true;
  await page.route('**/v1/agenda?*', (route) => fallo
    ? route.fulfill({ status: 503, json: { code: 'AGENDA_NO_DISPONIBLE', message: 'No pudimos cargar estas citas.' } })
    : route.fulfill({ json: [] }));
  await page.goto('/agenda');
  const vacio = page.getByText('Todavía no hay horas agendadas', { exact: true });
  const reintentar = page.getByRole('button', { name: 'Reintentar', exact: true });
  await expect(reintentar).toBeVisible();
  await expect(vacio).toBeHidden();
  fallo = false;
  await reintentar.click();
  await expect(vacio).toBeVisible();
  await expect(reintentar).toBeHidden();
});

test('Agenda espera el permiso al abrir Recordatorios por enlace', async ({ page }) => {
  let liberar!: () => void;
  const espera = new Promise<void>((resolve) => { liberar = resolve; });
  const lecturasDeCitas: string[] = [];
  page.on('request', (solicitud) => {
    const { pathname } = new URL(solicitud.url());
    if (pathname === '/v1/agenda' || pathname === '/v1/agenda/cancelaciones') {
      lecturasDeCitas.push(pathname);
    }
  });
  await page.route('**/v1/arranque', async (route) => {
    await espera;
    await route.fallback();
  });

  try {
    await page.goto('/agenda?vista=recordatorios');
    await expect(page.getByRole('heading', { name: 'Agenda', exact: true })).toBeVisible();
    await expect(page.getByText('Cargando Agenda…', { exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Citas', exact: true })).toBeHidden();
  } finally {
    liberar();
  }

  await expect(page.getByRole('tab', { name: 'Recordatorios', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('region', { name: 'Recordatorios de cita', exact: true })).toBeVisible();
  expect(lecturasDeCitas).toEqual([]);
});
