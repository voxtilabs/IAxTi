'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Activity, KeyRound, Plus } from 'lucide-react';
import { AvisoResultado, Badge, Button, EncabezadoDePagina, Formulario, Input, Skeleton, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { ApiError, apiFetch, avisoDe, mensajeDeError, type Aviso } from '../lib/api';
import estilos from './accesos-integracion.module.css';
import diseno from './encabezado-de-trabajo.module.css';

// API keys (#24, SPEC §7/§8): el cliente se integra solo. El token se ve
// UNA vez (en mono, con el aviso de copiarlo AHORA); acá después solo
// queda el nombre, los scopes y el último uso.

interface ConsumoDto {
  limit: number | null;
  used: number;
  pct: number | null;
  porDia: Array<{ day: string; n: number }>;
  topEndpoints: Array<{ endpoint: string; n: number }>;
}

interface KeyDto {
  id: string;
  name: string;
  scopes: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

type EstadoLlaves =
  | { tipo: 'cargando' }
  | { tipo: 'listo'; keys: KeyDto[]; scopes: string[]; consumo: ConsumoDto | null }
  | { tipo: 'error'; aviso: Aviso; reintentable: boolean };

export function ApiKeys() {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();

  return (
    <div className={estilos.pagina}>
      <EncabezadoDePagina
        titulo="Tus llaves de integración"
        apoyo={<>Conecta tus sistemas a IAxTi con llaves que respetan los permisos de tu cuenta. Usa el encabezado <code className="dato">X-Api-Key</code>.</>}
        className={diseno.cabecera}
      />
      {tenant ? (
        <LlavesDelNegocio
          key={`${tenant}:${session?.user.id ?? ''}`}
          tenant={tenant}
          config={config}
          session={session}
        />
      ) : <p className="text-sm text-muted">Elige un negocio en el selector.</p>}
    </div>
  );
}

function LlavesDelNegocio({ config, session, tenant }: Pick<ReturnType<typeof useSession>, 'config' | 'session'> & { tenant: string }) {
  const [estado, setEstado] = useState<EstadoLlaves>({ tipo: 'cargando' });
  const [revision, setRevision] = useState(0);
  const [nombre, setNombre] = useState('');
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [vence, setVence] = useState('');
  const [tokenNuevo, setTokenNuevo] = useState<string | null>(null);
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
      apiFetch<KeyDto[]>(config, session, tenant, '/apikeys', { signal }),
      apiFetch<string[]>(config, session, tenant, '/apikeys/scopes', { signal }),
      apiFetch<ConsumoDto>(config, session, tenant, '/api-usage', { signal }).catch(() => null),
    ]).then(([keys, scopes, consumo]) => {
      if (!signal.aborted) setEstado({ tipo: 'listo', keys, scopes, consumo });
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

  const puedeCrear = !!session && estado.tipo === 'listo' && !creando && !!nombre.trim() && elegidos.size > 0;

  async function crear(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!session || !puedeCrear) return;
    setCreando(true);
    setErrorCrear(null);
    try {
      const res = await apiFetch<{ token: string }>(config, session, tenant, '/apikeys', {
        method: 'POST',
        body: JSON.stringify({
          name: nombre,
          scopes: [...elegidos],
          expiresAt: vence || undefined,
        }),
      });
      setTokenNuevo(res.token);
      setNombre('');
      setElegidos(new Set());
      setVence('');
      recargar();
    } catch (err) {
      setErrorCrear(avisoDe(err));
    } finally {
      setCreando(false);
    }
  }

  async function revocar(idLlave: string) {
    if (!session) return;
    setAviso(null);
    try {
      await apiFetch(config, session, tenant, `/apikeys/${idLlave}`, { method: 'DELETE' });
      recargar();
    } catch (err) {
      setAviso(mensajeDeError(err));
    }
  }

  const consumo = estado.tipo === 'listo' ? estado.consumo : null;

  return (
    <div ref={bloque} tabIndex={-1} aria-label="Accesos de API" role="region">
      {tokenNuevo && (
        <div className="mb-4 rounded-tarjeta border border-warn-soft-br bg-warn-soft p-4">
          <p className="rotulo" role="status">Cópialo AHORA — no lo verás de nuevo</p>
          <p className="dato mt-2 break-all rounded-campo border border-line bg-bg p-3 text-sm text-ink" data-testid="token-nuevo">
            {tokenNuevo}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => void navigator.clipboard?.writeText(tokenNuevo)}>Copiar</Button>
            <Button variant="secundario" onClick={() => setTokenNuevo(null)}>Ya lo guardé</Button>
          </div>
        </div>
      )}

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
          <section className={estilos.panel} aria-labelledby={`${id}-nueva`}>
            <h2 id={`${id}-nueva`} className={estilos.titulo}><Plus aria-hidden="true" /> Nueva llave</h2>
            {estado.tipo === 'cargando' ? (
              <Skeleton className="mt-3 h-28" role="status" aria-label="Cargando permisos" />
            ) : (
              <Formulario onSubmit={crear} aria-busy={creando}>
                <div className={`${estilos.campos} ${estilos.camposLlave}`}>
                  <label className={estilos.campo}>
                    Nombre de la llave
                    <Input
                      placeholder="Ej: Integración ERP"
                      value={nombre}
                      disabled={creando}
                      onChange={(e) => setNombre(e.target.value)}
                    />
                  </label>
                  <label className={estilos.campo}>
                    Expiración (opcional)
                    <Input type="date" value={vence} disabled={creando} onChange={(e) => setVence(e.target.value)} />
                  </label>
                </div>
                <fieldset className={estilos.catalogo} disabled={creando}>
                  <legend className="text-sm font-medium text-ink">
                    Permisos <span className="dato text-muted">({elegidos.size})</span>
                  </legend>
                  {estado.scopes.length ? (
                    <>
                      <p id={`${id}-ayuda`} className={estilos.ayuda}>Recorre la lista con Tab, las flechas o desplazándote en ella.</p>
                      <div
                        className={estilos.opciones}
                        role="region"
                        aria-label="Catálogo de permisos"
                        aria-describedby={`${id}-ayuda`}
                        tabIndex={0}
                      >
                        {estado.scopes.map((scope) => (
                          <button
                            key={scope}
                            type="button"
                            aria-pressed={elegidos.has(scope)}
                            className={`dato ${estilos.opcion}`}
                            onClick={() => setElegidos((previos) => {
                              const nuevos = new Set(previos);
                              if (nuevos.has(scope)) nuevos.delete(scope);
                              else nuevos.add(scope);
                              return nuevos;
                            })}
                          >
                            {scope}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : <p className={estilos.ayuda}>No hay permisos disponibles.</p>}
                </fieldset>
                <Button
                  type="submit"
                  variant="fantasma"
                  className={`${diseno.accion} ${diseno.accionPrincipal}`}
                  disabled={!puedeCrear}
                  data-testid="crear-apikey"
                >
                  <Plus aria-hidden="true" /> {creando ? 'Creando llave…' : 'Crear llave'}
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
            <h2 id={`${id}-lista`} className={estilos.titulo}><KeyRound aria-hidden="true" /> Llaves</h2>
            {estado.tipo === 'cargando' ? (
              <Skeleton className="mt-3 h-16" role="status" aria-label="Cargando llaves" />
            ) : estado.keys.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Todavía no hay llaves.</p>
            ) : (
              <ul className="mt-2">
                {estado.keys.map((k) => (
                  <li key={k.id} className={estilos.fila}>
                    <div className="min-w-0 flex-[1_1_160px]">
                      <p className="text-sm font-semibold text-ink">{k.name}</p>
                      <p className="dato text-muted">
                        {k.scopes.length} permisos
                        {k.lastUsedAt
                          ? ` · último uso ${new Date(k.lastUsedAt).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
                          : ' · sin uso todavía'}
                        {k.expiresAt && ` · vence ${new Date(k.expiresAt).toLocaleDateString('es-CL')}`}
                      </p>
                    </div>
                    <div className={estilos.acciones}>
                      {k.revokedAt ? (
                        <Badge role="neutral">Revocada</Badge>
                      ) : (
                        <>
                          <Badge role="good">Activa</Badge>
                          <Button variant="quitar" size="chico" onClick={() => void revocar(k.id)}>
                            Revocar
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {consumo && (
            <section className={`${estilos.panel} ${estilos.actividad}`} aria-labelledby={`${id}-consumo`}>
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 id={`${id}-consumo`} className={estilos.titulo}><Activity aria-hidden="true" /> Consumo del mes</h2>
                {consumo.pct !== null && consumo.pct >= 80 && (
                  <Badge role={consumo.pct >= 100 ? 'bad' : 'warn'}>Al {consumo.pct} %</Badge>
                )}
              </div>
              <p className="dato mt-2 text-3xl font-semibold text-ink">
                {consumo.used.toLocaleString('es-CL')}
                {consumo.limit !== null && (
                  <span className="text-lg text-muted"> / {consumo.limit.toLocaleString('es-CL')}</span>
                )}
              </p>
              {consumo.limit !== null && (
                <div
                  className="mt-3 h-2 overflow-hidden rounded-boton bg-rest"
                  role="progressbar"
                  aria-label="Porcentaje de consumo mensual"
                  aria-valuenow={Math.min(consumo.pct ?? 0, 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`h-full rounded-boton ${(consumo.pct ?? 0) >= 100 ? 'bg-bad' : (consumo.pct ?? 0) >= 80 ? 'bg-warn' : 'bg-action'}`}
                    style={{ width: `${Math.min(consumo.pct ?? 0, 100)}%` }}
                  />
                </div>
              )}
              {consumo.topEndpoints.length > 0 && (
                <ul className="mt-4">
                  {consumo.topEndpoints.slice(0, 5).map((e) => (
                    <li key={e.endpoint} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="dato min-w-0 text-muted [overflow-wrap:anywhere]">{e.endpoint}</span>
                      <span className="dato shrink-0 text-body">{e.n.toLocaleString('es-CL')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      {aviso && <AvisoResultado>{aviso}</AvisoResultado>}
    </div>
  );
}
