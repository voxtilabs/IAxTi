'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { AvisoResultado, Badge, Button, Skeleton, useSession } from '@iaxti/ui/react';
import { ChevronDown, Gauge, History } from 'lucide-react';
import { useSelectedTenant } from './tenant-switcher';
import { ApiError, apiFetch, avisoDe, fmtClp, type Aviso } from '../lib/api';
import estilos from './estado-y-consumo-ia.module.css';
import { useCarga } from './use-carga';

// Consumo de IA (#52): asistencias para el equipo, pesos para quien
// supervisa el gasto — siempre visible en la configuración, en mono.

interface UsoDto {
  used: number;
  limit: number | null;
  pct: number | null;
  exhausted: boolean;
  economicoConfigurado: boolean;
  costUsdMonth?: number;
  costClpMonth?: number;
  usdClpRate?: number;
  porDia?: Array<{ day: string; costUsd: number; executions: number }>;
}

/** Una corrida del asistente, como la devuelve `GET /agents/executions`. */
interface CorridaDto {
  id: string;
  task: string;
  model: string;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  latencyMs: number | null;
  status: string;
  createdAt: string;
  /**
   * Qué herramientas consultó (#699).
   *
   * La columna existía desde el primer día guardando `[]` y nadie la escribía ni
   * la leía. Es el dato que distingue una respuesta con el precio real de una
   * inventada, y es exactamente lo que se busca cuando el asistente dice algo
   * raro: si lo consultó o lo dijo de memoria.
   */
  herramientas: string[];
}

export function ConsumoIA() {
  const tenant = useSelectedTenant();
  const idTitulo = useId();

  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;
  return (
    <section className={`max-w-seccion ${estilos.consumo}`} aria-labelledby={idTitulo}>
      <h2 id={idTitulo} className={estilos.consumoTitulo}>
        <Gauge aria-hidden="true" />
        Consumo del asistente
      </h2>
      <ConsumoDelNegocio key={tenant} tenant={tenant} />
    </section>
  );
}

function ConsumoDelNegocio({ tenant }: { tenant: string }) {
  const { carga, reintentar } = useCarga<UsoDto | null>('/agents/usage');

  if (carga.estado === 'sin-permiso') {
    return <p className={estilos.notaMetrica}>No tienes permiso para consultar el consumo de IA.</p>;
  }
  if (carga.estado === 'falla') {
    return (
      <div>
        <AvisoResultado tono="error" persistente>
          {carga.aviso.texto}
          {carga.aviso.rastro && <span className="dato mt-1 block text-xs">{carga.aviso.rastro}</span>}
        </AvisoResultado>
        <Button className="mt-2" variant="secundario" size="chico" onClick={reintentar}>
          Reintentar
        </Button>
      </div>
    );
  }
  if (carga.estado !== 'ok') {
    return <Skeleton className={estilos.consumoEsqueleto} role="status" aria-label="Cargando el consumo de IA" />;
  }
  const uso = carga.dato;
  if (!uso) return <p className={estilos.notaMetrica}>Todavía no hay datos de consumo.</p>;

  const pct = uso.pct ?? 0;
  const pctVisible = Math.max(0, Math.min(pct, 100));

  return (
    <>
      <div className={estilos.metricas}>
        <div className={estilos.metrica}>
          <div className={estilos.metricaEncabezado}>
            <h3>Asistencias este mes</h3>
            {uso.exhausted ? (
              <Badge className={estilos.etiqueta} role={uso.economicoConfigurado ? 'warn' : 'bad'}>
                {uso.economicoConfigurado ? 'Al 100 % — modo económico' : 'Cuota completa'}
              </Badge>
            ) : pct >= 80 ? (
              <Badge className={estilos.etiqueta} role="warn">Al {pct} %</Badge>
            ) : null}
          </div>
          <p className={estilos.valor}>
            {uso.used}
            {uso.limit !== null && <span> / {uso.limit}</span>}
          </p>
          {uso.limit !== null && (
            <div
              className={estilos.progreso}
              role="progressbar"
              aria-label="Porcentaje de asistencias del mes"
              aria-valuenow={pctVisible}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={pct >= 100 ? 'bg-bad' : pct >= 80 ? 'bg-warn' : 'bg-action'}
                style={{ width: `${pctVisible}%` }}
              />
            </div>
          )}
          <p className={estilos.notaMetrica}>
            El tope lo define tu plan{uso.exhausted && !uso.economicoConfigurado ? ' — al completarlo, el asistente descansa hasta el próximo ciclo.' : '.'}
          </p>
        </div>

        {uso.costClpMonth !== undefined && (
          <div className={estilos.metrica}>
            <h3>Costo estimado del mes</h3>
            <p className={estilos.valor}>{fmtClp(uso.costClpMonth)}</p>
            <p className={estilos.notaMetrica}>
              USD {uso.costUsdMonth?.toFixed(4)} · tipo de cambio {uso.usdClpRate}
            </p>
          </div>
        )}
      </div>

      {uso.costClpMonth !== undefined && (
        <>
          {uso.porDia && uso.porDia.length > 0 && (
            <table className={estilos.tablaDiaria} aria-label="Consumo de IA por día">
              <thead>
                <tr>
                  <th scope="col">Día</th>
                  <th scope="col">Corridas</th>
                  <th scope="col">USD</th>
                </tr>
              </thead>
              <tbody>
                {uso.porDia.map((d) => (
                  <tr key={d.day}>
                    <td className="dato"><time dateTime={d.day}>{d.day}</time></td>
                    <td className="dato">{d.executions}</td>
                    <td className="dato">{d.costUsd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <HistorialDeCorridas tenant={tenant} />
        </>
      )}
    </>
  );
}

function HistorialDeCorridas({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const [corridas, setCorridas] = useState<CorridaDto[] | null>(null);
  const [error, setError] = useState<{ aviso: Aviso; reintentable: boolean } | null>(null);
  const solicitudActual = useRef<AbortController | null>(null);

  useEffect(() => {
    const solicitud = solicitudActual;
    return () => solicitud.current?.abort();
  }, []);

  const cargarCorridas = async () => {
    if (!session || solicitudActual.current) return;
    const solicitud = new AbortController();
    solicitudActual.current = solicitud;
    setError(null);
    try {
      const resultado = await apiFetch<CorridaDto[] | null>(config, session, tenant, '/agents/executions', {
        signal: solicitud.signal,
      });
      if (!solicitud.signal.aborted) setCorridas(resultado ?? []);
    } catch (err) {
      if (!solicitud.signal.aborted) {
        setError({ aviso: avisoDe(err), reintentable: !(err instanceof ApiError && err.status === 403) });
      }
    } finally {
      solicitudActual.current = null;
    }
  };

  return (
    <details className={estilos.corridas} onToggle={(evento) => {
      if (!evento.currentTarget.open || error) return;
      if (corridas === null) void cargarCorridas();
    }}>
      <summary className={estilos.verCorridas}>
        <History aria-hidden="true" />
        Ver las últimas corridas, una por una
        <ChevronDown aria-hidden="true" className={estilos.chevron} />
      </summary>
      {error ? (
        <div className="mt-2">
          <AvisoResultado tono="error" persistente>
            {error.aviso.texto}
            {error.aviso.rastro && <span className="dato mt-1 block text-xs">{error.aviso.rastro}</span>}
          </AvisoResultado>
          {error.reintentable && (
            <Button className="mt-2" variant="secundario" size="chico" onClick={() => void cargarCorridas()}>
              Reintentar historial
            </Button>
          )}
        </div>
      ) : corridas === null ? (
        <p role="status" className="mt-2 text-sm text-muted">Buscando…</p>
      ) : corridas.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Todavía no hay corridas registradas.</p>
      ) : (
        <table className={estilos.tablaCorridas} aria-label="Últimas corridas de IA" role="table">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Cuándo</th>
              <th scope="col" role="columnheader">Para qué</th>
              <th scope="col" role="columnheader">Modelo</th>
              <th scope="col" role="columnheader">Tokens</th>
              <th scope="col" role="columnheader">Demoró</th>
              <th scope="col" role="columnheader">USD</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {corridas.map((c) => (
              <tr key={c.id} role="row">
                <td role="cell" className="dato">
                  <span className={estilos.etiquetaCorrida} aria-hidden="true">Cuándo</span>
                  <time dateTime={c.createdAt}>
                    {new Date(c.createdAt).toLocaleString('es-CL', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </td>
                <td role="cell" className="text-body">
                  <span className={estilos.etiquetaCorrida} aria-hidden="true">Para qué</span>
                  {c.task}
                  {/* Una corrida que falló cuesta igual: verla entre
                      las buenas es lo que explica un costo que no
                      calza con lo que se ve en la bandeja. */}
                  {c.status !== 'ok' && (
                    <span className="ml-2 text-rotulo text-bad-text">{c.status}</span>
                  )}
                  {/* De dónde sacó lo que dijo (#699). Sin esto, una
                      respuesta consultada y una inventada se ven igual en
                      esta tabla. */}
                  {c.herramientas?.length ? (
                    <span className="mt-0.5 block text-rotulo text-muted">
                      consultó {c.herramientas.join(', ')}
                    </span>
                  ) : null}
                </td>
                <td role="cell" className="text-body">
                  <span className={estilos.etiquetaCorrida} aria-hidden="true">Modelo</span>
                  {c.model}
                </td>
                <td role="cell" className="dato">
                  <span className={estilos.etiquetaCorrida} aria-hidden="true">Tokens</span>
                  {c.tokensIn === null && c.tokensOut === null
                    ? '—'
                    : `${c.tokensIn ?? 0} + ${c.tokensOut ?? 0}`}
                </td>
                <td role="cell" className="dato">
                  <span className={estilos.etiquetaCorrida} aria-hidden="true">Demoró</span>
                  {c.latencyMs === null ? '—' : `${(c.latencyMs / 1000).toFixed(1)} s`}
                </td>
                <td role="cell" className="dato">
                  <span className={estilos.etiquetaCorrida} aria-hidden="true">USD</span>
                  {c.costUsd === null ? '—' : c.costUsd.toFixed(4)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}
