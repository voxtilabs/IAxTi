'use client';

import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
  useSession,
} from '@iaxti/ui/react';
import { useSelectedTenant } from '../tenant-switcher';
import { apiFetch, avisoDe, type Aviso } from '../../lib/api';
import { loQuePasaAlArchivar, type AsistenteDto, type ObjetivoDto } from './textos';

/**
 * Archivar un asistente (#1435), el mismo en el gestor y en su página.
 *
 * Se confirma por lo que les pasa a los CLIENTES, no por el asistente: si es
 * el que atiende, o pasa a contestar otro o no contesta nadie, y las dos cosas
 * se dicen con nombre antes de apretar.
 */
export function ArchivarAsistente({
  asistente,
  todos,
  objetivos,
  onListo,
}: {
  asistente: AsistenteDto;
  todos: AsistenteDto[];
  objetivos: ObjetivoDto[];
  onListo: () => void;
}) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [abierto, setAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<Aviso | null>(null);

  const archivar = async () => {
    if (!session || !tenant) return;
    setGuardando(true);
    setError(null);
    try {
      await apiFetch(config, session, tenant, `/agents/${asistente.id}/archivar`, { method: 'POST' });
      setAbierto(false);
      toast.success(`${asistente.name} quedó archivado`);
      onListo();
    } catch (err) {
      setError(avisoDe(err));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <Button
        variant="fantasma"
        size="chico"
        onClick={() => {
          setError(null);
          setAbierto(true);
        }}
      >
        Archivar
      </Button>
      <Dialog open={abierto} onOpenChange={(v) => !guardando && setAbierto(v)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Archivar {asistente.name}?</DialogTitle>
            <DialogDescription>
              {loQuePasaAlArchivar(asistente, todos, objetivos)} Su historial queda guardado y puedes restaurarlo cuando quieras.
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="rounded-campo border border-bad-soft-br bg-bad-soft px-4 py-3 text-sm text-bad-text">
              {error.texto}
              {error.rastro && <span className="dato mt-1 block break-all text-xs">{error.rastro}</span>}
            </p>
          )}
          <DialogFooter>
            <Button variant="secundario" disabled={guardando} onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button disabled={guardando} onClick={() => void archivar()}>
              {guardando ? 'Archivando' : `Archivar ${asistente.name}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
