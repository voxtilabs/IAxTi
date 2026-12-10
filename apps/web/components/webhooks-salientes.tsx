'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Activity, Plus, Webhook } from 'lucide-react';
import { AvisoResultado, Badge, Button, EncabezadoDePagina, Formulario, Input, Skeleton, Switch, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { ApiError, apiFetch, avisoDe, mensajeDeError, type Aviso } from '../lib/api';
import estilos from './accesos-integracion.module.css';
import diseno from './encabezado-de-trabajo.module.css';

// Webhooks salientes (#76): tus sistemas reaccionan a lo que pasa en
// IAxTi sin polling. Firma HMAC con secreto rotable, y el panel de
// entregas dice exactamente qué salió y qué respondió tu servidor.

interface WebhookDto {
  id: string;
  url: string;
  events: string[];
  secret: string;
  active: boolean;
  disabledReason: string | null;
}

interface EntregaDto {
  id: string;
  eventName: string;
  status: 'pending' | 'ok' | 'failed';
  attempt: number;
  responseStatus: number | null;
  responseBody: string | null;
  createdAt: string;
}

type EstadoWebhooks =
  | { tipo: 'cargando' }
  | { tipo: 'listo'; webhooks: WebhookDto[]; eventos: string[]; entregas: EntregaDto[] }
  | { tipo: 'error'; aviso: Aviso; reintentable: boolean };

const ESTADO_ENTREGA: Record<EntregaDto['status'], { label: string; role: 'good' | 'warn' | 'bad' }> = {
  ok: { label: 'Entregada', role: 'good' },
  pending: { label: 'Reintentando', role: 'warn' },
  failed: { label: 'Fallida', role: 'bad' },
};

export function WebhooksSalientes() {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();

  return (
    <div className={estilos.pagina}>
      <EncabezadoDePagina
        titulo="Avísale a tus sistemas"
        apoyo={<>Cada evento lleva la firma <code className="dato">X-Iaxti-Signature</code>. Verifícala con HMAC-SHA256 y el secreto del webhook. Si hay un fallo, reintentamos con espera creciente. Tras un día de fallos se desactiva el webhook y recibes un aviso.</>}
        className={diseno.cabecera}
      />
      {tenant ? (
        <WebhooksDelNegocio
          key={`${tenant}:${session?.user.id ?? ''}`}
          tenant={tenant}
          config={config}
          session={session}
        />
      ) : <p className="text-sm text-muted">Elige un negocio en el selector.</p>}
    </div>
  );
}

function WebhooksDelNegocio({ config, session, tenant }: Pick<ReturnType<typeof useSession>, 'config' | 'session'> & { tenant: string }) {
  const [estado, setEstado] = useState<EstadoWebhooks>({ tipo: 'cargando' });
  const [revision, setRevision] = useState(0);
  const [url, setUrl] = useState('');
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [creando, setCreando] = useState(false);
  const [errorCrear, setErrorCrear] = useState<Aviso | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const bloque = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([
      apiFetch<WebhookDto[]>(config, session, tenant, '/webhooks-salientes', { signal }),
      apiFetch<string[]>(config, session, tenant, '/webhooks-salientes/eventos', { signal }),
      apiFetch<EntregaDto[]>(config, session, tenant, '/webhooks-salientes/entregas', { signal }),
    ]).then(([webhooks, eventos, entregas]) => {
      if (!signal.aborted) setEstado({ tipo: 'listo', webhooks, eventos, entregas });
    }).catch((error: unknown) => {
      if (signal.aborted) return;
      setEstado({
        tipo: 'error',
        aviso: avisoDe(error),
        reintentable: !(error instanceof ApiError && (error.status === 401 || error.status === 403)),
      });
    });
    return () => controller.abort();
  }, [config, session, tenant, revision]);

  const recargar = () => setRevision((valor) => valor + 1);
  const reintentar = () => {
    bloque.current?.focus({ preventScroll: true });
    setEstado({ tipo: 'cargando' });
    recargar();
  };

  const puedeCrear = !!session && estado.tipo === 'listo' && !creando && !!url.trim() && elegidos.size > 0;

  async function crear(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!session || !puedeCrear) return;
    setCreando(true);
    setErrorCrear(null);
    try {
      await apiFetch(config, session, tenant, '/webhooks-salientes', {
        method: 'POST',
        body: JSON.stringify({ url, events: [...elegidos] }),
      });
      setUrl('');
      setElegidos(new Set());
      recargar();
    } catch (err) {
      setErrorCrear(avisoDe(err));
    } finally {
      setCreando(false);
    }
  }

  async function accion(path: string, init: RequestInit) {
    if (!session) return;
    setAviso(null);
    try {
      await apiFetch(config, session, tenant, path, init);
      recargar();
    } catch (err) {
      setAviso(mensajeDeError(err));
    }
  }

  const entregas = estado.tipo === 'listo' ? estado.entregas : [];

  return (
    <div ref={bloque} tabIndex={-1} aria-label="Webhooks salientes" role="region">
      {estado.tipo === 'error' ? (
        <div className="rounded-campo border border-warn-soft-br bg-warn-soft p-4 text-sm text-warn-text">
          <p role="alert">
            {estado.aviso.texto}
            {estado.aviso.rastro && <span className="dato mt-1 block break-all text-rotulo">{estado.aviso.rastro}</span>}
          </p>
          {estado.reintentable && (
            <Button variant="secundario" className="mt-3" onClick={reintentar}>Reintentar</Button>
          )}
        </div>
      ) : (
        <div className={estilos.composicion}>
          <section className={estilos.panel} aria-labelledby={`${id}-nuevo`}>
            <h2 id={`${id}-nuevo`} className={estilos.titulo}><Plus aria-hidden="true" /> Nuevo webhook</h2>
            {estado.tipo === 'cargando' ? (
              <Skeleton className="mt-3 h-28" role="status" aria-label="Cargando eventos" />
            ) : (
              <Formulario onSubmit={crear} aria-busy={creando}>
                <label className={`my-3 ${estilos.campo}`}>
                  URL del webhook
                  <Input
                    className="dato"
                    inputMode="url"
                    placeholder="https://tu-sistema.cl/hooks/iaxti"
                    value={url}
                    disabled={creando}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                </label>
                <fieldset className={estilos.catalogo} disabled={creando}>
                  <legend className="text-sm font-medium text-ink">
                    Eventos <span className="dato text-muted">({elegidos.size})</span>
                  </legend>
                  {estado.eventos.length ? (
                    <>
                      <p id={`${id}-ayuda`} className={estilos.ayuda}>Recorre la lista con Tab, las flechas o desplazándote en ella.</p>
                      <div
                        className={estilos.opciones}
                        role="region"
                        aria-label="Catálogo de eventos"
                        aria-describedby={`${id}-ayuda`}
                        tabIndex={0}
                      >
                        {estado.eventos.map((evento) => (
                          <button
                            key={evento}
                            type="button"
                            aria-pressed={elegidos.has(evento)}
                            className={`dato ${estilos.opcion}`}
                            onClick={() => setElegidos((previos) => {
                              const nuevos = new Set(previos);
                              if (nuevos.has(evento)) nuevos.delete(evento);
                              else nuevos.add(evento);
                              return nuevos;
                            })}
                          >
                            {evento}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : <p className={estilos.ayuda}>No hay eventos disponibles.</p>}
                </fieldset>
                <Button
                  type="submit"
                  variant="fantasma"
                  className={`${diseno.accion} ${diseno.accionPrincipal}`}
                  disabled={!puedeCrear}
                  data-testid="crear-webhook"
                >
                  <Plus aria-hidden="true" /> {creando ? 'Creando webhook…' : 'Crear webhook'}
                </Button>
                {errorCrear && (
                  <p role="alert" className="mt-2 text-sm text-bad-text">
                    {errorCrear.texto}
                    {errorCrear.rastro && <span className="dato mt-1 block break-all text-rotulo">{errorCrear.rastro}</span>}
                  </p>
                )}
              </Formulario>
            )}
          </section>

          <section className={estilos.panel} aria-labelledby={`${id}-lista`}>
            <h2 id={`${id}-lista`} className={estilos.titulo}><Webhook aria-hidden="true" /> Webhooks registrados</h2>
            {estado.tipo === 'cargando' ? (
              <Skeleton className="mt-3 h-16" role="status" aria-label="Cargando webhooks" />
            ) : estado.webhooks.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Todavía no hay webhooks.</p>
            ) : (
              <ul className="mt-2">
                {estado.webhooks.map((w) => (
                  <li key={w.id} className={`${estilos.fila} ${estilos.registro}`}>
                    <div className="min-w-0">
                      <p className="dato text-sm font-semibold text-ink">{w.url}</p>
                      <p className="dato text-muted">{w.events.join(' · ')}</p>
                      <p className="dato mt-1 break-all text-xs text-faint">firma: {w.secret}</p>
                      {w.disabledReason && (
                        <p className="mt-1 text-sm text-warn-text">Apagado: {w.disabledReason}</p>
                      )}
                    </div>
                    <div className={estilos.acciones}>
                      <Button
                        variant="fantasma"
                        size="chico"
                        onClick={() => void accion(`/webhooks-salientes/${w.id}/rotate`, { method: 'POST' })}
                      >
                        Rotar secreto
                      </Button>
                      {/* El apagado conserva la URL y su secreto. Borrar elimina el webhook (#480). */}
                      <Button
                        variant="quitar"
                        size="chico"
                        onClick={() => void accion(`/webhooks-salientes/${w.id}`, { method: 'DELETE' })}
                      >
                        Borrar
                      </Button>
                      <Switch
                        aria-label={`Activar ${w.url}`}
                        checked={w.active}
                        onCheckedChange={(v) =>
                          void accion(`/webhooks-salientes/${w.id}/active`, {
                            method: 'POST',
                            body: JSON.stringify({ active: v }),
                          })
                        }
                      />
                      <span className="text-xs text-muted" aria-hidden="true">{w.active ? 'Activo' : 'Apagado'}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {entregas.length > 0 && (
            <section className={`${estilos.panel} ${estilos.actividad}`} aria-labelledby={`${id}-entregas`}>
              <h2 id={`${id}-entregas`} className={estilos.titulo}><Activity aria-hidden="true" /> Últimas entregas</h2>
              <ul className="mt-2">
                {entregas.slice(0, 12).map((e) => (
                  <li key={e.id} className={`${estilos.fila} text-sm`}>
                    <Badge role={ESTADO_ENTREGA[e.status].role}>{ESTADO_ENTREGA[e.status].label}</Badge>
                    <span className="dato min-w-0 text-body">{e.eventName}</span>
                    {e.responseStatus !== null && (
                      <span className="dato text-faint">HTTP {e.responseStatus}</span>
                    )}
                    <span className="dato text-faint">intento {e.attempt}</span>
                    {e.status === 'failed' && (
                      <Button
                        variant="fantasma"
                        size="chico"
                        className="ml-auto"
                        onClick={() => void accion(`/webhooks-salientes/entregas/${e.id}/retry`, { method: 'POST' })}
                      >
                        Reintentar
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {aviso && <AvisoResultado>{aviso}</AvisoResultado>}
    </div>
  );
}
