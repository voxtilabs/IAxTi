'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import { AvisoResultado, Badge, Skeleton, useSession } from '@iaxti/ui/react';
import { ChevronDown, Gauge, History } from 'lucide-react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, fmtClp } from '../lib/api';
import operacion from './ajustes-de-operacion.module.css';
import estilos from './estado-y-consumo-ia.module.css';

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
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const [uso, setUso] = useState<UsoDto | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  /** Las corridas una por una; se piden al abrir el detalle, no antes. */
  const [corridas, setCorridas] = useState<CorridaDto[] | null>(null);
  const idTitulo = useId();

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      setUso(await apiFetch<UsoDto>(config, session, tenant, '/agents/usage'));
    } catch (err) {
      setAviso((err as Error).message);
    }
  }, [config, session, tenant]);
  useEffect(() => void cargar(), [cargar]);

  const cargarCorridas = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      setCorridas(await apiFetch<CorridaDto[]>(config, session, tenant, '/agents/executions'));
    } catch (err) {
      setAviso((err as Error).message);
      setCorridas([]);
    }
  }, [config, session, tenant]);

  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;
  if (aviso) {
    return (
      <AvisoResultado persistente>
        {aviso}
      </AvisoResultado>
    );
  }
  if (!uso) return <Skeleton className={estilos.consumoEsqueleto} />;

  const pct = uso.pct ?? 0;

  return (
    <section className={estilos.consumo} aria-labelledby={idTitulo}>
      <h3 id={idTitulo} className={estilos.consumoTitulo}>
        <Gauge aria-hidden="true" />
        Consumo del asistente
      </h3>

      <div className={estilos.metricas}>
        <div className={estilos.metrica}>
          <div className={estilos.metricaEncabezado}>
            <h4>Asistencias este mes</h4>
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
              aria-valuenow={Math.min(pct, 100)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={pct >= 100 ? 'bg-bad' : pct >= 80 ? 'bg-warn' : 'bg-action'}
                style={{ width: `${Math.min(pct, 100)}%` }}
              />
            </div>
          )}
          <p className={estilos.notaMetrica}>
            Cada respuesta, clasificación o sugerencia del asistente usa una asistencia. El tope lo
            define tu plan{uso.exhausted && !uso.economicoConfigurado ? ' — al completarlo, el asistente descansa hasta el próximo ciclo.' : '.'}
          </p>
        </div>

        {uso.costClpMonth !== undefined && (
          <div className={estilos.metrica}>
            <h4>Costo estimado del mes</h4>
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
          {/* Las corridas una por una (#460).
              `GET /agents/executions` existía desde #49 y no la llamaba
              nadie: el agregado por día dice CUÁNTO, y cuando algo sale
              caro o lento lo que hace falta es cuál. Acá está el trace,
              que es con lo que se busca en Grafana. */}
          <details className={`${operacion.corridas} ${estilos.corridas}`}>
            <summary
              className={estilos.verCorridas}
              onClick={() => {
                if (corridas === null) void cargarCorridas();
              }}
            >
              <History aria-hidden="true" />
              Ver las últimas corridas, una por una
              <ChevronDown aria-hidden="true" className={estilos.chevron} />
            </summary>
            {corridas === null ? (
              <p className="mt-2 text-sm text-muted">Buscando…</p>
            ) : corridas.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Todavía no hay corridas registradas.</p>
            ) : (
              <table className={operacion.tablaCorridas} aria-label="Últimas corridas de IA" role="table">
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
                        <span className={operacion.etiquetaCorrida} aria-hidden="true">Cuándo</span>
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
                        <span className={operacion.etiquetaCorrida} aria-hidden="true">Para qué</span>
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
                        <span className={operacion.etiquetaCorrida} aria-hidden="true">Modelo</span>
                        {c.model}
                      </td>
                      <td role="cell" className="dato">
                        <span className={operacion.etiquetaCorrida} aria-hidden="true">Tokens</span>
                        {c.tokensIn === null && c.tokensOut === null
                          ? '—'
                          : `${c.tokensIn ?? 0} + ${c.tokensOut ?? 0}`}
                      </td>
                      <td role="cell" className="dato">
                        <span className={operacion.etiquetaCorrida} aria-hidden="true">Demoró</span>
                        {c.latencyMs === null ? '—' : `${(c.latencyMs / 1000).toFixed(1)} s`}
                      </td>
                      <td role="cell" className="dato">
                        <span className={operacion.etiquetaCorrida} aria-hidden="true">USD</span>
                        {c.costUsd === null ? '—' : c.costUsd.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </details>
        </>
      )}
    </section>
  );
}
