'use client';

import { AvisoResultado, EncabezadoDePagina } from '@iaxti/ui/react';
import { Activity, KeyRound, Plus } from 'lucide-react';
import estilos from './accesos-integracion.module.css';
import diseno from './encabezado-de-trabajo.module.css';

import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Input, Skeleton, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch } from '../lib/api';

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

export function ApiKeys() {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const [keys, setKeys] = useState<KeyDto[] | null>(null);
  const [scopes, setScopes] = useState<string[]>([]);
  const [nombre, setNombre] = useState('');
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [vence, setVence] = useState('');
  const [tokenNuevo, setTokenNuevo] = useState<string | null>(null);
  const [consumo, setConsumo] = useState<ConsumoDto | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      const [nuevosKeys, nuevosScopes, nuevosConsumo] = await Promise.all([
        apiFetch<KeyDto[]>(config, session, tenant, '/apikeys'),
        apiFetch<string[]>(config, session, tenant, '/apikeys/scopes'),
        apiFetch<ConsumoDto>(config, session, tenant, '/api-usage').catch(() => null),
      ]);
      setKeys(nuevosKeys);
      setScopes(nuevosScopes);
      setConsumo(nuevosConsumo);
    } catch (err) {
      setAviso((err as Error).message);
      setKeys([]);
    }
  }, [config, session, tenant]);
  useEffect(() => void cargar(), [cargar]);

  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;

  const crear = async () => {
    if (!session) return;
    setAviso(null);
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
      await cargar();
    } catch (err) {
      setAviso((err as Error).message);
    }
  };

  const revocar = async (id: string) => {
    if (!session) return;
    try {
      await apiFetch(config, session, tenant, `/apikeys/${id}`, { method: 'DELETE' });
      await cargar();
    } catch (err) {
      setAviso((err as Error).message);
    }
  };

  return (
    <div className={estilos.pagina}>
      <EncabezadoDePagina
        titulo="Tus llaves de integración"
        apoyo={<>Conecta tus sistemas a IAxTi con llaves que respetan los permisos de tu cuenta. Usa el encabezado <code className="dato">X-Api-Key</code>.</>}
        className={diseno.cabecera}
      />

      {tokenNuevo && (
        <div className="mt-6 rounded-tarjeta border border-warn-soft-br bg-warn-soft p-6">
          <p className="rotulo">Cópialo AHORA — no lo verás de nuevo</p>
          <p className="dato mt-2 break-all rounded-campo border border-line bg-bg p-3 text-sm text-ink" data-testid="token-nuevo">
            {tokenNuevo}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              onClick={() => {
                void navigator.clipboard?.writeText(tokenNuevo);
              }}
            >
              Copiar
            </Button>
            <Button variant="secundario" onClick={() => setTokenNuevo(null)}>Ya lo guardé</Button>
          </div>
        </div>
      )}

      <div className={estilos.composicion}>
      <section className={estilos.panel} aria-label="Nueva llave">
        <h2 className={estilos.titulo}><Plus aria-hidden="true" /> Nueva llave</h2>
        <div className={estilos.campos}>
          <label className={estilos.campo}>
            Nombre de la llave
          <Input
            placeholder="Ej: Integración ERP"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
          </label>
          <label className={estilos.campo}>
            Expiración (opcional)
            <Input type="date" value={vence} onChange={(e) => setVence(e.target.value)} />
          </label>
        </div>
        <fieldset>
          <legend className="text-sm font-medium text-ink">Permisos <span className="dato text-muted">({elegidos.size})</span></legend>
          <div className={estilos.opciones}>
          {scopes.map((s) => {
            const activo = elegidos.has(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={activo}
                className={`dato ${estilos.opcion}`}
                onClick={() => {
                  const set = new Set(elegidos);
                  if (activo) set.delete(s);
                  else set.add(s);
                  setElegidos(set);
                }}
              >
                {s}
              </button>
            );
          })}
          </div>
        </fieldset>
        <Button
          variant="fantasma"
          className={`${diseno.accion} ${diseno.accionPrincipal}`}
          disabled={!nombre.trim() || elegidos.size === 0}
          data-testid="crear-apikey"
          onClick={() => void crear()}
        >
          <Plus aria-hidden="true" /> Crear llave
        </Button>
      </section>

      <section className={estilos.panel} aria-label="Llaves de este negocio">
        <h2 className={estilos.titulo}><KeyRound aria-hidden="true" /> Llaves</h2>
        {keys === null ? (
          <Skeleton className="mt-3 h-16" />
        ) : keys.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Todavía no hay llaves.</p>
        ) : (
          <ul className="mt-2 flex flex-col">
            {keys.map((k) => (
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
                {k.revokedAt ? (
                  <Badge role="neutral">Revocada</Badge>
                ) : (
                  <>
                    <Badge role="good">Activa</Badge>
                    <Button variant="fantasma" size="chico" onClick={() => void revocar(k.id)}>
                      Revocar
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {consumo && (
        <section className={`${estilos.panel} ${estilos.actividad}`} aria-label="Consumo de API">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className={estilos.titulo}><Activity aria-hidden="true" /> Consumo del mes</h2>
            {consumo.pct !== null && consumo.pct >= 80 && (
              <Badge role={consumo.pct >= 100 ? 'bad' : 'warn'}>Al {consumo.pct} %</Badge>
            )}
          </div>
          <p className="dato mt-2 text-3xl font-bold text-ink">
            {consumo.used.toLocaleString('es-CL')}
            {consumo.limit !== null && (
              <span className="text-lg text-muted"> / {consumo.limit.toLocaleString('es-CL')}</span>
            )}
          </p>
          {consumo.limit !== null && (
            <div className="mt-3 h-2 overflow-hidden rounded-boton bg-rest" role="progressbar" aria-label="Porcentaje de consumo mensual"
                 aria-valuenow={Math.min(consumo.pct ?? 0, 100)} aria-valuemin={0} aria-valuemax={100}>
              <div
                className={`h-full rounded-boton ${(consumo.pct ?? 0) >= 100 ? 'bg-bad' : (consumo.pct ?? 0) >= 80 ? 'bg-warn' : 'bg-action'}`}
                style={{ width: `${Math.min(consumo.pct ?? 0, 100)}%` }}
              />
            </div>
          )}
          {consumo.topEndpoints.length > 0 && (
            <ul className="mt-4 flex flex-col gap-1">
              {consumo.topEndpoints.slice(0, 5).map((e) => (
                <li key={e.endpoint} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="dato truncate text-muted">{e.endpoint}</span>
                  <span className="dato shrink-0 text-body">{e.n.toLocaleString('es-CL')}</span>
                </li>
              ))}
            </ul>
          )}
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
