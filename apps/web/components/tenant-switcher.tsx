'use client';

import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, useSession } from '@iaxti/ui/react';
import { myBusinesses, type BusinessMembership } from '@iaxti/sdk';

const STORAGE_KEY = 'iaxti-tenant';
let seleccionTemporal: string | null = null;

export function selectTenant(tenantId: string | null) {
  seleccionTemporal = tenantId;
  try {
    if (tenantId) localStorage.setItem(STORAGE_KEY, tenantId);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // La selección sigue disponible en esta pestaña cuando bloquean el almacenamiento.
  }
  window.dispatchEvent(new Event('iaxti-tenant-changed'));
}

export function selectedTenant(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return seleccionTemporal;
  }
}

function suscribirSeleccion(actualizar: () => void) {
  window.addEventListener('storage', actualizar);
  window.addEventListener('iaxti-tenant-changed', actualizar);
  return () => {
    window.removeEventListener('storage', actualizar);
    window.removeEventListener('iaxti-tenant-changed', actualizar);
  };
}

export function useSelectedTenant(): string | null {
  return useSyncExternalStore(suscribirSeleccion, selectedTenant, () => null);
}

export interface EstadoNegocios {
  negocios: BusinessMembership[];
  estado: 'cargando' | 'listo' | 'error';
  reintentar: () => void;
}

const Negocios = createContext<EstadoNegocios>({ negocios: [], estado: 'cargando', reintentar: () => {} });

/** Lee las membresías y elige el negocio incluso antes de abrir el menú móvil. */
export function ProveedorDeNegocios({ children }: { children: ReactNode }) {
  const { session, config } = useSession();
  const token = session?.access_token;
  const apiUrl = config.apiUrl;
  const [revision, setRevision] = useState(0);
  const [respuesta, setRespuesta] = useState<{
    token: string;
    revision: number;
    estado: 'listo' | 'error';
    negocios: BusinessMembership[];
  } | null>(null);
  const reintentar = useCallback(() => setRevision((valor) => valor + 1), []);

  useEffect(() => {
    window.addEventListener('iaxti-memberships-changed', reintentar);
    return () => window.removeEventListener('iaxti-memberships-changed', reintentar);
  }, [reintentar]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    void myBusinesses({ apiUrl, token }, controller.signal)
      .then(({ tenants }) => {
        if (controller.signal.aborted) return;
        const guardado = selectedTenant();
        const inicial = tenants.find(({ tenantId }) => tenantId === guardado)?.tenantId ?? tenants[0]?.tenantId ?? null;
        if (inicial !== guardado) selectTenant(inicial);
        setRespuesta({ token, revision, estado: 'listo', negocios: tenants });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRespuesta({ token, revision, estado: 'error', negocios: [] });
      });
    return () => controller.abort();
  }, [apiUrl, token, revision]);

  const actual = respuesta && respuesta.token === token && respuesta.revision === revision ? respuesta : null;
  return (
    <Negocios.Provider value={{ negocios: actual?.negocios ?? [], estado: actual?.estado ?? 'cargando', reintentar }}>
      {children}
    </Negocios.Provider>
  );
}

export function useNegocios(): EstadoNegocios {
  return useContext(Negocios);
}

export function TenantSwitcher({ compacto = false }: { compacto?: boolean }) {
  const { negocios, estado, reintentar } = useNegocios();
  const selected = useSelectedTenant() ?? '';
  const negocio = negocios.find(({ tenantId }) => tenantId === selected);

  if (estado === 'cargando') return <span className="sr-only" role="status">Cargando negocios…</span>;
  if (estado === 'error') return (
    <button type="button" className="h-control w-full truncate rounded-boton px-2 text-xs text-body hover:bg-rest" onClick={reintentar}>
      Reintentar negocios
    </button>
  );
  if (!negocios.length) return null;

  return (
    <Select value={selected} onValueChange={selectTenant}>
      <SelectTrigger
        className={compacto ? 'h-control w-full gap-1 bg-field px-1.5 text-xs [&>svg]:size-3 [&>svg]:shrink-0 [&>span]:truncate' : 'h-control w-full bg-field'}
        aria-label="Negocio"
      >
        <SelectValue placeholder="Negocio">{compacto ? negocio?.tenantName : undefined}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {negocios.map(({ tenantId, tenantName, roleName }) => (
          <SelectItem key={tenantId} value={tenantId}>{tenantName} · {roleName}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
