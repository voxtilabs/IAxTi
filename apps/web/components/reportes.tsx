'use client';

import { useState } from 'react';
import {
  Activity, ArrowDownRight, ArrowUpRight, Bot, CalendarCheck, CalendarClock, CalendarDays,
  CalendarRange, ChartColumn, CheckCheck, ChevronRight, Clock3, CreditCard, Inbox, MessageSquare,
  MessagesSquare, ReceiptText, RefreshCw, Send, Target, type LucideIcon,
} from 'lucide-react';
import {
  AvisoResultado, Badge, Button, EncabezadoDePagina, EstadoVacio, GraficoCierre,
  Skeleton, Tabs, TabsList, TabsTrigger,
} from '@iaxti/ui/react';
import dynamic from 'next/dynamic';
import { EmbudoDeVentas } from './embudo-de-ventas';
import { PreguntaALosNumeros } from './pregunta-a-los-numeros';
import { useReporte } from './use-reporte';
import { fmtClp } from '../lib/api';
import { compararCifras, costoMostrable, diasDelReporte, fechaReporte, rangoCorto, type Comparacion } from '../lib/reportes';
import diseno from './encabezado-de-trabajo.module.css';
import estilos from './reportes.module.css';

/**
 * El gráfico se carga cuando hace falta, no antes (#525).
 *
 * Recharts pesa ~150 kB y esta es la única pantalla que lo usa. Importándolo
 * derecho, la primera carga de reportes pasaba de 499 a 648 kB — y el motivo por
 * el que estos gráficos estaban escritos a mano era justamente el peso, así que
 * pagarlo en silencio habría sido cambiar un problema por otro.
 *
 * Diferirlo no cuesta nada aquí: la pantalla ya muestra esqueletos mientras pide
 * los datos, así que el gráfico nunca es lo primero que se ve. `ssr: false`
 * porque el trazado necesita medir el ancho del contenedor, que en el servidor
 * no existe: renderizarlo allá da un gráfico de cero píxeles que después salta.
 */
const GraficoSeries = dynamic(
  () => import('@iaxti/ui/react/grafico').then((m) => m.GraficoSeries),
  {
    ssr: false,
    // Del alto exacto del gráfico, para que la página no dé un salto al llegar.
    loading: () => <Skeleton className="h-[220px] w-full" />,
  },
);

const RANGOS = [
  { dias: 7, Icono: CalendarClock },
  { dias: 30, Icono: CalendarDays },
  { dias: 90, Icono: CalendarRange },
];
const numero = new Intl.NumberFormat('es-CL');
function fmtSeg(seg: number | null): string {
  if (seg === null) return '—';
  if (seg < 60) return `${seg} s`;
  if (seg < 3600) return `${Math.round(seg / 60)} min`;
  return `${(seg / 3600).toFixed(1)} h`;
}

function Cifra({ rotulo, valor, definicion, alerta, icono: Icono, comparacion }: {
  rotulo: string; valor: string; definicion?: string; alerta?: boolean; icono: LucideIcon;
  comparacion?: Comparacion;
}) {
  return <article className={estilos.metrica} title={definicion}>
    <h3 className={estilos.etiqueta}><Icono aria-hidden="true" /><span>{rotulo}</span></h3>
    <strong className={`${estilos.valor} font-mono ${alerta ? 'text-warn-text' : 'text-ink'}`}>{valor}</strong>
    {/* La flecha va con `aria-hidden` y el texto dice «más» o «menos»: un
        lector de pantalla que anuncia «flecha arriba 18 %» no transmite si eso
        es bueno. Y el color tampoco alcanza solo —es la misma razón por la que
        el texto lleva la dirección escrita. */}
    {comparacion && <p className={`${estilos.variacion} ${
      comparacion.tono === 'good' ? 'text-good-text' : comparacion.tono === 'bad' ? 'text-bad-text' : 'text-muted'
    }`}>
      {comparacion.sube !== null && (comparacion.sube
        ? <ArrowUpRight aria-hidden="true" className="inline size-3" />
        : <ArrowDownRight aria-hidden="true" className="inline size-3" />)}
      {' '}{comparacion.texto}
    </p>}
    {definicion && <details className={`${estilos.definicion} ${estilos.desplegable}`}>
      <summary><ChevronRight aria-hidden="true" />Qué mide</summary>
      <p>{definicion}</p>
    </details>}
  </article>;
}

export function Reportes() {
  const [dias, setDias] = useState(30);
  const { tenant, datos, rango, actualizado, cargando, aviso, reintentar } = useReporte(dias);
  const m = datos?.metrics;
  const d = datos?.definiciones;
  const serie = datos ? diasDelReporte(datos.porDia, rango.from, rango.to) : [];
  /**
   * Los costos en pesos (#796). `costoMostrable` devuelve cadena vacía cuando
   * el campo no viene —API vieja durante un despliegue—, y ahí se cae al
   * dólar de antes: una cifra sin convertir es mejor que una pantalla muerta.
   */
  const costoMeta = costoMostrable(datos?.costos?.meta, 2);
  const costoIa = costoMostrable(datos?.costos?.ia, 3);
  // Las tarjetas comparan contra el período anterior que trae la API, con sus
  // fechas a la vista: «18 % más que 1–7 oct» se puede verificar, «18 % más
  // que antes» obliga a confiar.
  const anterior = datos?.anterior;
  const comparar = (actual: number | null, antes: number | null, mejorEsMenos = false) =>
    anterior
      ? compararCifras(actual, antes, {
          comparable: anterior.comparable,
          mejorEsMenos,
          rango: rangoCorto(anterior.from, anterior.to),
        })
      : undefined;
  const movimiento = serie.some((dia) => dia.conversaciones > 0 || dia.resueltas > 0 || dia.oportunidades > 0);
  const etiquetas = serie.map((dia) => fechaReporte(dia.day));

  return <section className={`mx-auto max-w-5xl ${estilos.pagina}`} aria-label="Reportes del negocio">
    <EncabezadoDePagina
      titulo="Cómo va el negocio"
      className={estilos.cabecera}
      accion={
        <Tabs value={String(dias)} onValueChange={(v) => setDias(Number(v))}>
          <TabsList className={estilos.periodos} aria-label="Período del reporte">
            {RANGOS.map(({ dias, Icono }) => <TabsTrigger key={dias} value={String(dias)}>
              <Icono aria-hidden="true" />{dias} días
            </TabsTrigger>)}
          </TabsList>
        </Tabs>
      }
    />
    <div className={estilos.metadatos}>
      <p className={estilos.descripcion}>Conversaciones, resultados y recursos.</p>
      <div className={estilos.actualizacion}>
        <span role="status">{cargando ? 'Actualizando datos…' : actualizado ? `Actualizado ${actualizado.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
        <Button variant="fantasma" size="chico" className={`${diseno.accion} ${estilos.actualizar}`} aria-label="Actualizar reportes" onClick={reintentar} disabled={cargando || !tenant}>
          <RefreshCw aria-hidden="true" className="size-4" /> Actualizar
        </Button>
      </div>
    </div>
    {aviso && <div className="mt-3"><AvisoResultado tono="error" persistente>{aviso} Puedes volver a intentar con Actualizar.</AvisoResultado></div>}
    {!tenant ? <p className="mt-4 text-muted">Elige un negocio en el selector.</p> : !datos || !m || !d ? (
      cargando && <div className={estilos.flujo} aria-label="Cargando reportes"><div className={estilos.metricas}>{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-28" />)}</div><Skeleton className="h-80" /></div>
    ) : <div className={estilos.flujo} aria-busy={cargando}>
      <div className={estilos.metricas}>
        <Cifra rotulo="Conversaciones" valor={numero.format(m.conversaciones_nuevas)} definicion={d.conversaciones_nuevas} icono={MessagesSquare}
          comparacion={comparar(m.conversaciones_nuevas, anterior?.metrics.conversaciones_nuevas ?? null)} />
        <Cifra rotulo="Resueltas" valor={numero.format(m.resueltas)} definicion={d.resueltas} icono={CheckCheck}
          comparacion={comparar(m.resueltas, anterior?.metrics.resueltas ?? null)} />
        {/* Esta NO lleva comparación, y es a propósito: «ahora» es una foto de
            este instante, no un total del período. Compararla contra los
            treinta días anteriores sería comparar un semáforo con un promedio
            —y la API tampoco devuelve un anterior para ella—. */}
        <Cifra rotulo="Sin responder ahora" valor={numero.format(datos.sinResponderAhora)} definicion={d.sin_responder_ahora} alerta={datos.sinResponderAhora > 0} icono={MessageSquare} />
        <Cifra rotulo="1ª respuesta (mediana)" valor={fmtSeg(datos.primeraRespuesta.medianaSeg)} icono={Clock3}
          comparacion={comparar(datos.primeraRespuesta.medianaSeg, anterior?.primeraRespuesta.medianaSeg ?? null, true)}
          definicion={`${d.primera_respuesta} (${datos.primeraRespuesta.muestras} conversaciones medidas; p90 ${fmtSeg(datos.primeraRespuesta.p90Seg)})`} />
      </div>

      <section className={estilos.bloque} aria-label="Evolución de conversaciones">
        <div className={estilos.encabezadoBloque}>
          <div><h2 className={estilos.tituloBloque}><Activity aria-hidden="true" />El ritmo de tus conversaciones</h2>
            <p className={estilos.apoyoBloque}>Nuevas y resueltas, día a día. Las líneas comparten la misma escala.</p></div>
          <Badge role="neutral">{fechaReporte(rango.from)} – {fechaReporte(rango.to)}</Badge>
        </div>
        {!movimiento ? <EstadoVacio compacto conMarca className={`mt-4 ${diseno.vacio}`} titulo="Todavía no hay movimiento en este período"
          descripcion="Aquí verás cómo evolucionan las conversaciones y oportunidades cuando tu equipo empiece a atender. También puedes elegir un período más amplio arriba."
          accion={{ etiqueta: 'Abrir la bandeja', href: '/bandeja', icono: <Inbox /> }} /> : <>
          <GraficoSeries key={`${tenant}/${dias}`} titulo="Conversaciones nuevas y resueltas por día" etiquetas={etiquetas}
            series={[{ nombre: 'Conversaciones', valores: serie.map((x) => x.conversaciones), tono: 'action' },
              { nombre: 'Resueltas', valores: serie.map((x) => x.resueltas), tono: 'good' }]} />
          <details className={`mt-2 ${estilos.desplegable}`}>
            <summary><ChevronRight aria-hidden="true" />Ver datos por día</summary>
            <div className={`mt-3 ${estilos.tablaDesplazable}`} tabIndex={0} role="region" aria-label="Datos por día">
              <table className={`w-full text-left text-xs ${estilos.tabla} ${estilos.tablaDiaria}`}>
                <caption className="sr-only">Conversaciones, resueltas y oportunidades del {fechaReporte(rango.from)} al {fechaReporte(rango.to)}</caption>
                <thead><tr>{['Día', 'Conversaciones', 'Resueltas', 'Oportunidades'].map((label) => <th className="p-2" key={label} scope="col">{label}</th>)}</tr></thead>
                <tbody>{serie.map((x) => <tr className="border-t border-line" key={x.day}><th className="p-2 font-mono font-normal" scope="row">{fechaReporte(x.day)}</th>{[x.conversaciones, x.resueltas, x.oportunidades].map((valor, i) => <td className="p-2 font-mono" key={i}>{numero.format(valor)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </details>
        </>}
      </section>

      <div className={estilos.reparto}>
        <section className={`${estilos.bloque} ${estilos.panelCierre}`} aria-label="Resultados comerciales">
          <div>
            <h2 className={estilos.tituloBloque}><Target aria-hidden="true" />De oportunidad a resultado</h2>
            <p className={estilos.apoyoBloque} title={d.tasa_cierre}>Ganadas sobre las oportunidades cerradas del período.</p>
          </div>
          <div className={estilos.cierre}>
            <GraficoCierre ganadas={m.ganadas ?? 0} perdidas={m.perdidas ?? 0} tasa={datos.tasaCierre} />
            <dl className={estilos.cifrasCierre}>
              <div className={estilos.filaCierre}><dt>Ganadas</dt><dd className="font-mono font-semibold text-good-text">{numero.format(m.ganadas ?? 0)}</dd></div>
              <div className={estilos.filaCierre}><dt>Perdidas</dt><dd className="font-mono">{numero.format(m.perdidas ?? 0)}</dd></div>
              <div className={estilos.valorGanado}><dt className="text-muted">Valor ganado</dt><dd className="font-mono" title={d.valor_ganado_clp}>{fmtClp(m.valor_ganado_clp)}</dd></div>
            </dl>
          </div>
          <p className="mt-4 text-xs text-muted">Las resueltas y ganadas pueden haberse iniciado antes del rango. No representan un embudo de las conversaciones nuevas.</p>
        </section>
        <section className={estilos.bloque} aria-label="Oportunidades creadas">
          <div className={estilos.encabezadoBloque}>
            <div><h2 className={estilos.tituloBloque}><ChartColumn aria-hidden="true" />Oportunidades que llegan</h2>
              <p className={estilos.apoyoBloque}>Oportunidades creadas por día.</p></div>
            <strong className={`${estilos.totalOportunidades} font-mono`} title={d.oportunidades_creadas}>{numero.format(m.oportunidades_creadas)}</strong>
          </div>
          <GraficoSeries key={`${tenant}/${dias}`} titulo="Oportunidades creadas por día" etiquetas={etiquetas}
            series={[{ nombre: 'Oportunidades', valores: serie.map((x) => x.oportunidades), tono: 'warn' }]} />
        </section>
      </div>

      <EmbudoDeVentas from={rango.from} to={rango.to} />

      <section aria-label="Recursos y actividad">
        <h2 className={estilos.tituloBloque}><Activity aria-hidden="true" />Recursos y actividad</h2>
        <div className={`mt-3 ${estilos.metricas} ${estilos.recursos}`}>
          <Cifra rotulo="Mensajes enviados" icono={Send} valor={numero.format(m.mensajes_enviados)} definicion={d.mensajes_enviados} />
          <Cifra rotulo="Uso de IA" icono={Bot} valor={numero.format(m.ia_ejecuciones)}
            definicion={`${d.ia_ejecuciones} Costo estimado: ${costoIa.valor || `USD ${m.ia_costo_usd.toFixed(3)}`}. ${costoIa.nota}`.trim()} />
          <Cifra rotulo="Costo Meta" icono={ReceiptText}
            valor={costoMeta.valor || (m.costo_meta_usd > 0 ? `USD ${m.costo_meta_usd.toFixed(2)}` : '—')}
            definicion={`${d.costo_meta_usd} ${costoMeta.nota}`.trim()} />
          <Cifra rotulo="Citas" icono={CalendarCheck} valor={m.citas_agendadas > 0 ? numero.format(m.citas_agendadas) : '—'} definicion={d.citas_agendadas} />
          <Cifra rotulo="Pagos" icono={CreditCard} valor={m.pagos_recibidos_clp > 0 ? fmtClp(m.pagos_recibidos_clp) : '—'} definicion={d.pagos_recibidos_clp} />
        </div>
      </section>
      <div className={estilos.ayuda}><PreguntaALosNumeros key={tenant} conMarca={movimiento} /></div>
    </div>}
  </section>;
}
