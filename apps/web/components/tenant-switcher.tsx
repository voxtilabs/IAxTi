'use client';

import { useEffect, useState } from 'react';
import { useSession } from '@iaxti/ui/react';
import { myBusinesses, type BusinessMembership } from '@iaxti/sdk';

const STORAGE_KEY = 'iaxti-tenant';

export function selectTenant(tenantId: string | null) {
  if (tenantId) localStorage.setItem(STORAGE_KEY, tenantId);
  else localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event('iaxti-tenant-changed'));
}

export function selectedTenant(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Reactualiza las pantallas que dependen del negocio, también en esta pestaña. */
export function useSelectedTenant(): string | null {
  const [tenant, setTenant] = useState<string | null>(null);
  useEffect(() => {
    const actualizar = () => setTenant(selectedTenant());
    actualizar();
    window.addEventListener('storage', actualizar);
    window.addEventListener('iaxti-tenant-changed', actualizar);
    return () => {
      window.removeEventListener('storage', actualizar);
      window.removeEventListener('iaxti-tenant-changed', actualizar);
    };
  }, []);
  return tenant;
}

export interface EstadoNegocios {
  negocios: readonly BusinessMembership[];
  estado: 'cargando' | 'listo' | 'error';
  reintentar: () => void;
}

/** Se carga en el shell, aun con el menú de perfil y la barra móvil cerrados. */
export function useNegocios(): EstadoNegocios {
  const { session, config } = useSession();
  const cuenta = session?.user.id;
  const token = session?.access_token;
  const [respuesta, setRespuesta] = useState<{ cuenta: string; revision: number; negocios: BusinessMembership[] | null }>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener('iaxti-memberships-changed', refresh);
    return () => window.removeEventListener('iaxti-memberships-changed', refresh);
  }, []);

  useEffect(() => {
    if (!cuenta || !token) return;
    const controller = new AbortController();
    void myBusinesses({ apiUrl: config.apiUrl, token }, controller.signal)
      .then((me) => {
        if (controller.signal.aborted) return;
        setRespuesta({ cuenta, revision, negocios: me.tenants });
        const guardado = selectedTenant();
        const inicial = me.tenants.find((t) => t.tenantId === guardado)?.tenantId ?? me.tenants[0]?.tenantId ?? null;
        if (inicial !== guardado) selectTenant(inicial);
      }).catch(() => {
        if (!controller.signal.aborted) setRespuesta({ cuenta, revision, negocios: null });
      });
    return () => controller.abort();
  }, [config.apiUrl, cuenta, revision, token]);

  const vigente = respuesta?.cuenta === cuenta && respuesta?.revision === revision ? respuesta : undefined;
  return {
    negocios: vigente?.negocios ?? [],
    estado: vigente ? (vigente.negocios ? 'listo' : 'error') : 'cargando',
    reintentar: () => setRevision((value) => value + 1),
  };
}
