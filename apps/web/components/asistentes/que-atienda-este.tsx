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
import type { AsistenteDto } from './textos';

/**
 * «Que atienda este» (#1429), el mismo en el gestor y en la página del
 * asistente.
 *
 * Se confirma porque no es solo prender a uno: el que atendía queda apagado
 * (para el MVP contesta uno a la vez), y eso se nota en la cara de los
 * clientes. El diálogo nombra a los dos para que la decisión se lea entera.
 */
export function QueAtiendaEste({
  asistente,
  todos,
  variante = 'secundario',
  onListo,
}: {
  asistente: AsistenteDto;
  todos: AsistenteDto[];
  variante?: 'primario' | 'secundario';
  onListo: () => void;
}) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [abierto, setAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<Aviso | null>(null);
  const atiendeHoy = todos.find((a) => a.atiende && a.id !== asistente.id) ?? null;

  const elegir = async () => {
    if (!session || !tenant) return;
    setGuardando(true);
    setError(null);
    try {
      await apiFetch(config, session, tenant, `/agents/${asistente.id}/atender`, { method: 'POST' });
      setAbierto(false);
      toast.success(`Ahora atiende ${asistente.name}`);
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
        variant={variante}
        size="chico"
        onClick={() => {
          setError(null);
          setAbierto(true);
        }}
      >
        Que atienda este
      </Button>
      <Dialog open={abierto} onOpenChange={(v) => !guardando && setAbierto(v)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Que atienda {asistente.name}?</DialogTitle>
            <DialogDescription>
              {atiendeHoy
                ? `${atiendeHoy.name} deja de atender a tus clientes y queda apagado. Puedes volver a elegirlo cuando quieras.`
                : `Desde ahora ${asistente.name} le contesta a tus clientes.`}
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
            <Button disabled={guardando} onClick={() => void elegir()}>
              {guardando ? 'Guardando' : `Que atienda ${asistente.name}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
