import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PipelineDto } from '../lib/api';
import { comoAdmin } from './como-admin';

const auth: { accessToken: string; userId: string; tableTenantId: string } =
  JSON.parse(readFileSync(join(__dirname, '.auth.json'), 'utf8'));

const ventas: PipelineDto = {
  id: 'ventas',
  name: 'Ventas',
  stages: [
    { id: 'nuevo', name: 'Nuevo', position: 0, type: 'open', expectedDays: null },
    { id: 'contactado', name: 'Contactado', position: 1, type: 'open', expectedDays: null },
    { id: 'agendado', name: 'Agendado', position: 2, type: 'open', expectedDays: null },
    { id: 'ganado', name: 'Ganado', position: 3, type: 'won', expectedDays: null },
    { id: 'perdido', name: 'Perdido', position: 4, type: 'lost', expectedDays: null },
  ],
};

test.beforeEach(async ({ page }) => {
  await comoAdmin(page, auth);
  await page.addInitScript(({ accessToken, userId }) => {
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      access_token: accessToken,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: 'e2e',
      user: { id: userId, aud: 'authenticated', email: 'supervisora@e2e.cl' },
    }));
  }, { accessToken: auth.accessToken, userId: auth.userId });
});

test('Embudos alinea Guardar y conserva el borrador si falla un alta', async ({ page }) => {
  await page.setViewportSize({ width: 1074, height: 700 });
  await page.route('**/v1/pipelines', (ruta) => ruta.fulfill({ json: [ventas] }));
  let peticiones = 0;
  await page.route('**/v1/pipelines/ventas/etapas', (ruta) => {
    peticiones++;
    return ruta.fulfill({ status: 422, json: { code: 'VALIDATION', message: 'Revisa el nombre de la etapa.' } });
  });

  await page.goto('/reportes');
  const nav = page.locator('[data-sidebar="sidebar"]');
  const asistente = page.getByRole('dialog', { name: 'Pídeselo a IAxTi', exact: true, includeHidden: true });
  await nav.getByRole('button', { name: 'Pedirle algo a IAxTi', exact: true }).click();
  await expect(asistente).toBeVisible();
  const integraciones = nav.getByRole('link', { name: 'Integraciones', exact: true });
  await integraciones.click();
  const ajustes = page.getByRole('dialog', { name: 'Configuración', exact: true });
  await ajustes.getByRole('button', { name: 'Embudos', exact: true }).click();
  const embudos = ajustes.getByRole('region', { name: 'Embudos', exact: true });
  const guardar = embudos.getByRole('button', { name: /^Guardar etapa / });
  await expect(guardar).toHaveCount(5);
  expect(new Set(await guardar.evaluateAll(botones =>
    botones.map(boton => Math.round(boton.getBoundingClientRect().left)),
  )).size).toBe(1);
  await expect(embudos.getByRole('button', { name: 'Subir Nuevo', exact: true })).toBeDisabled();
  await expect(embudos.getByRole('button', { name: 'Bajar Agendado', exact: true })).toBeDisabled();
  await expect(embudos.getByRole('button', { name: /^Borrar etapa (Ganado|Perdido)$/ })).toHaveCount(0);

  const nombre = embudos.getByRole('textbox', { name: 'Agregar una etapa', exact: true });
  const agregar = embudos.getByRole('button', { name: 'Agregar', exact: true });
  await expect(agregar).toBeDisabled();
  await nombre.fill('Seguimiento posventa');
  await agregar.click();
  await expect(embudos.getByRole('alert')).toHaveText('Revisa el nombre de la etapa.');
  await expect(nombre).toHaveValue('Seguimiento posventa');
  expect(peticiones).toBe(1);

  await page.keyboard.press('Escape');
  await expect(ajustes).toHaveCount(0);
  await expect(asistente).toBeVisible();
  await expect(integraciones).toBeFocused();
  await expect(page).toHaveURL('/reportes');
});

test('se puede cerrar un aviso de guardado dentro de Configuración en móvil', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 620 });
  await page.route('**/v1/tags', (ruta) => ruta.request().method() === 'POST'
    ? ruta.fulfill({ status: 422, json: { code: 'VALIDATION', message: 'Revisa el nombre de la etiqueta.' } })
    : ruta.continue());
  await page.goto('/ajustes/etiquetas');

  const ajustes = page.getByRole('dialog', { name: 'Configuración', exact: true });
  const nombre = ajustes.getByRole('textbox', { name: 'Cómo se llama', exact: true });
  await nombre.fill('Etiqueta de prueba');
  const crear = ajustes.getByRole('button', { name: 'Crear', exact: true });
  await crear.click();
  await expect(ajustes.getByText('Revisa el nombre de la etiqueta.', { exact: true })).toBeVisible();
  await expect(crear).toBeFocused();
  await ajustes.getByRole('button', { name: 'Cerrar aviso', exact: true }).click();
  await expect(ajustes.getByText('Revisa el nombre de la etiqueta.', { exact: true })).toHaveCount(0);
  await expect(ajustes).toBeVisible();
  await expect(nombre).toHaveValue('Etiqueta de prueba');
});

for (const viewport of [{ width: 1074, height: 700 }, { width: 390, height: 700 }]) {
  test(`el asistente devuelve el foco y conserva el borrador de Configuración a ${viewport.width} px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/ajustes/plantillas');

    const ajustes = page.getByRole('dialog', { name: 'Configuración', exact: true });
    const nombre = ajustes.locator('#nombre-plantilla');
    await nombre.fill('recordatorio_de_prueba');
    await nombre.press('Control+i');

    const asistente = page.getByRole('dialog', { name: 'Pídeselo a IAxTi', exact: true });
    await expect(asistente).toBeVisible();
    await expect(asistente).toHaveAttribute('aria-modal', 'true');
    const cerrar = asistente.getByRole('button', { name: 'Cerrar', exact: true });
    if (viewport.width >= 768) {
      await asistente.getByRole('button', { name: 'Minimizar asistente', exact: true }).click();
      await expect(asistente).toHaveCount(0);
      await expect(nombre).toHaveValue('recordatorio_de_prueba');
      await ajustes.getByRole('button', { name: 'Restaurar asistente', exact: true }).click();
    }
    await cerrar.click();
    await expect(asistente).toHaveCount(0);
    await expect(nombre).toHaveValue('recordatorio_de_prueba');
    await expect(nombre).toBeFocused();
    await expect(page).toHaveURL('/ajustes/plantillas');
  });
}

test('un error de cancelación queda visible en la confirmación de Facturación', async ({ page }) => {
  await page.route('**/v1/billing', (ruta) => ruta.fulfill({
    json: { subscription: { plan: 'demo', status: 'active' }, invoices: [], consumo: [] },
  }));
  let intentos = 0;
  await page.route('**/v1/billing/cancelar', (ruta) => {
    expect(ruta.request().method()).toBe('POST');
    expect(ruta.request().postDataJSON()).toEqual({ motivo: 'Motivo de prueba' });
    intentos++;
    return ruta.fulfill({
      status: 503,
      json: { code: 'TEMPORARY_FAILURE', message: 'Inténtalo de nuevo.', requestId: 'cancelacion-e2e' },
    });
  });
  await page.goto('/ajustes/facturacion');
  await page.getByRole('button', { name: 'Cancelar mi suscripción', exact: true }).click();
  const confirmar = page.getByRole('dialog', { name: 'Cancelar la suscripción', exact: true });
  const motivo = confirmar.getByRole('textbox', { name: /Por qué te vas/ });
  const cancelar = confirmar.getByRole('button', { name: 'Cancelar y descargar mis datos', exact: true });
  await motivo.fill('Motivo de prueba');
  await cancelar.click();
  await expect(confirmar.getByRole('alert')).toContainText('Inténtalo de nuevo.');
  await expect(confirmar.getByRole('alert')).toContainText('TEMPORARY_FAILURE · cancelacion-e2e');
  await expect(motivo).toHaveValue('Motivo de prueba');
  await expect(cancelar).toBeEnabled();
  expect(intentos).toBe(1);
});

test('copiar la referencia de un error confirma la acción dentro de Configuración', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.route('**/v1/settings/retencion', (ruta) => ruta.fulfill({
    status: 503,
    json: { code: 'TEMPORARY_FAILURE', message: 'No pudimos leer la retención.', requestId: 'retencion-e2e' },
  }));
  await page.goto('/ajustes/bandeja');
  const ajustes = page.getByRole('dialog', { name: 'Configuración', exact: true });
  const retencion = ajustes.getByRole('region', { name: 'Cuánto se guardan las conversaciones', exact: true });
  await retencion.getByRole('button', { name: 'Copiar', exact: true }).click();
  const aviso = ajustes.locator('[data-sonner-toast]').filter({ hasText: 'Copiado.' });
  await expect(aviso).toBeVisible();
  await aviso.getByRole('button', { name: 'Cerrar aviso', exact: true }).click();
  await expect(aviso).toHaveCount(0);
});
