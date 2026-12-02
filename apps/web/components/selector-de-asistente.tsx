'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch } from '../lib/api';

/**
 * Elegir de qué asistente se está hablando (#494, ADR-0025).
 *
 * Un negocio puede tener VARIOS —vender, responder sobre los números,
 * confirmar horas— y desde que el Agente General los crea a medida, tener
 * varios pasa a ser lo normal. Tres pantallas tomaban `agentes[0]`: el modo
 * autónomo, las evaluaciones y el logro del objetivo. O sea que quien tenía
 * dos configuraba siempre el primero creyendo que configuraba el que estaba
 * mirando — y el modo autónomo es justo el ajuste donde equivocarse se nota
 * en la cara de un cliente.
 *
 * Vive en un solo lugar porque las tres hacen lo mismo: pedir la lista,
 * quedarse con uno, y rehacer el trabajo cuando cambia. Tres copias de eso
 * se desincronizan a la primera.
 */
export interface AsistenteBase {
  id: string;
  name: string;
  objetivo?: string | null;
}

/**
 * La página de UN asistente (#1429) reusa estos mismos bloques fijando de
 * quién son. Ahí un selector dejaría cambiar de asistente sin cambiar de
 * página: el título diría Sofía y el horario sería de otro. Dentro de
 * `AsistenteFijo` el elegido es siempre ese y el selector no se dibuja.
 */
const Fijo = createContext<string | null>(null);

export function AsistenteFijo({ id, children }: { id: string; children: ReactNode }) {
  return <Fijo.Provider value={id}>{children}</Fijo.Provider>;
}

export function useAsistenteElegido<T extends AsistenteBase>() {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const fijo = useContext(Fijo);
  const [asistentes, setAsistentes] = useState<T[] | null>(null);
  const [elegidoId, setElegidoId] = useState<string | null>(fijo);

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      const lista = await apiFetch<T[]>(config, session, tenant, '/agents');
      setAsistentes(lista);
      // Se respeta lo elegido si sigue existiendo: recargar después de
      // guardar no puede devolverte al primero de la lista.
      setElegidoId((actual) =>
        fijo ?? (actual && lista.some((a) => a.id === actual) ? actual : (lista[0]?.id ?? null)),
      );
    } catch {
      // Sin permiso para ver los asistentes, la sección no aparece.
      setAsistentes([]);
    }
  }, [config, session, tenant, fijo]);
  useEffect(() => void cargar(), [cargar]);

  const id = fijo ?? elegidoId;
  const elegido = asistentes?.find((a) => a.id === id) ?? null;
  return {
    tenant,
    asistentes,
    elegido,
    elegir: (nuevo: string) => {
      if (!fijo) setElegidoId(nuevo);
    },
    recargar: cargar,
    reemplazar: (a: T) => {
      setAsistentes((antes) => (antes ?? []).map((x) => (x.id === a.id ? a : x)));
    },
  };
}

/**
 * El selector. Con UN solo asistente no se dibuja: un desplegable de una
 * opción es ruido, y ocupa el lugar donde debería estar el nombre. Dentro de
 * `AsistenteFijo` tampoco: la página ya dice de quién es.
 */
export function SelectorDeAsistente({
  asistentes,
  elegidoId,
  onElegir,
}: {
  asistentes: AsistenteBase[];
  elegidoId: string | null;
  onElegir: (id: string) => void;
}) {
  const fijo = useContext(Fijo);
  if (fijo || asistentes.length < 2) return null;
  return (
    <Select value={elegidoId ?? ''} onValueChange={onElegir}>
      <SelectTrigger aria-label="De qué asistente" className="h-9 w-56 text-sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {asistentes.map((a) => (
          <SelectItem key={a.id} value={a.id}>
            {a.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
