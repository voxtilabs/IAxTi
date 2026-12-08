import { expect, type Locator } from '@playwright/test';

export async function medirRegion(region: Locator) {
  let caja: Awaited<ReturnType<Locator['boundingBox']>>;
  // Durante el cambio de carga a contenido, el nodo puede reemplazarse antes de medirlo.
  await expect.poll(async () => {
    caja = await region.boundingBox();
    return caja?.height ?? 0;
  }).toBeGreaterThan(0);
  return caja!;
}
