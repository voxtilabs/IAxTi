'use client';

import { lazy, Suspense } from 'react';
import { PanelCargando } from './panel-cargando';

// Las pantallas reutilizan los componentes de sus rutas y se importan al abrirlas.
// El catálogo y los permisos siguen decidiendo qué rutas ofrece Configuración.
const PANELES = {
  '/ajustes/api': lazy(async () => ({ default: (await import('./api-keys')).ApiKeys })),
  '/ajustes/auditoria': lazy(async () => ({ default: (await import('./auditoria')).Auditoria })),
  '/ajustes/automatizaciones': lazy(async () => ({ default: (await import('./automatizaciones')).Automatizaciones })),
  '/ajustes/bandeja': lazy(async () => ({ default: (await import('./contenido-ajustes-bandeja')).ContenidoAjustesBandeja })),
  '/ajustes/campos': lazy(async () => ({ default: (await import('./campos')).Campos })),
  '/ajustes/canales': lazy(async () => ({ default: (await import('./canales')).Canales })),
  '/ajustes/conocimiento': lazy(async () => ({ default: (await import('./conocimiento')).Conocimiento })),
  '/ajustes/embudos': lazy(async () => ({ default: (await import('./embudos')).Embudos })),
  '/ajustes/equipo': lazy(async () => ({ default: (await import('./equipo')).Equipo })),
  '/ajustes/etiquetas': lazy(async () => ({ default: (await import('./etiquetas')).Etiquetas })),
  '/ajustes/facturacion': lazy(async () => ({ default: (await import('./facturacion')).Facturacion })),
  '/ajustes/ia/detalle': lazy(async () => ({ default: (await import('./contenido-ajustes-ia')).ContenidoAjustesIa })),
  '/ajustes/integraciones': lazy(async () => ({ default: (await import('./centro-integraciones')).CentroIntegraciones })),
  '/ajustes/notificaciones': lazy(async () => ({ default: (await import('./preferencias-avisos')).PreferenciasAvisos })),
  '/ajustes/pagos': lazy(async () => ({ default: (await import('./pagos')).Pagos })),
  '/ajustes/plantillas': lazy(async () => ({ default: (await import('./plantillas')).Plantillas })),
  '/ajustes/roles': lazy(async () => ({ default: (await import('./roles')).Roles })),
  '/ajustes/webhooks': lazy(async () => ({ default: (await import('./webhooks-salientes')).WebhooksSalientes })),
};

export function esRutaDeConfiguracion(ruta: string): ruta is keyof typeof PANELES {
  return Object.hasOwn(PANELES, ruta);
}

export function ContenidoConfiguracion({ ruta }: { ruta: string }) {
  if (!esRutaDeConfiguracion(ruta)) return null;
  const Panel = PANELES[ruta];
  return (
    <Suspense
      key={ruta}
      fallback={<PanelCargando etiqueta="Cargando ajustes" className="py-2" alto={128} filas={3} />}
    >
      <Panel />
    </Suspense>
  );
}
