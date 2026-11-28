'use client';

import { useEffect, useState } from 'react';
import { defineCatalog } from '@json-render/core';
import { createRenderer } from '@json-render/react';
import { schema } from '@json-render/react/schema';
import { z } from 'zod';
import { Button, useSession } from '@iaxti/ui/react';

const entero = new Intl.NumberFormat('es-CL');
const compacto = new Intl.NumberFormat('es-CL', { notation: 'compact', maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });
const fecha = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const consumoDiario = z.object({ clave: z.string(), tokensIn: z.number(), tokensOut: z.number() });
const respuesta = z.object({
  filas: z.array(consumoDiario.extend({
    ejecuciones: z.number(), fallidas: z.number(), costUsd: z.number(),
  })),
});

const catalogo = defineCatalog(schema, {
  components: {
    Tablero: { props: z.object({}), description: 'Resumen y gráfico de IA' },
    Indicadores: { props: z.object({}), description: 'Indicadores del período' },
    Indicador: { props: z.object({ titulo: z.string(), valor: z.string(), detalle: z.string() }), description: 'Métrica registrada' },
    Consumo: { props: z.object({ dias: z.array(consumoDiario) }), description: 'Tokens por día UTC' },
  },
  actions: {},
});

const TableroDeConsumo = createRenderer(catalogo, {
  Tablero: ({ children }) => <div className="grid min-w-0 gap-4">{children}</div>,
  Indicadores: ({ children }) => <dl className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">{children}</dl>,
  Indicador: ({ element: { props } }) => (
    <div className="min-w-0 rounded-tarjeta border border-line bg-raised p-3 sm:p-5">
      <dt className="text-sm text-muted">{props.titulo}</dt>
      <dd className="mt-1 break-words font-mono text-lg font-semibold tabular-nums text-ink sm:text-2xl">{props.valor}</dd>
      <dd className="mt-1 text-xs text-muted">{props.detalle}</dd>
    </div>
  ),
  Consumo: ({ element: { props: { dias } } }) => {
    const maximo = Math.max(1, ...dias.map((d) => d.tokensIn + d.tokensOut));
    const primera = dias[0]?.clave;
    const ultima = dias.at(-1)?.clave;
    const textoFecha = (clave: string) => fecha.format(new Date(clave + 'T00:00:00Z'));
    return (
      <section aria-labelledby="consumo-ia" className="min-w-0 rounded-tarjeta border border-line bg-raised p-4 sm:p-5">
        <h2 id="consumo-ia" className="text-lg font-semibold text-ink">Tokens por día</h2>
        <p className="text-sm text-muted">Entrada y salida · UTC</p>
        <div aria-hidden="true" className="mt-4 flex items-center gap-4 text-xs text-muted">
          <span className="flex items-center gap-2"><i className="size-2 bg-action" /> Entrada</span>
          <span className="flex items-center gap-2"><i className="size-2 bg-line-strong" /> Salida</span>
        </div>
        <div aria-hidden="true" className="mt-3 flex items-stretch gap-2">
          <div className="flex w-11 shrink-0 flex-col justify-between text-right font-mono text-xs text-muted">
            <span>{compacto.format(maximo)}</span>
            <span>{compacto.format(maximo / 2)}</span>
            <span>0</span>
          </div>
          <div className="flex h-36 min-w-0 flex-1 items-end gap-px border-b border-line sm:gap-1">
            {dias.map((d) => (
              <div key={d.clave} className="flex h-full min-w-0 flex-1 flex-col-reverse" title={`${textoFecha(d.clave)}: ${entero.format(d.tokensIn + d.tokensOut)} tokens`}>
                <span className="bg-action" style={{ height: `${100 * d.tokensIn / maximo}%` }} />
                <span className="bg-line-strong" style={{ height: `${100 * d.tokensOut / maximo}%` }} />
              </div>
            ))}
          </div>
        </div>
        {primera && ultima && <div aria-hidden="true" className="dato mt-2 flex pl-[3.25rem] justify-between text-xs text-muted"><span>{textoFecha(primera)}</span><span>{textoFecha(ultima)}</span></div>}
        <details className="mt-4 border-t border-line pt-3">
          <summary className="cursor-pointer py-2 text-sm text-ink">Ver datos por día</summary>
          <table className="w-full text-right text-sm">
            <caption className="sr-only">Consumo de tokens por día, UTC</caption>
            <thead><tr className="text-muted"><th scope="col" className="text-left">Día</th><th scope="col">Entrada</th><th scope="col">Salida</th></tr></thead>
            <tbody>{dias.map((d) => (
              <tr key={d.clave} className="dato border-t border-line">
                <th scope="row" className="py-1.5 text-left font-normal"><time dateTime={d.clave}>{textoFecha(d.clave)}</time></th>
                <td>{entero.format(d.tokensIn)}</td><td>{entero.format(d.tokensOut)}</td>
              </tr>
            ))}</tbody>
          </table>
        </details>
      </section>
    );
  },
});

type Fila = z.infer<typeof respuesta>['filas'][number];
type Lectura = { ventana: number; filas: Fila[]; hasta: string };
const DIA = 86_400_000;

function prepararTablero({ filas, hasta, ventana }: Lectura) {
  const totales = filas.reduce((a, f) => ({
    entrada: a.entrada + f.tokensIn, salida: a.salida + f.tokensOut,
    costo: a.costo + f.costUsd, ejecuciones: a.ejecuciones + f.ejecuciones,
    fallidas: a.fallidas + f.fallidas,
  }), { entrada: 0, salida: 0, costo: 0, ejecuciones: 0, fallidas: 0 });
  const porDia = new Map(filas.map((f) => [f.clave, f]));
  // El rango de la API es móvil. Primer y último día UTC pueden ser parciales.
  const fin = Date.parse(hasta + 'T00:00:00Z');
  const dias = Array.from({ length: ventana + 1 }, (_, i) => {
    const clave = new Date(fin - (ventana - i) * DIA).toISOString().slice(0, 10);
    const fila = porDia.get(clave);
    return { clave, tokensIn: fila?.tokensIn ?? 0, tokensOut: fila?.tokensOut ?? 0 };
  });
  return {
    root: 'tablero',
    elements: {
      tablero: { type: 'Tablero', props: {}, children: ['indicadores', 'consumo'] },
      indicadores: { type: 'Indicadores', props: {}, children: ['entrada', 'salida', 'costo', 'ejecuciones'] },
      entrada: { type: 'Indicador', props: { titulo: 'Tokens de entrada', valor: entero.format(totales.entrada), detalle: 'Enviados a los modelos' } },
      salida: { type: 'Indicador', props: { titulo: 'Tokens de salida', valor: entero.format(totales.salida), detalle: 'Generados por los modelos' } },
      costo: { type: 'Indicador', props: { titulo: 'Costo de IA', valor: usd.format(totales.costo), detalle: 'USD registrados' } },
      ejecuciones: { type: 'Indicador', props: { titulo: 'Ejecuciones', valor: entero.format(totales.ejecuciones), detalle: `${entero.format(totales.fallidas)} fallidas` } },
      consumo: { type: 'Consumo', props: { dias } },
    },
  };
}

export function UsoDeIa() {
  const { session, config } = useSession();
  const token = session?.access_token;
  const [ventana, setVentana] = useState(30);
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState<{ token: string; ventana: number; intento: number; lectura?: Lectura; error?: string }>();
  const actual = resultado?.token === token && resultado?.ventana === ventana && resultado.intento === intento ? resultado : undefined;

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const llave = { token, ventana, intento };
    const hasta = new Date().toISOString().slice(0, 10);
    void fetch(`${config.apiUrl}/v1/platform/ia?groupBy=dia&dias=${ventana}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: controller.signal,
    }).then(async (res) => {
      if (res.status === 403) {
        if (!controller.signal.aborted) setResultado({ ...llave, error: 'Tu cuenta no tiene acceso a las métricas de plataforma.' });
        return;
      }
      if (!res.ok) throw new Error();
      const { filas } = respuesta.parse(await res.json());
      if (!controller.signal.aborted) setResultado({ ...llave, lectura: { filas, ventana, hasta } });
    }).catch(() => {
      if (!controller.signal.aborted) setResultado({ ...llave, error: 'No pudimos cargar el consumo de IA. Vuelve a intentar.' });
    });
    return () => controller.abort();
  }, [config.apiUrl, intento, token, ventana]);

  return (
    <section aria-labelledby="uso-ia" className="min-w-0 space-y-4" aria-busy={!actual}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="uso-ia" className="text-xl font-semibold text-ink">Uso de inteligencia artificial</h2>
          <p className="text-sm text-muted">Consumo registrado en toda la plataforma.</p>
        </div>
        <div role="group" aria-label="Período" className="flex flex-wrap gap-1.5">
          {[7, 30, 90].map((n) => (
            <Button key={n} variant={ventana === n ? 'soft' : 'fantasma'} aria-pressed={ventana === n} onClick={() => setVentana(n)}>{n} días</Button>
          ))}
        </div>
      </div>
      {!actual && <p role="status" className="rounded-tarjeta border border-line bg-raised p-4 text-muted">Cargando consumo de IA…</p>}
      {actual?.error && <div className="rounded-tarjeta border border-line bg-raised p-4"><p role="alert">{actual.error}</p><Button variant="secundario" className="mt-2" onClick={() => setIntento((n) => n + 1)}>Volver a intentar</Button></div>}
      {actual?.lectura && (actual.lectura.filas.length
        ? <TableroDeConsumo spec={prepararTablero(actual.lectura)} />
        : <p className="rounded-tarjeta border border-line bg-raised p-4 text-muted">No hay ejecuciones registradas en estos {ventana} días.</p>)}
    </section>
  );
}
