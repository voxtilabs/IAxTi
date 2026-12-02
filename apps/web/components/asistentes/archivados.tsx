'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, toast, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from '../tenant-switcher';
import { apiFetch, avisoDe, type Aviso } from '../../lib/api';
import { MarcaDelAsistente } from './marca-del-asistente';

interface Archivado {
  id: string;
  name: string;
  archivedAt: string;
}

/**
 * Los archivados (#1435), cerrados al pie: existen y se pueden traer de
 * vuelta, pero no compiten con los que trabajan. Sin archivados no hay
 * sección. `version` cambia cuando el gestor archiva uno.
 */
export function Archivados({ version, onRestaurado }: { version: number; onRestaurado: () => void }) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [lista, setLista] = useState<Archivado[]>([]);
  const [error, setError] = useState<Aviso | null>(null);
  const [restaurando, setRestaurando] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      setLista(await apiFetch<Archivado[]>(config, session, tenant, '/agents/archivados'));
      setError(null);
    } catch (err) {
      setError(avisoDe(err));
    }
  }, [config, session, tenant]);
  useEffect(() => void cargar(), [cargar, version]);

  const restaurar = async (a: Archivado) => {
    if (!session || !tenant) return;
    setRestaurando(a.id);
    try {
      await apiFetch(config, session, tenant, `/agents/${a.id}/restaurar`, { method: 'POST' });
      toast.success(`${a.name} volvió a tu lista, apagado`);
      await cargar();
      onRestaurado();
    } catch (err) {
      setError(avisoDe(err));
    } finally {
      setRestaurando(null);
    }
  };

  if (lista.length === 0 && !error) return null;
  return (
    <section aria-label="Asistentes archivados">
      {error && (
        <p role="alert" className="mb-3 rounded-campo border border-bad-soft-br bg-bad-soft px-4 py-3 text-sm text-bad-text">
          No pudimos con los archivados. {error.texto}
          {error.rastro && <span className="dato mt-1 block break-all text-xs">{error.rastro}</span>}
        </p>
      )}
      {lista.length > 0 && (
        <details className="rounded-tarjeta border border-line">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-tarjeta px-4 text-sm font-medium text-body hover:bg-rest">
            Archivados <span className="dato text-muted">{lista.length}</span>
          </summary>
          <ul className="flex flex-col border-t border-line">
            {lista.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-4 border-b border-line px-4 py-3 last:border-b-0">
                <MarcaDelAsistente id={a.id} nombre={a.name} atiende={false} apagado />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate text-cuerpo font-medium text-ink">{a.name}</p>
                  <p className="text-dato text-muted">
                    Archivado el{' '}
                    <span className="dato">
                      {new Date(a.archivedAt).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}
                    </span>
                  </p>
                </div>
                <Button variant="secundario" size="chico" disabled={restaurando !== null} onClick={() => void restaurar(a)}>
                  {restaurando === a.id ? 'Restaurando' : 'Restaurar'}
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
