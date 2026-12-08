'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { useSelectedTenant } from '../components/tenant-switcher';

type EntidadVisible = { tipo: 'Conversación' | 'Contacto' | 'Embudo'; nombre: string };
type Contexto = EntidadVisible & { ruta: string; tenant: string };

// La cabecera y las páginas son hermanos en el shell. La entidad solo vive
// en memoria mientras su pantalla esté montada, sin enviarla al asistente.
let contexto: Contexto | null = null;
const suscripciones = new Set<() => void>();

function publicar(siguiente: Contexto | null) {
  contexto = siguiente;
  suscripciones.forEach((avisar) => avisar());
}

function suscribir(avisar: () => void) {
  suscripciones.add(avisar);
  return () => { suscripciones.delete(avisar); };
}

export function usePublicarContextoVisualDelAsistente(entidad: EntidadVisible | null) {
  const ruta = usePathname();
  const tenant = useSelectedTenant();
  const tipo = entidad?.tipo;
  const nombre = entidad?.nombre.trim();

  useEffect(() => {
    if (!ruta || !tenant || !tipo || !nombre) return;
    const actual = { ruta, tenant, tipo, nombre };
    publicar(actual);
    return () => {
      if (contexto === actual) publicar(null);
    };
  }, [ruta, tenant, tipo, nombre]);
}

export function useContextoVisualDelAsistente(ruta: string): EntidadVisible | null {
  const tenant = useSelectedTenant();
  const visible = useSyncExternalStore(suscribir, () => contexto, () => null);
  return visible?.ruta === ruta && visible.tenant === tenant ? visible : null;
}
