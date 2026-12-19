'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, ListOrdered } from 'lucide-react';
import { Badge, Button, EncabezadoDePagina, EstadoVacio, Input, useSession } from '@iaxti/ui/react';
import { PanelCargando } from './panel-cargando';
import { useSelectedTenant } from './tenant-switcher';
import type { Carga } from './use-carga';
import { ApiError, apiFetch, avisoDe, mensajeDeError, type PipelineDto, type StageDto } from '../lib/api';
import estilos from './embudos.module.css';

const TIPO: Record<StageDto['type'], string> = {
  open: 'Abierta',
  won: 'Ganada',
  lost: 'Perdida',
};

const MENSAJE = {
  renombrar: { pendiente: 'Guardando el nombre del embudo…', guardada: 'Nombre del embudo guardado.' },
  guardar: { pendiente: 'Guardando el nombre de la etapa…', guardada: 'Nombre de la etapa guardado.' },
  mover: { pendiente: 'Guardando el orden de las etapas…', guardada: 'Orden de las etapas guardado.' },
  borrar: { pendiente: 'Borrando la etapa…', guardada: 'Etapa borrada.' },
  agregar: { pendiente: 'Agregando la etapa…', guardada: 'Etapa agregada.' },
};

type Accion = { id: string; tipo: keyof typeof MENSAJE };
type Operacion = Accion & { fase: 'pendiente' | 'guardada' | 'error' };
type Foco = { origen: HTMLButtonElement; destino: string };

export function Embudos() {
  const tenant = useSelectedTenant();
  const { session } = useSession();
  return <EmbudosDelNegocio key={`${session?.user.id ?? ''}:${tenant ?? ''}`} tenant={tenant} />;
}

function EmbudosDelNegocio({ tenant }: { tenant: string | null }) {
  const { config, session } = useSession();
  const [carga, setCarga] = useState<Carga<PipelineDto[]>>({ estado: 'cargando' });
  const [intento, setIntento] = useState(0);
  const [operacion, setOperacion] = useState<Operacion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [nombres, setNombres] = useState<Record<string, string>>({});
  const [nueva, setNueva] = useState<Record<string, string>>({});
  const escritura = useRef<AbortController | null>(null);
  const focoPendiente = useRef<Foco | null>(null);

  const leerEmbudos = useCallback(async (signal: AbortSignal): Promise<Carga<PipelineDto[]>> => {
    if (!session || !tenant) return { estado: 'nada-que-pedir' };
    try {
      const datos = await apiFetch<PipelineDto[]>(config, session, tenant, '/pipelines', { signal });
      return { estado: 'ok', dato: datos };
    } catch (err) {
      return err instanceof ApiError && err.status === 403
        ? { estado: 'sin-permiso' }
        : { estado: 'falla', aviso: avisoDe(err) };
    }
  }, [config, session, tenant]);

  useEffect(() => {
    const controller = new AbortController();
    setCarga({ estado: 'cargando' });
    setOperacion(null);
    setAviso(null);
    void leerEmbudos(controller.signal).then((respuesta) => {
      if (!controller.signal.aborted) setCarga(respuesta);
    });
    return () => {
      controller.abort();
      escritura.current?.abort();
      escritura.current = null;
      focoPendiente.current = null;
    };
  }, [leerEmbudos, intento]);

  useLayoutEffect(() => {
    if (operacion?.fase !== 'guardada') return;
    const foco = focoPendiente.current;
    focoPendiente.current = null;
    if (foco && (document.activeElement === document.body || document.activeElement === foco.origen)) {
      document.getElementById(foco.destino)?.focus();
    }
  }, [operacion]);

  const bloqueado = operacion?.fase === 'pendiente';
  const pipelines = carga.estado === 'ok' ? carga.dato : null;

  async function llamar(
    accion: Accion,
    path: string,
    init: RequestInit,
    confirmada?: () => void,
    foco?: Foco,
  ) {
    if (!session || !tenant || escritura.current || carga.estado !== 'ok') return;
    const controller = new AbortController();
    escritura.current = controller;
    if (foco && document.activeElement === foco.origen) focoPendiente.current = foco;
    setOperacion({ ...accion, fase: 'pendiente' });
    setAviso(null);
    try {
      await apiFetch(config, session, tenant, path, { ...init, signal: controller.signal });
      if (controller.signal.aborted) return;
      // Mantiene una sola operación hasta conocer el orden y los nombres confirmados.
      let respuesta: Awaited<ReturnType<typeof leerEmbudos>>;
      try {
        respuesta = await leerEmbudos(controller.signal);
      } catch {
        // Se GUARDÓ (#1458): si solo falla la recarga, no se muestra como
        // error, o se vuelve a hacer y el cambio se deshace.
        if (controller.signal.aborted) return;
        confirmada?.();
        setOperacion({ ...accion, fase: 'guardada' });
        setAviso('Se guardó, pero no pudimos actualizar la lista. Recarga la página para verla al día.');
        return;
      }
      if (controller.signal.aborted) return;
      confirmada?.();
      setCarga(respuesta);
      setOperacion({ ...accion, fase: 'guardada' });
    } catch (err) {
      if (controller.signal.aborted) return;
      focoPendiente.current = null;
      setOperacion({ ...accion, fase: 'error' });
      setAviso(mensajeDeError(err));
    } finally {
      if (escritura.current === controller) escritura.current = null;
    }
  }

  function renombrar(accion: Accion, path: string, nombre: string) {
    void llamar(accion, path, {
      method: 'PUT',
      body: JSON.stringify({ name: nombre }),
    }, () => {
      setNombres((actual) => {
        if (actual[accion.id] !== nombre) return actual;
        const pendientes = { ...actual };
        delete pendientes[accion.id];
        return pendientes;
      });
    });
  }

  /** El servidor recibe el orden completo de las etapas abiertas. */
  function mover(p: PipelineDto, stage: StageDto, delta: number, origen: HTMLButtonElement) {
    const abiertas = p.stages.filter((s) => s.type === 'open');
    const i = abiertas.findIndex((s) => s.id === stage.id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= abiertas.length) return;
    const orden = abiertas.map((s) => s.id);
    [orden[i], orden[j]] = [orden[j], orden[i]];
    void llamar({ id: stage.id, tipo: 'mover' }, `/pipelines/${p.id}/orden`, {
      method: 'PUT',
      body: JSON.stringify({ stageIds: orden }),
    }, undefined, { origen, destino: `embudos-nombre-${stage.id}` });
  }

  function borrar(s: StageDto, siguiente: StageDto | undefined, p: PipelineDto, origen: HTMLButtonElement) {
    void llamar({ id: s.id, tipo: 'borrar' }, `/etapas/${s.id}`, { method: 'DELETE' }, undefined, {
      origen,
      destino: siguiente ? `embudos-nombre-${siguiente.id}` : `embudos-nueva-${p.id}`,
    });
  }

  function agregar(e: FormEvent, p: PipelineDto) {
    e.preventDefault();
    const borrador = nueva[p.id] ?? '';
    const nombre = borrador.trim();
    if (!nombre) return;
    void llamar({ id: p.id, tipo: 'agregar' }, `/pipelines/${p.id}/etapas`, {
      method: 'POST',
      body: JSON.stringify({ name: nombre }),
    }, () => {
      setNueva((actual) => actual[p.id] === borrador ? { ...actual, [p.id]: '' } : actual);
    });
  }

  function estaPendiente(id: string, tipo: Accion['tipo']) {
    return bloqueado && operacion.id === id && operacion.tipo === tipo;
  }

  function errorDe(id: string, tipo?: Accion['tipo']) {
    return operacion?.fase === 'error' && operacion.id === id && (!tipo || operacion.tipo === tipo)
      ? aviso
      : null;
  }

  return (
    <section className={estilos.vista}>
      <EncabezadoDePagina
        className={estilos.encabezado}
        titulo="Embudos y etapas"
        apoyo="Las etapas de acá son las columnas del tablero."
      />

      <p className="sr-only" role="status">
        {operacion && operacion.fase !== 'error' ? MENSAJE[operacion.tipo][operacion.fase] : ''}
      </p>
      {!tenant && <p className="text-muted">Elige un negocio en el selector.</p>}
      {tenant && (carga.estado === 'nada-que-pedir' || carga.estado === 'cargando') && (
        <PanelCargando etiqueta="Cargando embudos" className={estilos.panel} alto={200} filas={5} conTitulo={false} />
      )}
      {carga.estado === 'sin-permiso' && (
        <p className={estilos.ayuda} role="status">Necesitas permiso para administrar los embudos.</p>
      )}
      {carga.estado === 'falla' && (
        <div className={estilos.falla}>
          <p className={estilos.error} role="alert">{carga.aviso.texto}</p>
          {carga.aviso.rastro && <p className={estilos.ayuda}>{carga.aviso.rastro}</p>}
          <Button variant="secundario" size="chico" onClick={() => setIntento((actual) => actual + 1)}>
            Reintentar
          </Button>
        </div>
      )}

      {pipelines?.length === 0 && (
        <EstadoVacio
          compacto
          titulo="Todavía no tienes embudos"
          descripcion={
            'Un embudo son las etapas por las que pasa una oportunidad hasta cerrarse, y son las ' +
            'columnas de tu tablero. Cuando tengas uno, acá podrás renombrar sus etapas y agregar ' +
            'las que te falten.'
          }
          accion={{ etiqueta: 'Ver el tablero', href: '/oportunidades' }}
          pideleAIAxTi="Arma un embudo para arriendos"
        />
      )}

      {pipelines?.map((p) => {
        const abiertas = p.stages.filter((s) => s.type === 'open');
        const errorNombre = errorDe(p.id, 'renombrar');
        const errorNueva = errorDe(p.id, 'agregar');
        const puedeAgregar = Boolean(nueva[p.id]?.trim());
        const guardandoNombre = estaPendiente(p.id, 'renombrar');
        return (
          <div key={p.id} className={estilos.panel}>
            <form
              className={estilos.formulario}
              onSubmit={(e) => {
                e.preventDefault();
                renombrar({ id: p.id, tipo: 'renombrar' }, `/pipelines/${p.id}`, nombres[p.id] ?? p.name);
              }}
            >
              <label className={estilos.campo}>
                Nombre del embudo
                <Input
                  value={nombres[p.id] ?? p.name}
                  onChange={({ target: { value } }) => setNombres((actual) => ({ ...actual, [p.id]: value }))}
                  aria-describedby={errorNombre ? `embudos-error-nombre-${p.id}` : undefined}
                />
              </label>
              <Button type="submit" variant="secundario" size="chico" aria-disabled={bloqueado}>
                {guardandoNombre ? 'Guardando…' : 'Renombrar'}
              </Button>
              {errorNombre && <p id={`embudos-error-nombre-${p.id}`} className={estilos.error} role="alert">{errorNombre}</p>}
            </form>

            <div className={estilos.grupoEtapas}>
              <h2 className={estilos.titulo}><ListOrdered aria-hidden="true" /> Etapas</h2>
              <ul className={estilos.lista} aria-label={`Etapas de ${p.name}`}>
                {p.stages.map((s, indice) => {
                  const indiceAbierta = abiertas.indexOf(s);
                  const nombreIgual = (nombres[s.id] ?? s.name) === s.name;
                  const guardando = estaPendiente(s.id, 'guardar');
                  const errorEtapa = errorDe(s.id);
                  return (
                    <li key={s.id}>
                      <form
                        className={estilos.etapa}
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!nombreIgual) {
                            renombrar({ id: s.id, tipo: 'guardar' }, `/etapas/${s.id}`, nombres[s.id] ?? s.name);
                          }
                        }}
                      >
                        <Input
                          id={`embudos-nombre-${s.id}`}
                          className={estilos.nombre}
                          aria-label={`Nombre de la etapa ${s.name}`}
                          aria-describedby={errorEtapa ? `embudos-error-${s.id}` : undefined}
                          value={nombres[s.id] ?? s.name}
                          onChange={({ target: { value } }) => setNombres((actual) => ({ ...actual, [s.id]: value }))}
                        />
                        <Badge className={estilos.tipo} role={s.type === 'won' ? 'good' : s.type === 'lost' ? 'bad' : 'neutral'}>
                          {TIPO[s.type]}
                        </Badge>
                        <div className={estilos.orden}>
                          {s.type === 'open' && (
                            <>
                              <Button
                                variant="fantasma"
                                size="icono"
                                aria-label={`Subir ${s.name}`}
                                disabled={indiceAbierta === 0}
                                aria-disabled={bloqueado || indiceAbierta === 0}
                                onClick={(e) => mover(p, s, -1, e.currentTarget)}
                              >
                                <ArrowUp aria-hidden="true" />
                              </Button>
                              <Button
                                variant="fantasma"
                                size="icono"
                                aria-label={`Bajar ${s.name}`}
                                disabled={indiceAbierta === abiertas.length - 1}
                                aria-disabled={bloqueado || indiceAbierta === abiertas.length - 1}
                                onClick={(e) => mover(p, s, 1, e.currentTarget)}
                              >
                                <ArrowDown aria-hidden="true" />
                              </Button>
                            </>
                          )}
                        </div>
                        <Button
                          type="submit"
                          className={estilos.guardar}
                          variant="secundario"
                          size="chico"
                          aria-label={`${guardando ? 'Guardando' : 'Guardar'} etapa ${s.name}`}
                          aria-disabled={bloqueado || nombreIgual}
                          tabIndex={nombreIgual ? -1 : undefined}
                        >
                          {guardando ? 'Guardando…' : 'Guardar'}
                        </Button>
                        {s.type === 'open' && (
                          <Button
                            className={estilos.borrar}
                            variant="quitar"
                            size="chico"
                            aria-label={`Borrar etapa ${s.name}`}
                            aria-disabled={bloqueado}
                            onClick={(e) => borrar(s, p.stages[indice + 1] ?? p.stages[indice - 1], p, e.currentTarget)}
                          >
                            Borrar
                          </Button>
                        )}
                        {errorEtapa && <p id={`embudos-error-${s.id}`} className={estilos.error} role="alert">{errorEtapa}</p>}
                      </form>
                    </li>
                  );
                })}
              </ul>
            </div>

            <form onSubmit={(e) => agregar(e, p)} className={`${estilos.formulario} ${estilos.nueva}`}>
              <label className={estilos.campo}>
                Agregar una etapa
                <Input
                  id={`embudos-nueva-${p.id}`}
                  value={nueva[p.id] ?? ''}
                  onChange={({ target: { value } }) => setNueva((actual) => ({ ...actual, [p.id]: value }))}
                  placeholder="Visita agendada"
                  aria-describedby={`embudos-ayuda-${p.id}${errorNueva ? ` embudos-error-nueva-${p.id}` : ''}`}
                />
              </label>
              <Button
                type="submit"
                size="chico"
                aria-disabled={bloqueado || !puedeAgregar}
                tabIndex={puedeAgregar ? undefined : -1}
              >
                {estaPendiente(p.id, 'agregar') ? 'Agregando…' : 'Agregar'}
              </Button>
              {errorNueva && <p id={`embudos-error-nueva-${p.id}`} className={estilos.error} role="alert">{errorNueva}</p>}
              <p id={`embudos-ayuda-${p.id}`} className={estilos.ayuda}>
                Entra antes del cierre: ganada y perdida siempre quedan al final.
              </p>
            </form>
          </div>
        );
      })}
    </section>
  );
}
