'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EstadoVacio,
  Formulario,
  Input,
  Label,
  Skeleton,
  toast,
  useSession,
} from '@iaxti/ui/react';
import { useSelectedTenant } from '../tenant-switcher';
import { apiFetch, avisoDe, type Aviso } from '../../lib/api';
import { diferencias, type ConfigDto } from './diferencias';

interface VersionDto {
  numero: number;
  nombre: string | null;
  vuelveA: number | null;
  createdAt: string;
  quien: { nombre: string | null } | null;
  config: ConfigDto;
}
interface PaginaDto {
  versiones: VersionDto[];
  siguiente: number | null;
}

const cuando = (iso: string) =>
  new Date(iso).toLocaleString('es-CL', { timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'short' });
const comoSeLlama = (v: VersionDto) => v.nombre ?? `Versión ${v.numero}`;

/**
 * El historial de un asistente (#1439): cada cambio, con quién y cuándo, y la
 * vuelta atrás. Sirve para lo que pasa en un negocio: se cambia para Navidad
 * y después se quiere como estaba.
 */
export function Historial({ id, nombre, onVuelta }: { id: string; nombre: string; onVuelta: () => void }) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [pagina, setPagina] = useState<PaginaDto | null>(null);
  const [error, setError] = useState<Aviso | null>(null);
  const [destino, setDestino] = useState<VersionDto | null>(null);
  const [evento, setEvento] = useState('');
  const [guardando, setGuardando] = useState(false);

  const pedir = useCallback(
    <T,>(ruta: string, init?: RequestInit) => apiFetch<T>(config, session!, tenant!, `/agents/${id}/versiones${ruta}`, init),
    [config, session, tenant, id],
  );
  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      setPagina(await pedir<PaginaDto>(''));
      setError(null);
    } catch (err) {
      setError(avisoDe(err));
    }
  }, [pedir, session, tenant]);
  useEffect(() => void cargar(), [cargar]);

  const hacer = async (accion: () => Promise<void>) => {
    if (!session || !tenant) return;
    setGuardando(true);
    setError(null);
    try {
      await accion();
    } catch (err) {
      setError(avisoDe(err));
    } finally {
      setGuardando(false);
    }
  };
  const verMas = () =>
    hacer(async () => {
      const mas = await pedir<PaginaDto>(`?antesDe=${pagina!.siguiente}`);
      setPagina((p) => ({ versiones: [...(p?.versiones ?? []), ...mas.versiones], siguiente: mas.siguiente }));
    });
  const nombrar = () =>
    hacer(async () => {
      await pedir('', { method: 'POST', body: JSON.stringify({ nombre: evento }) });
      toast.success(`Guardado como «${evento.trim()}»`);
      setEvento('');
      await cargar();
    });
  const volver = (v: VersionDto) =>
    hacer(async () => {
      await pedir(`/${v.numero}/volver`, { method: 'POST' });
      setDestino(null);
      toast.success(`${nombre} volvió a «${comoSeLlama(v)}»`);
      await cargar();
      onVuelta();
    });

  const hoy = pagina?.versiones[0];
  const cambios = hoy && destino ? diferencias(hoy.config, destino.config) : [];
  const avisoDeError = error && (
    <p role="alert" className="rounded-campo border border-bad-soft-br bg-bad-soft px-4 py-3 text-sm text-bad-text">
      {error.texto}
      {error.rastro && <span className="dato mt-1 block break-all text-xs">{error.rastro}</span>}
    </p>
  );

  return (
    <section aria-label="Historial" className="mb-6 flex max-w-seccion flex-col gap-4 rounded-tarjeta border border-line bg-raised p-5">
      <div>
        <h2 className="font-display text-seccion text-ink">Historial</h2>
        <p className="mt-1 text-cuerpo text-body">
          Cada cambio queda guardado. Ponle nombre a cómo está hoy antes de un evento y vuelve cuando termine.
        </p>
      </div>
      {!destino && avisoDeError}
      <Formulario onSubmit={() => void nombrar()} className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <Label htmlFor="nombre-de-version">Nombre para cómo está hoy</Label>
          <Input
            id="nombre-de-version"
            value={evento}
            maxLength={60}
            required
            placeholder="Navidad"
            onChange={(e) => setEvento(e.target.value)}
          />
        </div>
        <Button type="submit" variant="secundario" disabled={guardando || !evento.trim()}>
          Guardar con nombre
        </Button>
      </Formulario>

      {!pagina && !error && <Skeleton className="h-32 w-full" />}
      {pagina && pagina.versiones.length === 0 && (
        <EstadoVacio
          titulo="Todavía no hay cambios guardados"
          descripcion="Aparecen cuando cambies este asistente. El primero guarda también cómo estaba antes."
          accion={{ etiqueta: 'Pedirle un cambio a IAxTi', href: '/ajustes/ia' }}
        />
      )}
      {pagina && pagina.versiones.length > 0 && (
        <ol className="flex flex-col border-t border-line">
          {pagina.versiones.map((v, i) => (
            <li key={v.numero} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3">
              <div className="min-w-0 flex-1 basis-48">
                <p className="flex flex-wrap items-center gap-2 text-cuerpo font-medium text-ink">
                  <span className="break-words">{comoSeLlama(v)}</span>
                  {i === 0 && <Badge role="good">La de hoy</Badge>}
                </p>
                <p className="text-dato text-muted">
                  <span className="dato">{cuando(v.createdAt)}</span>
                  {v.quien?.nombre && ` · ${v.quien.nombre}`}
                  {v.vuelveA !== null && ` · volvió a la ${v.vuelveA}`}
                </p>
              </div>
              {i > 0 && (
                <Button variant="secundario" size="chico" disabled={guardando} onClick={() => setDestino(v)}>
                  Volver a esta
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
      {pagina?.siguiente && (
        <Button variant="fantasma" size="chico" disabled={guardando} onClick={() => void verMas()}>
          Ver más antiguas
        </Button>
      )}

      <Dialog open={destino !== null} onOpenChange={(v) => !guardando && !v && setDestino(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Volver a «{destino && comoSeLlama(destino)}»?</DialogTitle>
            <DialogDescription>
              {cambios.length
                ? 'Esto es lo que cambia. Lo de hoy queda guardado y puedes volver. No se prende ni se apaga.'
                : 'Es igual a como está hoy: no cambia nada.'}
            </DialogDescription>
          </DialogHeader>
          {avisoDeError}
          {cambios.length > 0 && (
            <dl className="flex max-h-72 flex-col gap-3 overflow-y-auto text-dato">
              {cambios.map((c) => (
                <div key={c.rotulo}>
                  <dt className="font-medium text-ink">{c.rotulo}</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words text-muted">
                    <span className="text-rotulo">Hoy: </span>
                    {c.antes}
                  </dd>
                  <dd className="mt-1 whitespace-pre-wrap break-words text-ink">
                    <span className="text-rotulo">Queda: </span>
                    {c.despues}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <DialogFooter>
            <Button variant="secundario" disabled={guardando} onClick={() => setDestino(null)}>
              Cancelar
            </Button>
            <Button disabled={guardando || cambios.length === 0} onClick={() => destino && void volver(destino)}>
              {guardando ? 'Volviendo' : 'Volver a esta versión'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
