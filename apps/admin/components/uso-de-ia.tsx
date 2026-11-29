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
  Tablero: ({ children }) => <div className="turno-tablero">{children}</div>,
  Indicadores: ({ children }) => <dl className="turno-balance" aria-label="Balance del período">{children}</dl>,
  Indicador: ({ element: { props } }) => (
    <div>
      <dt>{props.titulo}</dt>
      <dd className="turno-numero">{props.valor}</dd>
      <dd className="turno-detalle">{props.detalle}</dd>
    </div>
  ),
  Consumo: ({ element: { props: { dias } } }) => <SerieDeTokens dias={dias} />,
});

type ConsumoDiario = z.infer<typeof consumoDiario>;
const anchoSerie = 1000;
const altoSerie = 248;
const textoFecha = (clave: string) => fecha.format(new Date(clave + 'T00:00:00Z'));

function SerieDeTokens({ dias }: { dias: ConsumoDiario[] }) {
  const [indice, setIndice] = useState(dias.length - 1);
  const dia = dias[indice];
  const maximo = Math.max(1, ...dias.flatMap(({ tokensIn, tokensOut }) => [tokensIn, tokensOut]));
  const x = (i: number) => 4 + (anchoSerie - 8) * i / Math.max(1, dias.length - 1);
  const y = (valor: number) => altoSerie - 4 - (altoSerie - 8) * valor / maximo;
  const puntos = (tipo: 'tokensIn' | 'tokensOut') =>
    dias.map((d, i) => `${x(i)},${y(d[tipo])}`).join(' ');
  if (!dia) return null;

  return (
    <section aria-labelledby="consumo-ia" className="turno-serie">
      <div className="turno-serie-cabecera">
        <h2 id="consumo-ia">Tokens por día</h2>
        <div aria-hidden="true" className="turno-leyenda">
          <span data-serie="entrada">Entrada</span>
          <span data-serie="salida">Salida</span>
        </div>
      </div>
      <div className="turno-grafica" aria-hidden="true">
        <div className="turno-eje turno-numero">
          <span>{compacto.format(maximo)}</span>
          <span>{compacto.format(maximo / 2)}</span>
          <span>0</span>
        </div>
        <svg viewBox={`0 0 ${anchoSerie} ${altoSerie}`} preserveAspectRatio="none">
          {[4, altoSerie / 2, altoSerie - 4].map((linea) => (
            <line key={linea} x1="0" x2={anchoSerie} y1={linea} y2={linea} className="turno-guia" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1={x(indice)} x2={x(indice)} y1="4" y2={altoSerie - 4} className="turno-guia-dia" vectorEffect="non-scaling-stroke" />
          <polyline points={puntos('tokensOut')} className="turno-linea-salida" vectorEffect="non-scaling-stroke" />
          <polyline points={puntos('tokensIn')} className="turno-linea-entrada" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="turno-fechas turno-numero">
          <span>{textoFecha(dias[0].clave)}</span><span>{textoFecha(dias[dias.length - 1].clave)} UTC</span>
        </div>
      </div>
      <div className="turno-lector">
        <label htmlFor="turno-dia">Día de consulta</label>
        <input id="turno-dia" type="range" min={0} max={dias.length - 1} value={indice}
          onChange={(evento) => setIndice(Number(evento.target.value))}
          aria-valuetext={`${textoFecha(dia.clave)} UTC`}
        />
        <output htmlFor="turno-dia">
          <time dateTime={dia.clave}>{textoFecha(dia.clave)}</time>
          <span><b className="turno-numero">{entero.format(dia.tokensIn)}</b> entrada</span>
          <span><b className="turno-numero">{entero.format(dia.tokensOut)}</b> salida</span>
        </output>
      </div>
      <details className="turno-datos">
        <summary>Ver datos por día</summary>
        <table className="w-full text-right text-sm">
          <caption className="sr-only">Consumo de tokens por día, UTC</caption>
          <thead><tr className="text-muted"><th scope="col" className="text-left">Día</th><th scope="col">Entrada</th><th scope="col">Salida</th></tr></thead>
          <tbody>{dias.map((d) => (
            <tr key={d.clave} className="turno-numero border-t border-line">
              <th scope="row" className="py-1.5 text-left font-normal"><time dateTime={d.clave}>{textoFecha(d.clave)}</time></th>
              <td>{entero.format(d.tokensIn)}</td><td>{entero.format(d.tokensOut)}</td>
            </tr>
          ))}</tbody>
        </table>
      </details>
    </section>
  );
}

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
      tablero: { type: 'Tablero', props: {}, children: ['consumo', 'indicadores'] },
      indicadores: { type: 'Indicadores', props: {}, children: ['total', 'entrada', 'salida', 'costo', 'ejecuciones'] },
      total: { type: 'Indicador', props: { titulo: 'Tokens del período', valor: entero.format(totales.entrada + totales.salida), detalle: 'Entrada más salida' } },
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
    <section aria-labelledby="uso-ia" className="turno-consumo" aria-busy={!actual}>
      <div className="turno-consumo-cabecera">
        <div>
          <h2 id="uso-ia">Uso de inteligencia artificial</h2>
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
