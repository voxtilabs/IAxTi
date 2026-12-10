'use client';

import { AvisoResultado, EncabezadoDePagina } from '@iaxti/ui/react';
import { FichaOportunidad } from './ficha-oportunidad';

import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type SyntheticEvent } from 'react';
import Link from 'next/link';
import { BookmarkPlus, ChevronLeft, ChevronRight, CircleCheck, CircleX, Columns3, Inbox, List, ListFilter, UserRound } from 'lucide-react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { Badge, Button, DataTable, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EstadoVacio, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger, type ColumnDef, type RowSelectionState, type SortingState, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from '../tenant-switcher';
import {
  apiFetch,
  fmtClp,
  type DealCardDto,
  type LossReasonDto,
  type PipelineDto,
  type EmbudoDto,
  type SavedFilterDto,
  type StageDto,
  mensajeDeError,
} from '../../lib/api';

import { crmClient } from '@iaxti/sdk';
import { EtiquetarSeleccion } from './etiquetar-seleccion';
import estilos from './oportunidades.module.css';

// Oportunidades (#33, SPEC §10/§29): tablero Kanban por pipeline con
// arrastre (motivo al retroceder, lista de motivos al perder) y lista con
// filtros guardados por usuario. Cursor SIEMPRE; a 360 px las columnas
// se deslizan. "Estancada" es texto, no solo color (§29).

interface Columna {
  items: DealCardDto[];
  cursor: string | null;
  cargando: boolean;
}

interface MovimientoPendiente {
  deal: DealCardDto;
  desde: StageDto;
  hasta: StageDto;
}

const detenerPropagacion = (evento: SyntheticEvent) => evento.stopPropagation();

/** El overlay usa el mismo contenido de la tarjeta sin botones ni enlaces. */
function CuerpoTarjeta({ deal, onAbrir }: {
  deal: DealCardDto;
  onAbrir?: (evento: MouseEvent<HTMLButtonElement>) => void;
}) {
  const nombre = deal.contactName ?? deal.contactPhone;
  const monto = deal.currency === 'UF' && deal.value !== null ? `UF ${deal.value}` : fmtClp(deal.valueClp);
  const contacto = nombre && <><UserRound aria-hidden="true" /><span>{nombre}</span></>;

  return (
    <>
      {onAbrir ? (
        <button type="button" className={estilos.tituloTarjeta} onClick={onAbrir}
          onMouseDown={detenerPropagacion} onTouchStart={detenerPropagacion}>
          {deal.title}
        </button>
      ) : <p className={estilos.tituloTarjeta}>{deal.title}</p>}
      {contacto && (onAbrir ? (
        <Link href={`/contactos/${deal.contactId}`} className={estilos.contacto}
          onClick={detenerPropagacion} onMouseDown={detenerPropagacion} onTouchStart={detenerPropagacion}>
          {contacto}
        </Link>
      ) : <p className={estilos.contacto}>{contacto}</p>)}
      <div className={estilos.pieTarjeta}>
        <span className={estilos.montoTarjeta}>{monto}</span>
        <QueHayQueHacer deal={deal} />
      </div>
    </>
  );
}

/**
 * La tarjeta arrastrable (#1367).
 *
 * El arrastre HTML5 nativo que había (#33) solo existía para el ratón: los
 * eventos `dragstart`/`drop` no se disparan con un dedo, así que en el
 * celular —desde donde se entra al tablero por diseño— mover una
 * oportunidad era imposible, y sin foco en la tarjeta tampoco había
 * teclado. dnd-kit trae el tactil y el teclado con MENOS código que el
 * `dataTransfer` a mano (ADR-0035).
 *
 * El arrastre convive con el clic que abre la ficha y con el gesto táctil
 * de desplazamiento del tablero.
 */
function TarjetaDeal({
  deal,
  onAbrir,
  abierta,
}: {
  deal: DealCardDto;
  onAbrir: () => void;
  abierta: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: deal.id });
  const referenciar = useCallback((nodo: HTMLElement | null) => {
    setNodeRef(nodo);
    setActivatorNodeRef(nodo);
  }, [setNodeRef, setActivatorNodeRef]);
  return (
    <article
      ref={referenciar}
      {...attributes}
      /* dnd-kit etiqueta la tarjeta como `button`, pero el título ADENTRO es
         un botón y el contacto un enlace: un botón dentro de otro botón no
         es HTML válido y el lector de pantalla lo anuncia dos veces. Sin el
         rol queda un elemento enfocable y arrastrable —el `tabIndex` y el
         `aria-roledescription` los pone `attributes`— sin duplicar la
         interacción. */
      role={undefined}
      {...listeners}
      onClick={onAbrir}
      className={`${estilos.tarjeta}${isDragging ? ' opacity-40' : ''}`}
      data-abierta={abierta}
    >
      <CuerpoTarjeta deal={deal} onAbrir={(e) => {
        e.stopPropagation();
        onAbrir();
      }} />
    </article>
  );
}

/**
 * Lo próximo que hay que hacer con esta oportunidad (#1302).
 *
 * Esto es lo que separa un tablero que se LEE de uno con el que se TRABAJA, y
 * era la queja del dueño: «las tarjetas dicen poco», «no se puede trabajar
 * desde ahí». El dato estaba en `activities` desde la migración 0003 y no lo
 * leía nadie.
 *
 * Si hay algo atrasado y estancado, se muestra lo accionable.
 * «Atrasada» nombra algo que alguien dejó pasar
 * ayer; «estancada» nombra que hace rato que no se mueve. Lo que la ranura
 * no alcanza a mostrar va entero en la ficha de la oportunidad (#1301).
 *
 * ## Texto, no solo color
 *
 * SPEC §29 lo pide para «Estancada» y vale igual acá: el color no puede ser
 * el único portador de significado. Cada estado dice su palabra.
 *
 * ## El estado viene calculado del servidor
 *
 * `estado` y `dias` NO se calculan acá. El navegador no conoce
 * `tenants.timezone` —está medido en `lib/reportes.ts`— así que no puede
 * contestar «¿vence hoy?» sin inventarse una zona, y entre las 21:00 y la
 * medianoche chilenas UTC ya es mañana: una tarea de hoy se vería atrasada
 * todas las noches.
 */
export function QueHayQueHacer({ deal }: { deal: DealCardDto }) {
  // Una cerrada no tiene «próximo paso»: lo que le quedara pendiente dejó de
  // ser una pendiente el día que se ganó o se perdió.
  if (deal.status !== 'open') return null;

  const prox = deal.proximaActividad;
  if (prox?.estado === 'atrasada') {
    return (
      <Badge role="bad">
        Atrasada {prox.dias} {prox.dias === 1 ? 'día' : 'días'}
      </Badge>
    );
  }
  if (prox?.estado === 'hoy') return <Badge role="warn">Vence hoy</Badge>;
  if (deal.stalled) return <Badge role="warn">Estancada</Badge>;
  if (prox?.estado === 'proxima') {
    return (
      <span className="shrink-0 text-xs text-muted">
        En <span className="dato">{prox.dias}</span> {prox.dias === 1 ? 'día' : 'días'}
      </span>
    );
  }
  if (prox?.estado === 'sin_fecha') {
    return <span className="shrink-0 text-xs text-muted">Sin fecha</span>;
  }
  /* Sin nada agendado: el estado más común al empezar y el que más importa.
     Es la tarjeta de la que nadie se está haciendo cargo, y es literalmente
     lo que el tablero no sabía decir. En apagado y no en etiqueta: si el
     negocio recién arranca lo dirían todas, y una pantalla entera de
     etiquetas no señala nada. */
  return <span className="shrink-0 text-xs text-muted">Sin agendar</span>;
}

/**
 * Sobre cuántas está midiendo el embudo (#1303).
 *
 * Una sola frase, y es la que las cabeceras no pueden decir solas: que las
 * pérdidas de cada columna se cuentan sobre TODO el historial y no sobre lo
 * que hay en pantalla. Sin eso, el «de 30» de la cabecera se confunde con el
 * conteo de la columna, que está tres líneas más arriba y dice otra cosa.
 *
 * ## Lo que esta frase decía de más
 *
 * Decía también en qué etapa se cae más —«Se cae más en Nuevo: 3 perdidas»—
 * y era repetir lo que la cabecera de esa misma columna ya muestra. Con un
 * solo embudo abierto es literalmente la misma frase dos veces en la misma
 * pantalla; con varios, es el mismo dato que el lector tiene delante.
 *
 * Lo cazó el techo de prosa (#1157): la pantalla llegó a 26 palabras con un
 * techo de 16. La guarda tenía razón por el motivo correcto — no era que
 * sobrara texto, era que sobraba un dato repetido.
 *
 * Se calla entera sin oportunidades: sin datos no hay embudo, y una línea
 * que diga «sobre 0» es ruido que ocupa alto.
 */
/**
 * Las cifras de arriba del tablero (Mesón, #1346).
 *
 * El prototipo traía tres; acá van las dos que el producto SABE: lo que está
 * en juego —la suma de las etapas abiertas, con su barra en el mismo orden que
 * las columnas— y lo ganado. Salen de `/deals/resumen`, el mismo que pone el
 * dinero en cada cabecera, y sin resumen no se dibujan: una cifra que miente es
 * peor que ninguna. «Cerró el asistente solo» y «vs el mes anterior» no se
 * muestran porque ese dato no existe todavía.
 *
 * El azul va en la etapa abierta más avanzada —la que está por cerrarse—; las
 * demás en grises del marco. Pocas palabras: la pantalla tiene techo de prosa.
 */
/** Lo de `GET /deals/resumen` → `ganado`: mes y día ya vienen en la zona del negocio. */
interface GanadoDelMes {
  esteMesClp: number;
  mesAnteriorClp: number;
  mes: number;
  dia: number;
  mesAnteriorCompleto: boolean;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * «Ganado» es el del MES contra el mes anterior cortado en el mismo día
 * (#1346). Antes sumaba todo lo ganado alguna vez: una cifra que solo crece
 * no dice cómo vas. Se muestran los dos montos y no un porcentaje: contra un
 * mes anterior en cero, «+∞ %» sería una métrica inventada.
 */
export function comparacionDelMes(g: GanadoDelMes): { titulo: string; contra: string } {
  const anterior = MESES[(g.mes + 10) % 12]!;
  const Anterior = anterior[0]!.toUpperCase() + anterior.slice(1);
  return {
    titulo: `Ganado en ${MESES[g.mes - 1]}`,
    contra: g.mesAnteriorCompleto ? `${Anterior} completo` : `${Anterior}, del 1 al ${g.dia}`,
  };
}

function CifrasDelEmbudo({
  etapas,
  resumen,
  ganadoMes,
}: {
  etapas: StageDto[];
  resumen: Record<string, { cuantas: number; totalClp: number }>;
  ganadoMes: GanadoDelMes | null;
}) {
  const abiertas = etapas.filter((e) => e.type === 'open' && resumen[e.id]);
  const ganadas = etapas.filter((e) => e.type === 'won' && resumen[e.id]);
  const enJuego = abiertas.reduce((s, e) => s + resumen[e.id].totalClp, 0);
  const ganado = ganadas.reduce((s, e) => s + resumen[e.id].totalClp, 0);
  const hayMes = ganadoMes !== null && (ganadoMes.esteMesClp > 0 || ganadoMes.mesAnteriorClp > 0);
  if (enJuego === 0 && ganado === 0 && !hayMes) return null;
  const ultimaConDinero = [...abiertas].reverse().find((e) => resumen[e.id].totalClp > 0)?.id;
  // Tres grises del marco, de claro a hondo; el azul lo lleva una sola.
  const tonos = ['bg-line', 'bg-line-strong', 'bg-faint'];
  return (
    // Solo desde 640 px: en el celular el tablero necesita el alto
    // (el-embudo-en-el-tablero pide > 400 px) y cada cabecera ya trae su total.
    <div className={`mt-3 hidden shrink-0 gap-2 sm:grid sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] ${estilos.resumen}`}>
      <section aria-label="En juego" className={`border border-line ${estilos.total}`}>
        <p className="text-dato text-muted">En juego</p>
        <p className={`font-mono leading-none tabular-nums text-ink ${estilos.monto}`}>{fmtClp(enJuego)}</p>
        {enJuego > 0 && (
          <div className="mt-3 flex h-3 gap-0.5 overflow-hidden rounded" aria-hidden>
            {abiertas.filter((e) => resumen[e.id].totalClp > 0).map((e, i) => (
              <span
                key={e.id}
                title={`${e.name}: ${fmtClp(resumen[e.id].totalClp)}`}
                style={{ flexGrow: resumen[e.id].totalClp }}
                className={e.id === ultimaConDinero ? 'bg-action' : tonos[i % tonos.length]}
              />
            ))}
          </div>
        )}
      </section>
      {ganadoMes ? (
        <section aria-label="Ganado" className={`border border-line ${estilos.total}`}>
          <p className="text-dato text-muted">{comparacionDelMes(ganadoMes).titulo}</p>
          <p className={`font-mono leading-none tabular-nums text-good-text ${estilos.monto}`}>{fmtClp(ganadoMes.esteMesClp)}</p>
          <p className="mt-3 text-dato text-muted">
            {comparacionDelMes(ganadoMes).contra}: <span className="font-mono tabular-nums text-body">{fmtClp(ganadoMes.mesAnteriorClp)}</span>
          </p>
        </section>
      ) : (
        // Sin la cifra del mes (API vieja o error), lo que sí se sabe: el
        // total de las etapas ganadas. Nunca un número inventado en su lugar.
        <section aria-label="Ganado" className={`border border-line ${estilos.total}`}>
          <p className="text-dato text-muted">Ganado</p>
          <p className={`font-mono leading-none tabular-nums text-good-text ${estilos.monto}`}>{fmtClp(ganado)}</p>
        </section>
      )}
    </div>
  );
}

function LecturaDelEmbudo({ embudo }: { embudo: EmbudoDto | null }) {
  if (!embudo || embudo.oportunidades === 0) return null;
  return (
    <p className={estilos.lectura}>
      Sobre <span className="dato">{embudo.oportunidades}</span>, desde que empezaste.
    </p>
  );
}

/**
 * Cuántas se pierden EN esta etapa (#1303).
 *
 * La queja era «no se entiende el embudo». Un tablero contesta «qué hay
 * ahora»; un embudo contesta «por dónde se cae la gente». Son preguntas
 * distintas, y la segunda no se puede deducir mirando las columnas: una etapa
 * con 30 y la siguiente con 0 se ve igual en un embudo que no convierte y en
 * uno que recién arrancó.
 *
 * El dato viene de `GET /pipelines/:id/embudo` (#695), que lo mide del
 * historial real (`deal_stage_history`) y no dividiendo el conteo de una
 * columna por el de la anterior, que es la versión falsa.
 *
 * ## Por qué las PÉRDIDAS y no la conversión
 *
 * Dos motivos, y conviene separarlos porque uno ya caducó.
 *
 * El que lo destapó: al poner la conversión acá se vio que estaba rota
 * —`avanzaron` contaba las perdidas como avanzadas, porque «Perdido» está
 * después de «Ganado» por posición, y un embudo donde se pierde todo marcaba
 * 100 %—. Eso **ya está arreglado** (#1310), así que no es el motivo por el
 * que esta cabecera sigue mostrando pérdidas. Queda escrito para que nadie
 * lo busque y no lo encuentre.
 *
 * El motivo que se mantiene:
 *
 *  - **Un conteo se lee sin traducir y un porcentaje con volúmenes chicos
 *    miente por omisión.** La primera versión de esta cabecera decía «0 %
 *    avanzó desde acá» sobre 30 oportunidades creadas el mismo día: cierto y
 *    engañoso, porque se lee «tu embudo no convierte» cuando dice «recién
 *    empezaste». Un negocio que arranca es exactamente el caso de IAxTi.
 *  - **Las pérdidas son la pregunta.** Lo que se pidió fue entender por
 *    dónde se cae la gente, no cuánto convierte cada etapa. La conversión
 *    completa, con su ciclo de venta y su comparación entre períodos, está
 *    en Reportes, que es donde se mira una vez por semana.
 *
 * Sin pérdidas no dice nada: una etapa por la que no se cae nadie no necesita
 * una línea que lo repita en cada columna, y en el tablero el alto es lo caro.
 * Solo en etapas ABIERTAS: «cuántas se pierden en Ganado» no es una pregunta.
 */
function DondeSePierde({ etapa }: { etapa: EmbudoDto['etapas'][number] | undefined }) {
  if (!etapa || etapa.type !== 'open' || etapa.perdidas === 0) return null;
  return (
    <p className={estilos.perdidas}>
      <span className="dato">{etapa.perdidas}</span> de <span className="dato">{etapa.entraron}</span>{' '}
      {etapa.perdidas === 1 ? 'se perdió acá' : 'se perdieron acá'}
    </p>
  );
}

function tonoEtapa(tipo: StageDto['type'], posicion: number) {
  if (tipo !== 'open') return tipo;
  if (posicion === 1) return 'intermedia';
  return posicion > 1 ? 'avanzada' : 'open';
}

function MarcaEtapa({ tipo }: { tipo: StageDto['type'] }) {
  if (tipo === 'won') return <CircleCheck className={estilos.marca} aria-hidden="true" />;
  if (tipo === 'lost') return <CircleX className={estilos.marca} aria-hidden="true" />;
  return <span className={estilos.punto} aria-hidden="true" />;
}

/**
 * Una columna del tablero, que es también la zona de suelta de su etapa
 * (#1367).
 *
 * Mientras una tarjeta flota encima, la columna se marca con el azul: es la
 * señal de «acá cae» que el arrastre HTML5 no daba y que el dedo necesita
 * todavía más, porque no arrastra un cursor visible al lado.
 */
function ColumnaEtapa({
  stage,
  col,
  total,
  etapa,
  abierta,
  onAbrir,
  onCargarMas,
}: {
  stage: StageDto;
  col: Columna | undefined;
  total: { cuantas: number; totalClp: number } | undefined;
  etapa: EmbudoDto['etapas'][number] | undefined;
  abierta: string | null;
  onAbrir: (id: string) => void;
  onCargarMas: (cursor: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  return (
    <section
      ref={setNodeRef}
      aria-label={`Etapa ${stage.name}`}
      className={estilos.columna}
      data-etapa={tonoEtapa(stage.type, stage.position)}
      data-id-etapa={stage.id}
      data-destino={isOver}
    >
      {isOver && (
        <span aria-hidden className={`border-action ${estilos.indicadorDestino}`} />
      )}
      <header className={estilos.cabeceraColumna}>
        <div className={estilos.etapa}>
          <MarcaEtapa tipo={stage.type} />
          <h2>{stage.name}</h2>
          <span className={estilos.cantidad}>{total?.cuantas ?? col?.items.length ?? 0}</span>
        </div>
        {/* El dinero de la etapa, no el de lo cargado. Sin resumen no
            se muestra nada: un total que miente es peor que ninguno,
            porque nadie lo contrasta. */}
        {total && total.cuantas > 0 && (
          <p className={`dato ${estilos.montoColumna}`}>{fmtClp(total.totalClp)}</p>
        )}
        <DondeSePierde etapa={etapa} />
      </header>
      <div className={estilos.cuerpoColumna} aria-busy={col?.cargando}>
        {col?.cargando && !col.items.length ? (
          <Skeleton className="h-20" />
        ) : col && !col.items.length ? (
          /* Una etapa vacía es una columna de alto completo, porque
             sigue siendo el destino de un arrastre. Lo que no puede
             ser es un tubo gris sin una palabra: dice qué la llena. */
          <p className={estilos.columnaVacia}>
            <Inbox aria-hidden="true" /><span>Sin oportunidades</span>
          </p>
        ) : (
          col?.items.map((deal) => (
            <TarjetaDeal key={deal.id} deal={deal} abierta={abierta === deal.id} onAbrir={() => onAbrir(deal.id)} />
          ))
        )}
        {col?.cursor && (
          <Button variant="fantasma" size="chico" className={estilos.cargarMas}
            onClick={() => onCargarMas(col.cursor!)}>
            Cargar más
          </Button>
        )}
      </div>
    </section>
  );
}

// Radix no admite `value=""` en un item: la cadena vacía es su "sin
// selección". Los filtros "todas" y "según mi visibilidad" son opciones
// elegibles, así que van con centinela y se traducen al salir.
const TODAS = '__todas__';
const VISIBILIDAD = '__visibilidad__';
type Desplazamiento = 'anterior' | 'siguiente' | 'inicio' | 'fin';
const TECLAS_TABLERO = new Map<string, Desplazamiento>([
  ['ArrowLeft', 'anterior'],
  ['ArrowRight', 'siguiente'],
  ['Home', 'inicio'],
  ['End', 'fin'],
]);

/**
 * El salto del arrastre con teclado (#1367): una columna por pulsación.
 *
 * La distancia se mide en el tablero para usar el mismo recorrido con la
 * ficha abierta, en vista estrecha o al ajustar el ancho de la ventana.
 */
const saltoTeclado: KeyboardCoordinateGetter = (event, { context, currentCoordinates }) => {
  const paso = event.code === 'ArrowRight' ? 1 : event.code === 'ArrowLeft' ? -1 : 0;
  if (!paso) return;
  event.preventDefault();

  const etapaActual = context.over?.id ?? context.activeNode?.closest<HTMLElement>('[data-id-etapa]')?.dataset.idEtapa;
  const columnas = context.droppableContainers.getEnabled()
    .flatMap(({ id }) => {
      const rect = context.droppableRects.get(id);
      return rect ? [{ id, izquierda: rect.left }] : [];
    })
    .sort((a, b) => a.izquierda - b.izquierda);
  const indice = columnas.findIndex(({ id }) => id === etapaActual);
  const origen = columnas[indice];
  const destino = columnas[indice + paso];
  if (origen && destino) return { ...currentCoordinates, x: currentCoordinates.x + destino.izquierda - origen.izquierda };
};

export function Oportunidades() {
  const tenant = useSelectedTenant();
  return tenant
    ? <OportunidadesDelNegocio key={tenant} tenant={tenant} />
    : <p className="p-6 text-muted">Elige un negocio en el selector.</p>;
}

function OportunidadesDelNegocio({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const client = useMemo(() => session ? crmClient({ apiUrl: config.apiUrl, token: session.access_token, tenantId: tenant }) : null, [config.apiUrl, session, tenant]);
  const [sorting, setSorting] = useState<SortingState>([{ id: 'created', desc: true }]);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [listaActual, setListaActual] = useState<string>();
  const [historialLista, setHistorialLista] = useState<Array<string | undefined>>([]);
  const [cargandoLista, setCargandoLista] = useState(false);
  const serialLista = useRef(0);
  function primeraLista() { setListaActual(undefined); setHistorialLista([]); setSelection({}); }
  const [pipelines, setPipelines] = useState<PipelineDto[] | null>(null);
  const [pipelineId, setPipelineId] = useState<string>('');
  const [vista, setVista] = useState<'tablero' | 'lista'>('tablero');
  const tablero = useRef<HTMLDivElement>(null);
  const idTablero = useId();
  const [navegacion, setNavegacion] = useState({ anterior: false, siguiente: false });
  const [columnas, setColumnas] = useState<Record<string, Columna>>({});
  const [motivos, setMotivos] = useState<LossReasonDto[]>([]);
  const [pendiente, setPendiente] = useState<MovimientoPendiente | null>(null);
  /** La tarjeta que flota, para el `DragOverlay` (#1367). */
  const [arrastrando, setArrastrando] = useState<DealCardDto | null>(null);
  /**
   * Se mueve cada vez que una oportunidad cambia de etapa. La ficha vive con
   * `key={dealId}`; sin esto seguía mostrando la etapa VIEJA después de
   * moverla — arrastrada o movida desde su selector — hasta que alguien la
   * cerrara y la abriera de nuevo.
   */
  const [version, setVersion] = useState(0);
  /** Qué oportunidad está abierta en la ficha de al lado (#1301). */
  const [abierta, setAbierta] = useState<string | null>(null);
  const cerrarFicha = useCallback(() => setAbierta(null), []);
  const [motivo, setMotivo] = useState('');
  const [motivoPerdidaId, setMotivoPerdidaId] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  // Cuántas y cuánto hay DE VERDAD en cada etapa (#1155). Las columnas traen
  // veinte, así que su `items.length` no es el conteo de la etapa y su suma no
  // es el dinero de la etapa. Viene del servidor en una consulta para todo el
  // tablero.
  const [resumen, setResumen] = useState<Record<string, { cuantas: number; totalClp: number }>>({});
  const [ganadoMes, setGanadoMes] = useState<GanadoDelMes | null>(null);
  /**
   * El embudo leído, en el tablero (#1303).
   *
   * La medición ya existía (#695) y se dibujaba SOLO dentro de Reportes, que
   * se vende con el plan Equipo. El endpoint, en cambio, es de `crm` y pide
   * `crm.deals.read`: el mismo módulo y el mismo permiso que este tablero.
   * O sea que quien mira estas columnas ya tenía derecho a esta lectura y no
   * tenía dónde verla. Lo que se vende con el plan es la PANTALLA de
   * reportes, no el dato.
   *
   * Sin `from` ni `to` a propósito: el endpoint toma entonces todo el
   * historial, y el tablero no tiene que calcular «hace 90 días» en el
   * navegador —que no conoce la zona del negocio y de noche se corre un día—.
   * El alcance se dice en pantalla con todas sus letras.
   *
   * `null` es «no se pudo» y se calla; no se inventa un 0 %.
   */
  const [embudo, setEmbudo] = useState<EmbudoDto | null>(null);

  // Lista
  const [lista, setLista] = useState<DealCardDto[]>([]);
  const [listaCursor, setListaCursor] = useState<string | null>(null);
  const [filtros, guardarFiltros] = useState<Record<string, string>>({});
  const [guardados, setGuardados] = useState<SavedFilterDto[]>([]);
  const [nombreFiltro, setNombreFiltro] = useState('');

  function setFiltros(nuevos: Record<string, string>) { guardarFiltros(nuevos); primeraLista(); }

  const api = useCallback(
    <T,>(path: string, init?: RequestInit) => {
      if (!session || !tenant) return Promise.reject(new Error('sin sesión'));
      return apiFetch<T>(config, session, tenant, path, init);
    },
    [config, session, tenant],
  );

  useEffect(() => {
    if (!session || !tenant) return;
    void api<PipelineDto[]>('/pipelines').then((p) => {
      setPipelines(p);
      setPipelineId((actual) => actual || p[0]?.id || '');
    }).catch((err) => setAviso(mensajeDeError(err)));
    void api<LossReasonDto[]>('/loss-reasons').then(setMotivos).catch(() => setMotivos([]));
    void api<SavedFilterDto[]>('/saved-filters').then(setGuardados).catch(() => setGuardados([]));
  }, [api, session, tenant]);

  const pipeline = pipelines?.find((p) => p.id === pipelineId) ?? null;
  const tableroVacio = pipeline?.stages.every((s) => columnas[s.id] && !columnas[s.id].cargando && columnas[s.id].items.length === 0);
  const hayDesplazamiento = vista === 'tablero' && !tableroVacio && (navegacion.anterior || navegacion.siguiente);
  const medirTablero = useCallback((elemento: HTMLDivElement) => {
    const anterior = elemento.scrollLeft > 1;
    const siguiente = elemento.scrollWidth - elemento.clientWidth - elemento.scrollLeft > 1;
    setNavegacion((estado) => estado.anterior === anterior && estado.siguiente === siguiente
      ? estado
      : { anterior, siguiente });
  }, []);

  useEffect(() => {
    const elemento = tablero.current;
    if (!elemento || vista !== 'tablero' || tableroVacio) return;
    const medir = () => medirTablero(elemento);
    medir();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', medir);
      return () => window.removeEventListener('resize', medir);
    }
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [medirTablero, pipeline, tableroVacio, vista]);

  function desplazarTablero(paso: Desplazamiento) {
    const elemento = tablero.current;
    if (!elemento) return;
    const actual = elemento.scrollLeft;
    const fin = elemento.scrollWidth - elemento.clientWidth;
    let destino = paso === 'inicio' ? 0 : fin;
    if (paso === 'anterior' || paso === 'siguiente') {
      const borde = elemento.getBoundingClientRect().left;
      const posiciones = Array.from(elemento.children, (etapa) => etapa.getBoundingClientRect().left - borde + actual);
      destino = paso === 'anterior'
        ? posiciones.reverse().find((izquierda) => izquierda < actual - 1) ?? 0
        : posiciones.find((izquierda) => izquierda > actual + 1) ?? fin;
    }
    const reducirMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    elemento.scrollTo({ left: Math.min(fin, Math.max(0, destino)), behavior: reducirMovimiento ? 'auto' : 'smooth' });
  }

  /** Todas las tarjetas cargadas, para resolver un id al soltar o anunciar. */
  const todas = useMemo(() => Object.values(columnas).flatMap((c) => c.items), [columnas]);
  const etapaDe = useCallback(
    (id: string | number | undefined) => pipeline?.stages.find((s) => s.id === id),
    [pipeline],
  );
  const sensores = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Deslizar sigue desplazando el tablero. Mantener pulsado toma la tarjeta.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: saltoTeclado, scrollBehavior: 'auto' }),
  );
  /** Lo que oye quien usa lector de pantalla, en la voz del producto. */
  const anuncios: Announcements = {
    onDragStart: ({ active }) => `Tomaste ${todas.find((d) => d.id === active.id)?.title ?? 'una oportunidad'}`,
    onDragOver: ({ over }) => (over ? `Sobre ${etapaDe(over.id)?.name ?? 'otra etapa'}` : undefined),
    onDragEnd: ({ over }) => (over ? `Soltada en ${etapaDe(over.id)?.name ?? 'otra etapa'}` : undefined),
    onDragCancel: () => 'La devolviste a su etapa',
  };

  const cargarColumna = useCallback(
    async (stage: StageDto, cursor?: string) => {
      setColumnas((prev) => ({
        ...prev,
        [stage.id]: { items: cursor ? prev[stage.id]?.items ?? [] : [], cursor: null, cargando: true },
      }));
      try {
        const res = await api<{ items: DealCardDto[]; nextCursor: string | null }>(
          `/deals?pipelineId=${pipelineId}&stageId=${stage.id}&limit=20${cursor ? `&cursor=${cursor}` : ''}`,
        );
        setColumnas((prev) => ({
          ...prev,
          [stage.id]: {
            items: cursor ? [...(prev[stage.id]?.items ?? []), ...res.items] : res.items,
            cursor: res.nextCursor,
            cargando: false,
          },
        }));
      } catch (err) {
        setAviso(mensajeDeError(err));
      }
    },
    [api, pipelineId],
  );

  const cargarResumen = useCallback(async () => {
    if (!pipelineId) return;
    try {
      const res = await api<{ items: { stageId: string; cuantas: number; totalClp: number }[]; ganado?: GanadoDelMes }>(
        `/deals/resumen?pipelineId=${pipelineId}`,
      );
      setResumen(Object.fromEntries(res.items.map((f) => [f.stageId, { cuantas: f.cuantas, totalClp: f.totalClp }])));
      setGanadoMes(res.ganado ?? null);
    } catch {
      // El tablero funciona sin los totales: lo que no se puede es mostrar un
      // número inventado en su lugar. Sin resumen, la cabecera muestra lo que
      // tiene cargado y lo dice.
      setResumen({});
      setGanadoMes(null);
    }
  }, [api, pipelineId]);

  const cargarEmbudo = useCallback(async () => {
    if (!pipelineId) return;
    try {
      setEmbudo(await api<EmbudoDto>(`/pipelines/${pipelineId}/embudo`));
    } catch {
      // Degrada en silencio: el tablero es para trabajar y la lectura del
      // embudo es un extra. Un aviso rojo arriba por algo que nadie pidió
      // sería peor que no mostrarlo.
      setEmbudo(null);
    }
  }, [api, pipelineId]);

  useEffect(() => {
    if (!pipeline) return;
    for (const stage of pipeline.stages) void cargarColumna(stage);
    void cargarResumen();
    void cargarEmbudo();
  }, [pipeline, cargarColumna, cargarResumen, cargarEmbudo]);

  const cargarLista = useCallback(async () => {
    if (!client) return;
    const request = ++serialLista.current;
    setCargandoLista(true); setAviso(null);
    const query = new URLSearchParams({ pipelineId, limit: '25', sort: sorting[0].id, order: sorting[0].desc ? 'desc' : 'asc' });
    for (const [k, v] of Object.entries(filtros)) if (v) query.set(k, v);
    if (listaActual) query.set('cursor', listaActual);
    try {
      const res = await client.deals<DealCardDto>(query);
      if (request === serialLista.current) { setLista(res.items); setListaCursor(res.nextCursor); }
    } catch (err) { if (request === serialLista.current) setAviso(mensajeDeError(err)); }
    finally { if (request === serialLista.current) setCargandoLista(false); }
  }, [client, pipelineId, filtros, sorting, listaActual]);

  useEffect(() => {
    if (vista === 'lista' && pipelineId && session && tenant) void cargarLista();
    return () => { serialLista.current++; };
  }, [vista, pipelineId, cargarLista, session, tenant]);

  function etiquetaEtapa(deal: DealCardDto) {
    const etapa = etapaDe(deal.stageId);
    const tipo = etapa?.type ?? deal.status;
    return (
      <span className={estilos.etiquetaEtapa} data-etapa={tonoEtapa(tipo, etapa?.position ?? 0)}>
        <MarcaEtapa tipo={tipo} /><span>{deal.stageName}</span>
      </span>
    );
  }

  const columnasLista: ColumnDef<DealCardDto, unknown>[] = [
    { id: 'title', accessorKey: 'title', header: 'Oportunidad', enableHiding: false, cell: ({ row }) => <div className={estilos.filaOportunidad}>
      <a href={`/contactos/${row.original.contactId}`} className={estilos.contactoLista}>
        <span>
          <span className={estilos.tituloFila}>{row.original.title}</span>
          <span>{row.original.contactName ?? row.original.contactPhone ?? 'Ver contacto'}</span>
        </span>
        <ChevronRight className={estilos.flechitaFicha} size={15} aria-hidden="true" />
      </a>
      {row.original.stalled && row.original.status === 'open' && <Badge role="warn">Estancada</Badge>}
      <div className={estilos.resumenMovil}>
        {etiquetaEtapa(row.original)}
        <span className={`dato ${estilos.montoLista}`}>{fmtClp(row.original.valueClp)}</span>
      </div>
    </div> },
    { id: 'stage', accessorKey: 'stageName', header: 'Etapa', cell: ({ row }) => etiquetaEtapa(row.original) },
    { id: 'value', accessorKey: 'valueClp', header: 'Monto CLP', cell: ({ row }) => <span className="font-mono">
      <span className={estilos.montoLista}>{fmtClp(row.original.valueClp)}</span>
      {row.original.currency === 'UF' && row.original.value !== null && <span className="block text-muted">UF {row.original.value}</span>}
    </span> },
    { id: 'created', header: 'Creada', accessorKey: 'createdAt', cell: ({ row }) => <time className="font-mono" dateTime={row.original.createdAt}>{new Date(row.original.createdAt).toLocaleDateString('es-CL')}</time> },
  ];

  async function ejecutarMovimiento(deal: DealCardDto, hasta: StageDto, extra: Record<string, string> = {}) {
    setAviso(null);
    try {
      await api(`/deals/${deal.id}/stage`, {
        method: 'POST',
        body: JSON.stringify({ stageId: hasta.id, ...extra }),
      });
      setVersion((v) => v + 1);
      const desde = pipeline?.stages.find((s) => s.id === deal.stageId);
      if (desde) void cargarColumna(desde);
      void cargarColumna(hasta);
      void cargarResumen();
    } catch (err) {
      setAviso(mensajeDeError(err));
    }
  }

  /**
   * El momento de la decisión de un movimiento, sin evento de por medio
   * (#1367): la da el arrastre o el selector de la ficha, que llegan con la
   * misma pareja (oportunidad, etapa de destino).
   */
  function soltar(deal: DealCardDto, hasta: StageDto) {
    const desde = pipeline?.stages.find((s) => s.id === deal.stageId);
    if (!desde || desde.id === hasta.id) return;
    // Retroceder pide motivo; cerrar en perdido pide motivo de la lista (§10).
    if (hasta.type === 'lost' || (hasta.type === 'open' && hasta.position < desde.position)) {
      setMotivo('');
      setMotivoPerdidaId(motivos[0]?.id ?? '');
      setPendiente({ deal, desde, hasta });
      return;
    }
    void ejecutarMovimiento(deal, hasta);
  }

  function alSoltar({ active, over }: DragEndEvent) {
    setArrastrando(null);
    const hasta = over ? etapaDe(over.id) : undefined;
    const deal = todas.find((d) => d.id === active.id);
    if (!hasta || !deal) return;
    soltar(deal, hasta);
  }

  if (!tenant) return <p className="p-6 text-muted">Elige un negocio en el selector.</p>;
  if (!pipelines) {
    return <div className="flex gap-4 p-6"><Skeleton className="h-64 w-72" /><Skeleton className="h-64 w-72" /></div>;
  }
  if (!pipeline) {
    return (
      <EstadoVacio className="m-6" titulo="Prepara las etapas de tus ventas"
        descripcion="Aquí verás tus oportunidades, ordenadas por etapa. Configura el negocio para crear el primer embudo."
        accion={{ etiqueta: 'Configurar mi negocio', href: '/ajustes/ia' }}
        pideleAIAxTi="Arma el embudo de mis ventas con las etapas que uso" />
    );
  }

  return (
    /* La pantalla NO scrollea: el alto lo fija la ventana (`sinMargen` en la
       página) y adentro scrollea cada columna. Así la cabecera de la etapa
       sigue a la vista mientras mirás sus tarjetas, que es la mitad de para
       qué sirve un tablero (#1155).

       Y el tablero y la ficha son hermanos en una fila (#1301): la ficha se
       lleva su ancho y las columnas se comprimen, en vez de taparlas. Mirar
       una oportunidad sin perder de vista en qué etapa estaba es justamente
       para lo que sirve un panel y no una página. */
    <div className={estilos.marco}>
    {/* `min-w-0` y no solo `flex-1`: un hijo de flex no baja de su ancho de
        contenido salvo que se le diga, así que el tablero —que scrollea de
        lado a propósito— empujaba la PÁGINA. Medido a 360 px: 936 px de
        `scrollWidth` contra 360 de ventana. */}
    <Tabs value={vista} onValueChange={(v) => setVista(v as typeof vista)} className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <EncabezadoDePagina titulo="Oportunidades" apoyo={pipelines.length === 1 ? pipeline.name : undefined} className={estilos.titulo} />
        <div className={estilos.vistas}>
          {pipelines.length > 1 && (
            <Select
              value={pipelineId}
              onValueChange={(valor) => { setPipelineId(valor); primeraLista(); }}
            >
              <SelectTrigger className={estilos.selectorEmbudo} aria-label="Pipeline"><SelectValue /></SelectTrigger>
              <SelectContent className={estilos.menu}>
                {pipelines.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <TabsList aria-label="Vista de oportunidades" className={estilos.pestanas}>
            <TabsTrigger value="tablero"><Columns3 aria-hidden="true" /> Tablero</TabsTrigger>
            <TabsTrigger value="lista"><List aria-hidden="true" /> Lista</TabsTrigger>
          </TabsList>
          {hayDesplazamiento && (
            <div className={estilos.navegacion} role="group" aria-label="Navegación por etapas">
              <button type="button" aria-label="Etapas anteriores" aria-controls={idTablero} aria-disabled={!navegacion.anterior}
                onClick={() => { if (navegacion.anterior) desplazarTablero('anterior'); }}>
                <ChevronLeft aria-hidden="true" />
              </button>
              <button type="button" aria-label="Etapas siguientes" aria-controls={idTablero} aria-disabled={!navegacion.siguiente}
                onClick={() => { if (navegacion.siguiente) desplazarTablero('siguiente'); }}>
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>

      {aviso && (
        <div className="shrink-0 px-6">
          <AvisoResultado>
            {aviso}
          </AvisoResultado>
        </div>
      )}

      <TabsContent value="tablero" tabIndex={-1} className={estilos.vistaTablero}>
      {tableroVacio ? (
        <EstadoVacio titulo="Sin oportunidades abiertas"
          descripcion="Aquí verás cada venta en su etapa. Desde una conversación puedes crear la primera oportunidad y seguirla en este embudo."
          accion={{ etiqueta: 'Ir a una conversación', href: '/bandeja' }} />
      ) : (
        <DndContext
          sensors={sensores}
          accessibility={{
            announcements: anuncios,
            /* La voz del producto, no la de la librería: lector de pantalla en
               español de Chile, con el gesto y el Escape donde se esperan. */
            screenReaderInstructions: {
              draggable: 'Para mover una oportunidad, aprieta Espacio, muévete con las flechas izquierda o derecha y suelta con Espacio. Escape la devuelve a su etapa.',
            },
          }}
          onDragStart={({ active }) => setArrastrando(todas.find((d) => d.id === active.id) ?? null)}
          onDragEnd={alSoltar}
          onDragCancel={() => setArrastrando(null)}
        >
          <CifrasDelEmbudo etapas={pipeline.stages} resumen={resumen} ganadoMes={ganadoMes} />
          <LecturaDelEmbudo embudo={embudo} />
          <div
            key={pipelineId}
            ref={tablero}
            id={idTablero}
            className={estilos.tablero}
            style={{ '--total-etapas': pipeline.stages.length } as CSSProperties}
            data-arrastrando={arrastrando !== null}
            tabIndex={hayDesplazamiento ? 0 : -1}
            role="region"
            aria-label="Tablero por etapas"
            aria-keyshortcuts={hayDesplazamiento ? 'ArrowLeft ArrowRight Home End' : undefined}
            onScroll={(e) => medirTablero(e.currentTarget)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget || !hayDesplazamiento) return;
              const paso = TECLAS_TABLERO.get(e.key);
              if (paso) {
                e.preventDefault();
                desplazarTablero(paso);
              }
            }}
          >
            {pipeline.stages.map((stage) => (
              <ColumnaEtapa
                key={stage.id}
                stage={stage}
                col={columnas[stage.id]}
                total={resumen[stage.id]}
                etapa={embudo?.etapas.find((e) => e.stageId === stage.id)}
                abierta={abierta}
                onAbrir={setAbierta}
                onCargarMas={(cursor) => void cargarColumna(stage, cursor)}
              />
            ))}
          </div>
          {/* La tarjeta que flota: el mismo cuerpo sin oyentes, con el
              filete de profundidad de lo que flota (ADR-0034) y apenas
              girada, para que el ojo la siga por encima del tablero. */}
          <DragOverlay>
            {arrastrando ? (
              <div aria-hidden="true" className={`rotate-1 shadow-flotante ${estilos.tarjeta} ${estilos.tarjetaFlotante}`}>
                <CuerpoTarjeta deal={arrastrando} />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
      </TabsContent>
      <TabsContent value="lista" tabIndex={-1} className={estilos.lista}>
        <section className={estilos.panelFiltros} aria-label="Filtros de oportunidades">
          <div className={estilos.filtros}>
            <label className={estilos.campo}>
              Etapa
              <Select
                value={filtros.stageId ?? TODAS}
                onValueChange={(valor) => setFiltros({ ...filtros, stageId: valor === TODAS ? '' : valor })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent className={estilos.menu}>
                <SelectItem value={TODAS}>Todas</SelectItem>
                {pipeline.stages.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            </label>
            <label className={estilos.campo}>
              Dueño
              <Select
                value={filtros.owner || VISIBILIDAD}
                onValueChange={(valor) => setFiltros({ ...filtros, owner: valor === VISIBILIDAD ? '' : valor })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent className={estilos.menu}>
                  <SelectItem value={VISIBILIDAD}>Según mi visibilidad</SelectItem>
                  <SelectItem value="me">Solo las mías</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className={estilos.campo}>
              Valor desde (CLP)
              <Input
                type="number"
                placeholder="Sin mínimo"
                className="dato"
                value={filtros.valueClpMin ?? ''}
                onChange={(e) => setFiltros({ ...filtros, valueClpMin: e.target.value })}
              />
            </label>
            <label className={estilos.campo}>
              Valor hasta (CLP)
              <Input
                type="number"
                placeholder="Sin máximo"
                className="dato"
                value={filtros.valueClpMax ?? ''}
                onChange={(e) => setFiltros({ ...filtros, valueClpMax: e.target.value })}
              />
            </label>
            <label className={estilos.campo}>
              Etiqueta
              <Input
                value={filtros.tag ?? ''}
                onChange={(e) => setFiltros({ ...filtros, tag: e.target.value })}
              />
            </label>
            <Button variant="primario" size="chico" className={estilos.aplicarFiltro} onClick={() => void cargarLista()}>
              <ListFilter aria-hidden="true" /> Filtrar
            </Button>
          </div>

          <div className={estilos.filtrosGuardados}>
            {guardados.length > 0 && <div className={estilos.chips}>
            {guardados.map((g) => (
              <Badge key={g.id} role="action" className={estilos.chip}>
                <button type="button" onClick={() => { setFiltros(g.filters); }}>
                  {g.name}
                </button>
                <button
                  type="button"
                  aria-label={`Borrar filtro ${g.name}`}
                  onClick={() => {
                    void api(`/saved-filters/${g.id}`, { method: 'DELETE' }).then(() =>
                      setGuardados((prev) => prev.filter((x) => x.id !== g.id)),
                    );
                  }}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </Badge>
            ))}
            </div>}
            <div className={estilos.guardarFiltro}>
            <Input
              placeholder="Guardar filtro como..."
              aria-label="Guardar filtro como"
              value={nombreFiltro}
              onChange={(e) => setNombreFiltro(e.target.value)}
            />
            <Button
              variant="secundario"
              size="chico"
              disabled={!nombreFiltro.trim()}
              onClick={() => {
                void api<SavedFilterDto>('/saved-filters', {
                  method: 'POST',
                  body: JSON.stringify({ name: nombreFiltro.trim(), filters: filtros }),
                }).then((g) => {
                  setGuardados((prev) => [...prev.filter((x) => x.name !== g.name), g]);
                  setNombreFiltro('');
                });
              }}
            >
              <BookmarkPlus aria-hidden="true" /> Guardar
            </Button>
            </div>
          </div>
        </section>

        <div className={estilos.tabla}>
          <DataTable label="Oportunidades" columns={columnasLista} rows={lista} sorting={sorting}
            onSort={(sort) => { setSorting(sort); primeraLista(); }} selection={selection} onSelection={setSelection}
            nextCursor={listaCursor} loading={cargandoLista} mobileColumns={['title']} canPrevious={historialLista.length > 0}
            onNext={() => { if (listaCursor) { setHistorialLista((h) => [...h, listaActual]); setListaActual(listaCursor); setSelection({}); } }}
            onPrevious={() => { setListaActual(historialLista.at(-1)); setHistorialLista((h) => h.slice(0, -1)); setSelection({}); }}>
            <EtiquetarSeleccion tenant={tenant} contactIds={lista.filter((d) => selection[d.id]).map((d) => d.contactId)} onDone={() => setSelection({})} />
          </DataTable>
        </div>
          {lista.length === 0 && <EstadoVacio className="mt-4"
            titulo={Object.values(filtros).some(Boolean) ? 'Ninguna oportunidad coincide' : 'Sin oportunidades abiertas'}
            descripcion={Object.values(filtros).some(Boolean) ? 'Quita los filtros para volver a ver las oportunidades del embudo.' : 'Crea una oportunidad desde una conversación para seguir la venta por sus etapas.'}
            accion={Object.values(filtros).some(Boolean) ? { etiqueta: 'Limpiar filtros', onClick: () => { setFiltros({}); primeraLista(); } } : { etiqueta: 'Ir a una conversación', href: '/bandeja' }} />}
      </TabsContent>

      {/* Motivo al retroceder o al perder (§10). */}
      <Dialog open={pendiente !== null} onOpenChange={(abierto) => !abierto && setPendiente(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pendiente?.hasta.type === 'lost' ? 'Cerrar como perdida' : 'Retroceder de etapa'}
            </DialogTitle>
            <DialogDescription>
              {pendiente?.hasta.type === 'lost'
                ? 'Elige el motivo de la lista del negocio; queda en la historia.'
                : 'Cuéntanos el motivo; queda en la historia de la oportunidad.'}
            </DialogDescription>
          </DialogHeader>
          {pendiente?.hasta.type === 'lost' ? (
            <Select value={motivoPerdidaId} onValueChange={setMotivoPerdidaId}>
              <SelectTrigger className="h-control w-full bg-field" aria-label="Motivo de pérdida"><SelectValue /></SelectTrigger>
              <SelectContent>
              {motivos.map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>
              ))}
            </SelectContent>
            </Select>
          ) : (
            <Input
              aria-label="Motivo"
              placeholder="Motivo del retroceso"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          )}
          <DialogFooter>
            <Button variant="secundario" onClick={() => setPendiente(null)}>Cancelar</Button>
            <Button
              disabled={pendiente?.hasta.type === 'lost' ? !motivoPerdidaId : !motivo.trim()}
              onClick={() => {
                if (!pendiente) return;
                const extra: Record<string, string> =
                  pendiente.hasta.type === 'lost'
                    ? { lostReasonId: motivoPerdidaId }
                    : { reason: motivo.trim() };
                void ejecutarMovimiento(pendiente.deal, pendiente.hasta, extra).then(() =>
                  setPendiente(null),
                );
              }}
            >
              {pendiente?.hasta.type === 'lost' ? 'Cerrar perdida' : 'Mover'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tabs>
    {abierta && (
      <FichaOportunidad
        /* `version` en la key: al mover, la ficha se re-pide y no sigue
           mostrando la etapa de la que ya se fue (#1367). */
        key={`${abierta}-${version}`}
        dealId={abierta}
        onCerrar={cerrarFicha}
        stages={pipeline?.stages ?? []}
        stageIdActual={todas.find((d) => d.id === abierta)?.stageId ?? null}
        onMover={(hasta) => {
          const deal = todas.find((d) => d.id === abierta);
          if (deal) soltar(deal, hasta);
        }}
      />
    )}
    </div>
  );
}
