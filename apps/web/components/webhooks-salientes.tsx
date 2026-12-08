'use client';

import { AvisoResultado, EncabezadoDePagina } from '@iaxti/ui/react';
import { Activity, Plus, Webhook } from 'lucide-react';
import estilos from './accesos-integracion.module.css';
import diseno from './encabezado-de-trabajo.module.css';

import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Input, Skeleton, Switch, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch } from '../lib/api';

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

const ESTADO_ENTREGA: Record<EntregaDto['status'], { label: string; role: 'good' | 'warn' | 'bad' }> = {
  ok: { label: 'Entregada', role: 'good' },
  pending: { label: 'Reintentando', role: 'warn' },
  failed: { label: 'Fallida', role: 'bad' },
};

export function WebhooksSalientes() {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const [webhooks, setWebhooks] = useState<WebhookDto[] | null>(null);
  const [eventos, setEventos] = useState<string[]>([]);
  const [entregas, setEntregas] = useState<EntregaDto[]>([]);
  const [url, setUrl] = useState('');
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      const [nuevosWebhooks, nuevosEventos, nuevosEntregas] = await Promise.all([
        apiFetch<WebhookDto[]>(config, session, tenant, '/webhooks-salientes'),
        apiFetch<string[]>(config, session, tenant, '/webhooks-salientes/eventos'),
        apiFetch<EntregaDto[]>(config, session, tenant, '/webhooks-salientes/entregas'),
      ]);
      setWebhooks(nuevosWebhooks);
      setEventos(nuevosEventos);
      setEntregas(nuevosEntregas);
    } catch (err) {
      setAviso((err as Error).message);
      setWebhooks([]);
    }
  }, [config, session, tenant]);
  useEffect(() => void cargar(), [cargar]);

  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;

  const accion = async (path: string, init?: RequestInit) => {
    if (!session) return;
    setAviso(null);
    try {
      await apiFetch(config, session, tenant, path, init);
      await cargar();
    } catch (err) {
      setAviso((err as Error).message);
    }
  };

  return (
    <div className={estilos.pagina}>
      <EncabezadoDePagina
        titulo="Avísale a tus sistemas"
        apoyo={<>Cada evento lleva la firma <code className="dato">X-Iaxti-Signature</code>. Verifícala con HMAC-SHA256 y el secreto del webhook. Si hay un fallo, reintentamos con espera creciente. Tras un día de fallos se desactiva el webhook y recibes un aviso.</>}
        className={diseno.cabecera}
      />

      <div className={estilos.composicion}>
      <section className={estilos.panel} aria-label="Nuevo webhook">
        <h2 className={estilos.titulo}><Plus aria-hidden="true" /> Nuevo webhook</h2>
        <label className={`my-3 ${estilos.campo}`}>
          URL del webhook
          <Input className="dato" placeholder="https://tu-sistema.cl/hooks/iaxti" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <fieldset>
          <legend className="text-sm font-medium text-ink">Eventos <span className="dato text-muted">({elegidos.size})</span></legend>
          <div className={estilos.opciones}>
          {eventos.map((ev) => {
            const activo = elegidos.has(ev);
            return (
              <button
                key={ev}
                type="button"
                aria-pressed={activo}
                className={`dato ${estilos.opcion}`}
                onClick={() => {
                  const set = new Set(elegidos);
                  if (activo) set.delete(ev);
                  else set.add(ev);
                  setElegidos(set);
                }}
              >
                {ev}
              </button>
            );
          })}
          </div>
        </fieldset>
        <Button
          variant="fantasma"
          className={`${diseno.accion} ${diseno.accionPrincipal}`}
          disabled={!url.trim() || elegidos.size === 0}
          data-testid="crear-webhook"
          onClick={() =>
            void accion('/webhooks-salientes', {
              method: 'POST',
              body: JSON.stringify({ url, events: [...elegidos] }),
            }).then(() => {
              setUrl('');
              setElegidos(new Set());
            })
          }
        >
          <Plus aria-hidden="true" /> Crear webhook
        </Button>
      </section>

      <section className={estilos.panel} aria-label="Webhooks de este negocio">
        <h2 className={estilos.titulo}><Webhook aria-hidden="true" /> Webhooks</h2>
        {webhooks === null ? (
          <Skeleton className="mt-3 h-16" />
        ) : webhooks.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Todavía no hay webhooks.</p>
        ) : (
          <ul className="mt-2 flex flex-col">
            {webhooks.map((w) => (
              <li key={w.id} className={`${estilos.fila} ${estilos.registro}`}>
                  <div className="min-w-0 flex-1">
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
                  {/* Borrar uno (#480). `DELETE /webhooks-salientes/:id`
                      existe desde #71 y no la llamaba nadie: el apagado
                      deja la URL y su secreto guardados, y un endpoint que
                      ya no es nuestro no debería quedarse en la base. */}
                  <Button
                    variant="fantasma"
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
                  <span className="text-xs text-muted">{w.active ? 'Activo' : 'Apagado'}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {entregas.length > 0 && (
        <section className={`${estilos.panel} ${estilos.actividad}`} aria-label="Últimas entregas">
          <h2 className={estilos.titulo}><Activity aria-hidden="true" /> Últimas entregas</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {entregas.slice(0, 12).map((e) => (
              <li key={e.id} className={`${estilos.fila} text-sm`}>
                <Badge role={ESTADO_ENTREGA[e.status].role}>{ESTADO_ENTREGA[e.status].label}</Badge>
                <span className="dato truncate text-body">{e.eventName}</span>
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

      {aviso && (
        <AvisoResultado>
          {aviso}
        </AvisoResultado>
      )}
    </div>
  );
}
