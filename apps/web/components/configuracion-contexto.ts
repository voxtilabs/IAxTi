'use client';

import { createContext, useContext } from 'react';

export interface AccesoConfiguracion {
  destino: string | null;
  abrir: (destino?: string, disparador?: HTMLElement | null) => boolean;
  estaAbierta: () => boolean;
  cederAlAsistente: () => void;
}

export const ContextoConfiguracion = createContext<AccesoConfiguracion | null>(null);

export function useConfiguracion() {
  return useContext(ContextoConfiguracion);
}
