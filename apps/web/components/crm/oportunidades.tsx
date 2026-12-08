'use client';

import { crmClient } from '@iaxti/sdk';
import {
  AvisoResultado, Badge, Button, DataTable, Dialog, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle, EncabezadoDePagina, EstadoVacio, Input, Select,
  SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, Tabs, TabsContent, TabsList,
  TabsTrigger, type ColumnDef, type RowSelectionState, type SortingState, useSession,
} from '@iaxti/ui/react';
import {
  ArrowDown, BookmarkPlus, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleX, Columns3,
  Inbox, List, SlidersHorizontal, UserRound, X,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import {
  apiFetch, avisoDe, fmtClp,
  type DealCardDto, type LossReasonDto, type PipelineDto, type SavedFilterDto, type StageDto,
} from '../../lib/api';
import { usePublicarContextoVisualDelAsistente } from '../../lib/contexto-visual-del-asistente';
import { useSelectedTenant } from '../tenant-switcher';
import { EtiquetarSeleccion } from './etiquetar-seleccion';
import estilos from './oportunidades.module.css';

interface PaginaDeals {
  items: DealCardDto[];
  nextCursor: string | null;
}

interface Columna extends PaginaDeals {
  cargando: boolean;
  error: string | null;
}

interface MovimientoPendiente {
  deal: DealCardDto;
  hasta: StageDto;
}

type RespuestaLista = {
  consulta: string;
  revision: number;
  cliente: ReturnType<typeof crmClient>;
} & ({ pagina: PaginaDeals; error?: never } | { pagina?: never; error: string });

// Radix necesita un valor no vacío para las opciones que limpian un filtro.
const TODAS = '__todas__';
const VISIBILIDAD = '__visibilidad__';
const TIPO_ARRASTRE = 'text/deal';
const MARGEN_ARRASTRE_PX = 28;
const PAUSA_ARRASTRE_MS = 320;
type MovimientoTablero = 'anterior' | 'siguiente' | 'inicio' | 'fin';
const TECLAS_TABLERO: ReadonlyMap<string, MovimientoTablero> = new Map([
  ['ArrowLeft', 'anterior'],
  ['ArrowRight', 'siguiente'],
  ['Home', 'inicio'],
  ['End', 'fin'],
]);

function tonoDeEtapa(tipo: StageDto['type'], posicion = 0) {
  if (tipo !== 'open') return tipo;
  if (posicion === 1) return 'intermedia';
  if (posicion > 1) return 'avanzada';
  return 'open';
}

function MarcaDeEtapa({ tipo }: { tipo: StageDto['type'] }) {
  if (tipo === 'won') return <CircleCheck className={estilos.marcaEtapa} aria-hidden="true" />;
  if (tipo === 'lost') return <CircleX className={estilos.marcaEtapa} aria-hidden="true" />;
  return <span className={estilos.puntoEtapa} aria-hidden="true" />;
}

function ErrorDeCarga({ mensaje, alReintentar }: { mensaje: string; alReintentar: () => void }) {
  return (
    <div className={estilos.errorCarga}>
      <p role="alert"><CircleAlert aria-hidden="true" /> {mensaje}</p>
      <Button variant="secundario" size="chico" onClick={alReintentar}>Reintentar</Button>
    </div>
  );
}

function TarjetaDeal({ deal, onDragEnd }: { deal: DealCardDto; onDragEnd: () => void }) {
  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData(TIPO_ARRASTRE, deal.id);
      }}
      onDragEnd={onDragEnd}
      className={estilos.tarjeta}
    >
      <p className={estilos.tituloTarjeta}>{deal.title}</p>
      <a href={`/contactos/${deal.contactId}`} className={estilos.contactoTarjeta}>
        <UserRound aria-hidden="true" />
        <span>{deal.contactName ?? deal.contactPhone ?? 'Ver contacto'}</span>
      </a>
      <div className={estilos.pieTarjeta}>
        <span className={estilos.monto}>
          {deal.currency === 'UF' && deal.value !== null ? `UF ${deal.value}` : fmtClp(deal.valueClp)}
        </span>
        {deal.stalled && deal.status === 'open' && <Badge role="warn">Estancada</Badge>}
      </div>
    </article>
  );
}

export function Oportunidades() {
  const tenant = useSelectedTenant();
  return tenant ? <OportunidadesDelNegocio key={tenant} tenant={tenant} /> : <p className="text-muted">Elige un negocio en el selector.</p>;
}

function OportunidadesDelNegocio({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const client = useMemo(() => session ? crmClient({ apiUrl: config.apiUrl, token: session.access_token, tenantId: tenant }) : null, [config.apiUrl, session, tenant]);
  const [vista, setVista] = useState<'tablero' | 'lista'>('tablero');
  const [pipelines, setPipelines] = useState<PipelineDto[] | null>(null);
  const [pipelineId, setPipelineId] = useState('');
  const [errorEmbudo, setErrorEmbudo] = useState<string | null>(null);
  const [revisionEmbudo, setRevisionEmbudo] = useState(0);

  const [columnas, setColumnas] = useState<Record<string, Columna>>({});
  const solicitudesColumnas = useRef(new Map<string, AbortController>());
  const cargaTablero = useRef<AbortController | null>(null);
  const [destinoArrastre, setDestinoArrastre] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState<MovimientoPendiente | null>(null);
  const [motivo, setMotivo] = useState('');
  const [motivoPerdidaId, setMotivoPerdidaId] = useState('');
  const [motivos, setMotivos] = useState<LossReasonDto[] | null>(null);
  const [errorMotivos, setErrorMotivos] = useState<string | null>(null);
  const [revisionMotivos, setRevisionMotivos] = useState(0);
  const [errorMovimiento, setErrorMovimiento] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [moviendo, setMoviendo] = useState(false);
  const movimientoEnCurso = useRef(false);
  const tablero = useRef<HTMLDivElement>(null);
  const bordeArrastre = useRef<{ lado: 'anterior' | 'siguiente'; desde: number } | null>(null);
  const idTablero = useId();
  const [navegacion, setNavegacion] = useState({ anterior: false, siguiente: false });

  const [sorting, setSorting] = useState<SortingState>([{ id: 'created', desc: true }]);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [listaActual, setListaActual] = useState<string>();
  const [historialLista, setHistorialLista] = useState<Array<string | undefined>>([]);
  const [respuestaLista, setRespuestaLista] = useState<RespuestaLista | null>(null);
  const [revisionLista, setRevisionLista] = useState(0);
  const [filtros, guardarFiltros] = useState<Record<string, string>>({});
  const [guardados, setGuardados] = useState<SavedFilterDto[] | null>(null);
  const [errorGuardados, setErrorGuardados] = useState<string | null>(null);
  const [revisionGuardados, setRevisionGuardados] = useState(0);
  const [nombreFiltro, setNombreFiltro] = useState('');
  const [editandoGuardados, setEditandoGuardados] = useState(false);
  const [errorEdicionFiltro, setErrorEdicionFiltro] = useState<string | null>(null);

  function primeraLista() {
    setListaActual(undefined);
    setHistorialLista([]);
    setSelection({});
  }

  function setFiltros(nuevos: Record<string, string>) {
    guardarFiltros(nuevos);
    primeraLista();
  }

  const api = useCallback(
    <T,>(path: string, init?: RequestInit) => {
      if (!session) return Promise.reject(new Error('Tu sesión ya no está disponible.'));
      return apiFetch<T>(config, session, tenant, path, init);
    },
    [config, session, tenant],
  );

  useEffect(() => {
    if (!session) return;
    const solicitud = new AbortController();
    setErrorEmbudo(null);
    void api<PipelineDto[]>('/pipelines', { signal: solicitud.signal })
      .then((embudos) => {
        if (solicitud.signal.aborted) return;
        setPipelines(embudos);
        setPipelineId((actual) => embudos.some((embudo) => embudo.id === actual) ? actual : embudos[0]?.id ?? '');
      })
      .catch((err) => {
        if (solicitud.signal.aborted) return;
        setPipelines(null);
        setErrorEmbudo(avisoDe(err).texto);
      });
    return () => solicitud.abort();
  }, [api, revisionEmbudo, session]);

  useEffect(() => {
    if (!session) return;
    const solicitud = new AbortController();
    setErrorMotivos(null);
    void api<LossReasonDto[]>('/loss-reasons', { signal: solicitud.signal })
      .then((datos) => { if (!solicitud.signal.aborted) setMotivos(datos); })
      .catch((err) => {
        if (solicitud.signal.aborted) return;
        setMotivos(null);
        setErrorMotivos(avisoDe(err).texto);
      });
    return () => solicitud.abort();
  }, [api, revisionMotivos, session]);

  useEffect(() => {
    if (!session) return;
    const solicitud = new AbortController();
    setErrorGuardados(null);
    void api<SavedFilterDto[]>('/saved-filters', { signal: solicitud.signal })
      .then((datos) => { if (!solicitud.signal.aborted) setGuardados(datos); })
      .catch((err) => {
        if (solicitud.signal.aborted) return;
        setErrorGuardados(avisoDe(err).texto);
      });
    return () => solicitud.abort();
  }, [api, revisionGuardados, session]);

  const pipeline = pipelines?.find((p) => p.id === pipelineId) ?? null;
  usePublicarContextoVisualDelAsistente(pipeline ? { tipo: 'Embudo', nombre: pipeline.name } : null);

  const cargarColumna = useCallback(async (etapa: StageDto, cursor?: string) => {
    const solicitudes = solicitudesColumnas.current;
    solicitudes.get(etapa.id)?.abort();
    const solicitud = new AbortController();
    solicitudes.set(etapa.id, solicitud);
    const siguiente = cursor ?? null;

    setColumnas((prev) => ({
      ...prev,
      [etapa.id]: {
        items: cursor ? prev[etapa.id]?.items ?? [] : [],
        nextCursor: siguiente,
        cargando: true,
        error: null,
      },
    }));

    try {
      const query = new URLSearchParams({ pipelineId, stageId: etapa.id, limit: '20' });
      if (cursor) query.set('cursor', cursor);
      const res = await api<PaginaDeals>(`/deals?${query}`, { signal: solicitud.signal });
      if (solicitud.signal.aborted) return;
      setColumnas((prev) => ({
        ...prev,
        [etapa.id]: {
          items: cursor ? [...(prev[etapa.id]?.items ?? []), ...res.items] : res.items,
          nextCursor: res.nextCursor,
          cargando: false,
          error: null,
        },
      }));
    } catch (err) {
      if (solicitud.signal.aborted) return;
      setColumnas((prev) => ({
        ...prev,
        [etapa.id]: { ...prev[etapa.id], cargando: false, error: avisoDe(err).texto },
      }));
    } finally {
      if (solicitudes.get(etapa.id) === solicitud) solicitudes.delete(etapa.id);
    }
  }, [api, pipelineId]);

  useEffect(() => {
    if (!pipeline || !session) return;
    const carga = new AbortController();
    const solicitudes = solicitudesColumnas.current;
    cargaTablero.current = carga;
    for (const etapa of pipeline.stages) void cargarColumna(etapa);
    return () => {
      carga.abort();
      cargaTablero.current = null;
      for (const solicitud of solicitudes.values()) solicitud.abort();
      solicitudes.clear();
    };
  }, [pipeline, cargarColumna, session]);

  const query = new URLSearchParams({ pipelineId, limit: '25', sort: sorting[0].id, order: sorting[0].desc ? 'desc' : 'asc' });
  for (const [clave, valor] of Object.entries(filtros)) if (valor) query.set(clave, valor);
  if (listaActual) query.set('cursor', listaActual);
  const consultaLista = query.toString();

  useEffect(() => {
    if (!client || !pipelineId || vista !== 'lista') return;
    let activa = true;
    const solicitud = { consulta: consultaLista, revision: revisionLista, cliente: client };
    void client.deals<DealCardDto>(new URLSearchParams(consultaLista))
      .then((pagina) => { if (activa) setRespuestaLista({ ...solicitud, pagina }); })
      .catch((err) => { if (activa) setRespuestaLista({ ...solicitud, error: avisoDe(err).texto }); });
    return () => { activa = false; };
  }, [client, pipelineId, vista, consultaLista, revisionLista]);

  const respuestaActual = respuestaLista?.consulta === consultaLista && respuestaLista.cliente === client
    ? respuestaLista : null;
  const cargandoLista = respuestaActual?.revision !== revisionLista;
  const errorLista = cargandoLista ? null : respuestaActual?.error;
  const lista = respuestaActual?.pagina?.items ?? [];
  const listaCursor = respuestaActual?.pagina?.nextCursor ?? null;
  const hayFiltros = Object.values(filtros).some(Boolean);

  function actualizarLista() {
    setRevisionLista((actual) => actual + 1);
  }

  function cambiarEmbudo(nuevoId: string) {
    setPipelineId(nuevoId);
    setColumnas({});
    setAviso(null);
    // La etapa pertenece al embudo. Los demás filtros se pueden reutilizar.
    if (filtros.stageId) setFiltros({ ...filtros, stageId: '' });
    else primeraLista();
  }

  async function guardarFiltro() {
    const nombre = nombreFiltro.trim();
    if (!nombre || !guardados || editandoGuardados) return;
    setEditandoGuardados(true);
    setErrorEdicionFiltro(null);
    try {
      const filtro = await api<SavedFilterDto>('/saved-filters', {
        method: 'POST',
        body: JSON.stringify({ name: nombre, filters: filtros }),
      });
      setGuardados((prev) => [...(prev ?? []).filter((x) => x.name !== filtro.name), filtro]);
      setNombreFiltro((actual) => actual.trim() === nombre ? '' : actual);
    } catch (err) {
      setErrorEdicionFiltro(avisoDe(err).texto);
    } finally {
      setEditandoGuardados(false);
    }
  }

  async function borrarFiltro(id: string) {
    if (editandoGuardados) return;
    setEditandoGuardados(true);
    setErrorEdicionFiltro(null);
    try {
      await api(`/saved-filters/${id}`, { method: 'DELETE' });
      setGuardados((prev) => prev?.filter((filtro) => filtro.id !== id) ?? null);
    } catch (err) {
      setErrorEdicionFiltro(avisoDe(err).texto);
    } finally {
      setEditandoGuardados(false);
    }
  }

  function soltar(e: DragEvent, hasta: StageDto) {
    e.preventDefault();
    bordeArrastre.current = null;
    setDestinoArrastre(null);
    const dealId = e.dataTransfer.getData(TIPO_ARRASTRE);
    const deal = Object.values(columnas).flatMap((columna) => columna.items).find((item) => item.id === dealId);
    const desde = pipeline?.stages.find((etapa) => etapa.id === deal?.stageId);
    if (!deal || !desde || desde.id === hasta.id || movimientoEnCurso.current) return;
    if (hasta.type === 'lost' || (hasta.type === 'open' && hasta.position < desde.position)) {
      setMotivo('');
      setMotivoPerdidaId('');
      setErrorMovimiento(null);
      setPendiente({ deal, hasta });
      return;
    }
    void ejecutarMovimiento(deal, hasta);
  }

  async function ejecutarMovimiento(deal: DealCardDto, hasta: StageDto, extra?: Record<string, string>) {
    const carga = cargaTablero.current;
    if (!carga || movimientoEnCurso.current) return;
    movimientoEnCurso.current = true;
    setMoviendo(true);
    setAviso(null);
    setErrorMovimiento(null);
    try {
      await api(`/deals/${deal.id}/stage`, {
        method: 'POST',
        body: JSON.stringify({ stageId: hasta.id, ...extra }),
      });
      if (!carga.signal.aborted) {
        const desde = pipeline?.stages.find((etapa) => etapa.id === deal.stageId);
        if (desde) void cargarColumna(desde);
        void cargarColumna(hasta);
      }
      actualizarLista();
      setPendiente(null);
    } catch (err) {
      if (extra) setErrorMovimiento(avisoDe(err).texto);
      else if (!carga.signal.aborted) setAviso(avisoDe(err).texto);
    } finally {
      movimientoEnCurso.current = false;
      setMoviendo(false);
    }
  }

  function etiquetaEtapa(deal: DealCardDto) {
    const etapa = pipeline?.stages.find((stage) => stage.id === deal.stageId);
    const tipo = etapa?.type ?? deal.status;
    return (
      <span className={estilos.etiquetaEtapa} data-etapa={tonoDeEtapa(tipo, etapa?.position)}>
        <MarcaDeEtapa tipo={tipo} /> <span title={deal.stageName}>{deal.stageName}</span>
      </span>
    );
  }

  const columnasLista: ColumnDef<DealCardDto, unknown>[] = [
    {
      id: 'title', accessorKey: 'title', header: 'Oportunidad', enableHiding: false,
      cell: ({ row: { original: deal } }) => (
        <div className={estilos.resumenFila}>
          <a href={`/contactos/${deal.contactId}`} className={estilos.contactoFila}>
            <span>
              <span className={estilos.tituloFila}>{deal.title}</span>
              <span className={estilos.nombreFila}>{deal.contactName ?? deal.contactPhone ?? 'Ver contacto'}</span>
            </span>
            <ChevronRight className={estilos.transicionFila} aria-hidden="true" />
          </a>
          <div className={estilos.resumenMovil}>
            {etiquetaEtapa(deal)}
            <span className={`font-mono ${estilos.monto}`}>{fmtClp(deal.valueClp)}</span>
          </div>
          {deal.stalled && deal.status === 'open' && <Badge role="warn">Estancada</Badge>}
        </div>
      ),
    },
    {
      id: 'stage', accessorKey: 'stageName', header: 'Etapa',
      cell: ({ row }) => etiquetaEtapa(row.original),
    },
    {
      id: 'value', accessorKey: 'valueClp', header: 'Monto CLP',
      cell: ({ row: { original: deal } }) => (
        <>
          <span className={`font-mono ${estilos.monto}`}>{fmtClp(deal.valueClp)}</span>
          {deal.currency === 'UF' && deal.value !== null && <span className={`font-mono ${estilos.datoSecundario}`}>UF {deal.value}</span>}
        </>
      ),
    },
    {
      id: 'created', header: 'Creada', accessorKey: 'createdAt',
      cell: ({ row }) => <time className={`font-mono ${estilos.fechaFila}`} dateTime={row.original.createdAt}>{new Date(row.original.createdAt).toLocaleDateString('es-CL')}</time>,
    },
  ];
  const tableroVacio = pipeline?.stages.every((etapa) => {
    const columna = columnas[etapa.id];
    return columna && !columna.cargando && !columna.error && columna.items.length === 0 && !columna.nextCursor;
  });
  const mostrarNavegacion = vista === 'tablero' && !tableroVacio && (navegacion.anterior || navegacion.siguiente);
  const medirTablero = useCallback((elemento: HTMLDivElement) => {
    const anterior = elemento.scrollLeft > 1;
    const siguiente = elemento.scrollWidth - elemento.clientWidth - elemento.scrollLeft > 1;
    setNavegacion((actual) => actual.anterior === anterior && actual.siguiente === siguiente
      ? actual
      : { anterior, siguiente });
  }, []);

  useEffect(() => {
    const elemento = tablero.current;
    if (vista !== 'tablero' || tableroVacio || !elemento) return;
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

  function desplazarTablero(movimiento: MovimientoTablero, animar = true) {
    const elemento = tablero.current;
    if (!elemento) return;
    const actual = elemento.scrollLeft;
    const fin = elemento.scrollWidth - elemento.clientWidth;
    let destino = movimiento === 'inicio' ? 0 : fin;

    if (movimiento === 'anterior' || movimiento === 'siguiente') {
      const borde = elemento.getBoundingClientRect().left;
      const posiciones = Array.from(elemento.children, (etapa) => etapa.getBoundingClientRect().left - borde + actual);
      destino = movimiento === 'anterior'
        ? posiciones.reverse().find((posicion) => posicion < actual - 1) ?? 0
        : posiciones.find((posicion) => posicion > actual + 1) ?? fin;
    }

    const izquierda = Math.max(0, Math.min(fin, destino));
    if (Math.abs(izquierda - actual) < 1) return;
    const reducirMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    elemento.scrollTo({ left: izquierda, behavior: animar && !reducirMovimiento ? 'smooth' : 'auto' });
  }

  function mostrarEtapaAlArrastrar(e: DragEvent<HTMLDivElement>) {
    if (!mostrarNavegacion || movimientoEnCurso.current || !e.dataTransfer.types.includes(TIPO_ARRASTRE)) return;
    const { left, right } = e.currentTarget.getBoundingClientRect();
    const lado = e.clientX - left < MARGEN_ARRASTRE_PX ? 'anterior'
      : right - e.clientX < MARGEN_ARRASTRE_PX ? 'siguiente' : null;
    if (!lado) {
      bordeArrastre.current = null;
      return;
    }
    const ahora = performance.now();
    if (bordeArrastre.current?.lado !== lado) {
      bordeArrastre.current = { lado, desde: ahora };
    } else if (ahora - bordeArrastre.current.desde >= PAUSA_ARRASTRE_MS) {
      desplazarTablero(lado, false);
      bordeArrastre.current.desde = ahora;
    }
  }

  const etapaDeOtroEmbudo = filtros.stageId && !pipeline?.stages.some((stage) => stage.id === filtros.stageId);
  const motivoDeCierre = motivos?.find((opcion) => opcion.id === motivoPerdidaId)?.id ?? motivos?.[0]?.id ?? '';

  return (
    <Tabs className={estilos.pagina} value={vista} onValueChange={(valor) => {
      if (valor === 'lista') actualizarLista();
      setVista(valor as typeof vista);
    }}>
      <div className={estilos.cabecera}>
        <EncabezadoDePagina
          titulo="Oportunidades"
          apoyo={pipelines?.length === 1 ? pipeline?.name : undefined}
          className={estilos.tituloPagina}
        />
        {pipeline && (
          <div className={estilos.vistas}>
            {pipelines && pipelines.length > 1 && (
              <Select value={pipelineId} onValueChange={cambiarEmbudo}>
                <SelectTrigger className={estilos.selectorEmbudo} aria-label="Embudo"><SelectValue /></SelectTrigger>
                <SelectContent className={estilos.menu}>
                  {pipelines.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <TabsList className={estilos.pestanas} aria-label="Vista de oportunidades">
              <TabsTrigger value="tablero"><Columns3 aria-hidden="true" /> Tablero</TabsTrigger>
              <TabsTrigger value="lista"><List aria-hidden="true" /> Lista</TabsTrigger>
            </TabsList>
            {mostrarNavegacion && (
              <div className={estilos.navegacionTablero} role="group" aria-label="Navegación por etapas">
                <button type="button" aria-label="Etapas anteriores" aria-controls={idTablero}
                  aria-disabled={!navegacion.anterior} onClick={() => {
                    if (navegacion.anterior) desplazarTablero('anterior');
                  }}>
                  <ChevronLeft aria-hidden="true" />
                </button>
                <button type="button" aria-label="Etapas siguientes" aria-controls={idTablero}
                  aria-disabled={!navegacion.siguiente} onClick={() => {
                    if (navegacion.siguiente) desplazarTablero('siguiente');
                  }}>
                  <ChevronRight aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {errorEmbudo ? (
        <ErrorDeCarga mensaje={errorEmbudo} alReintentar={() => setRevisionEmbudo((actual) => actual + 1)} />
      ) : !pipelines ? (
        <div className={estilos.esqueleto} role="status">
          <span className="sr-only">Cargando embudos…</span>
          <Skeleton className="h-52" />
          <Skeleton className="h-52" />
          <Skeleton className="h-52" />
        </div>
      ) : !pipeline ? (
        <EstadoVacio titulo="Prepara las etapas de tus ventas"
          descripcion="Aquí verás tus oportunidades, ordenadas por etapa. Configura el negocio para crear el primer embudo."
          accion={{ etiqueta: 'Configurar mi negocio', href: '/ajustes/ia' }}
          pideleAIAxTi="Arma el embudo de mis ventas con las etapas que uso" />
      ) : (
        <>
          <TabsContent value="tablero" tabIndex={-1} className={estilos.vista}>
            {aviso && <AvisoResultado tono="error">{aviso}</AvisoResultado>}
            {tableroVacio ? (
              <EstadoVacio titulo="Sin oportunidades en este embudo"
                descripcion="Aquí verás cada oportunidad en su etapa. Crea la primera desde una conversación para empezar a seguirla."
                accion={{ etiqueta: 'Ir a una conversación', href: '/bandeja' }} />
            ) : (
              <div
                key={pipeline.id}
                ref={tablero}
                id={idTablero}
                className={estilos.tablero}
                style={{ '--total-etapas': pipeline.stages.length } as CSSProperties}
                role="region"
                aria-label="Tablero por etapas"
                tabIndex={mostrarNavegacion ? 0 : -1}
                aria-keyshortcuts={mostrarNavegacion ? 'ArrowLeft ArrowRight Home End' : undefined}
                onScroll={(e) => medirTablero(e.currentTarget)}
                onDragOver={mostrarEtapaAlArrastrar}
                onDragLeave={(e) => {
                  if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) {
                    bordeArrastre.current = null;
                  }
                }}
                onKeyDown={(e) => {
                  if (!mostrarNavegacion || e.target !== e.currentTarget) return;
                  const movimiento = TECLAS_TABLERO.get(e.key);
                  if (!movimiento) return;
                  e.preventDefault();
                  desplazarTablero(movimiento);
                }}
              >
                {pipeline.stages.map((etapa) => {
                  const columna = columnas[etapa.id];
                  const cargando = !columna || columna.cargando;
                  const cursor = columna?.nextCursor ?? undefined;
                  return (
                    <section
                      key={etapa.id}
                      aria-label={`Etapa ${etapa.name}`}
                      data-etapa={tonoDeEtapa(etapa.type, etapa.position)}
                      data-destino={destinoArrastre === etapa.id || undefined}
                      className={estilos.columna}
                      onDragOver={(e) => {
                        if (!e.dataTransfer.types.includes(TIPO_ARRASTRE) || movimientoEnCurso.current) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        setDestinoArrastre(etapa.id);
                      }}
                      onDragLeave={(e) => {
                        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) {
                          setDestinoArrastre((actual) => actual === etapa.id ? null : actual);
                        }
                      }}
                      onDrop={(e) => soltar(e, etapa)}
                    >
                      <header className={estilos.cabeceraColumna}>
                        <MarcaDeEtapa tipo={etapa.type} />
                        <h2>{etapa.name}</h2>
                        <span className={estilos.cantidad}>
                          <span aria-hidden="true">{cargando && !columna?.items.length ? '—' : (columna?.items.length ?? 0)}{cursor && !cargando && '+'}</span>
                          {!cargando && <span className="sr-only">{columna.items.length} oportunidades cargadas{cursor && ', hay más disponibles'}</span>}
                        </span>
                      </header>
                      <div className={estilos.cuerpoColumna} aria-busy={cargando}>
                        {columna?.items.map((deal) => (
                          <TarjetaDeal key={deal.id} deal={deal} onDragEnd={() => {
                            bordeArrastre.current = null;
                            setDestinoArrastre(null);
                          }} />
                        ))}
                        {cargando ? (
                          <div role="status">
                            <span className="sr-only">Cargando oportunidades…</span>
                            <Skeleton className="h-24" />
                          </div>
                        ) : columna.error ? (
                          <ErrorDeCarga mensaje={columna.error} alReintentar={() => void cargarColumna(etapa, cursor)} />
                        ) : columna.items.length === 0 && !cursor ? (
                          <div className={estilos.columnaVacia}><Inbox aria-hidden="true" /> <span>Sin oportunidades</span></div>
                        ) : cursor ? (
                          <Button variant="fantasma" size="chico" className={estilos.cargarMas} onClick={() => void cargarColumna(etapa, cursor)}>
                            <ArrowDown aria-hidden="true" /> Cargar más
                          </Button>
                        ) : null}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </TabsContent>
          <TabsContent value="lista" tabIndex={-1} className={estilos.vista}>
            <section className={estilos.filtros} aria-label="Filtros de oportunidades">
              <form className={estilos.camposFiltro} noValidate onSubmit={(e) => { e.preventDefault(); actualizarLista(); }}>
                <div className={estilos.campo}>
                  <label htmlFor="oportunidades-etapa">Etapa</label>
                  <Select value={filtros.stageId || TODAS} onValueChange={(valor) => setFiltros({ ...filtros, stageId: valor === TODAS ? '' : valor })}>
                    <SelectTrigger id="oportunidades-etapa"><SelectValue /></SelectTrigger>
                    <SelectContent className={estilos.menu}>
                      <SelectItem value={TODAS}>Todas</SelectItem>
                      {etapaDeOtroEmbudo && <SelectItem value={filtros.stageId} disabled>Etapa de otro embudo</SelectItem>}
                      {pipeline.stages.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className={estilos.campo}>
                  <label htmlFor="oportunidades-dueno">Dueño</label>
                  <Select value={filtros.owner || VISIBILIDAD} onValueChange={(valor) => setFiltros({ ...filtros, owner: valor === VISIBILIDAD ? '' : valor })}>
                    <SelectTrigger id="oportunidades-dueno"><SelectValue /></SelectTrigger>
                    <SelectContent className={estilos.menu}>
                      <SelectItem value={VISIBILIDAD}>Según mi visibilidad</SelectItem>
                      <SelectItem value="me">Solo las mías</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className={estilos.campo}>
                  <label htmlFor="oportunidades-monto-min">Valor desde (CLP)</label>
                  <Input id="oportunidades-monto-min" type="number" inputMode="numeric" placeholder="Sin mínimo" className="font-mono"
                    value={filtros.valueClpMin ?? ''} onChange={(e) => setFiltros({ ...filtros, valueClpMin: e.target.value })} />
                </div>
                <div className={estilos.campo}>
                  <label htmlFor="oportunidades-monto-max">Valor hasta (CLP)</label>
                  <Input id="oportunidades-monto-max" type="number" inputMode="numeric" placeholder="Sin máximo" className="font-mono"
                    value={filtros.valueClpMax ?? ''} onChange={(e) => setFiltros({ ...filtros, valueClpMax: e.target.value })} />
                </div>
                <div className={estilos.campo}>
                  <label htmlFor="oportunidades-etiqueta">Etiqueta</label>
                  <Input id="oportunidades-etiqueta" value={filtros.tag ?? ''} onChange={(e) => setFiltros({ ...filtros, tag: e.target.value })} />
                </div>
                <Button type="submit" size="chico" className={estilos.aplicarFiltro}>
                  <SlidersHorizontal aria-hidden="true" /> Filtrar
                </Button>
              </form>
              <div className={estilos.filtrosGuardados}>
                {!!guardados?.length && (
                  <ul className={estilos.chips} aria-label="Filtros guardados">
                    {guardados.map((filtro) => (
                      <li key={filtro.id} className={estilos.chip}>
                        <button type="button" onClick={() => setFiltros(filtro.filters)}>{filtro.name}</button>
                        <button type="button" aria-label={`Borrar filtro ${filtro.name}`} disabled={editandoGuardados}
                          onClick={() => void borrarFiltro(filtro.id)}>
                          <X aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <form className={estilos.guardarFiltro} onSubmit={(e) => { e.preventDefault(); void guardarFiltro(); }}>
                  <Input aria-label="Nombre del filtro guardado" placeholder="Guardar filtro como…" value={nombreFiltro}
                    onChange={(e) => setNombreFiltro(e.target.value)} />
                  <Button type="submit" variant="secundario" size="chico" disabled={!guardados || !nombreFiltro.trim() || editandoGuardados}>
                    <BookmarkPlus aria-hidden="true" /> Guardar
                  </Button>
                </form>
                {!guardados && !errorGuardados && <p className="sr-only" role="status">Cargando filtros guardados…</p>}
                {errorGuardados && <ErrorDeCarga mensaje={errorGuardados} alReintentar={() => setRevisionGuardados((actual) => actual + 1)} />}
                {errorEdicionFiltro && <p className={estilos.errorFormulario} role="alert">{errorEdicionFiltro}</p>}
              </div>
            </section>

            <div className={estilos.tabla} data-sin-filas={lista.length === 0 && !(cargandoLista && respuestaLista?.pagina)}
              data-sin-paginacion={lista.length === 0 && !historialLista.length && !listaCursor}>
              <DataTable label="Oportunidades" columns={columnasLista} rows={lista} sorting={sorting}
                onSort={(orden) => { setSorting(orden); primeraLista(); }} selection={selection} onSelection={setSelection}
                nextCursor={listaCursor} loading={cargandoLista} mobileColumns={['title']} canPrevious={historialLista.length > 0}
                onNext={() => {
                  if (!listaCursor) return;
                  setHistorialLista((historial) => [...historial, listaActual]);
                  setListaActual(listaCursor);
                  setSelection({});
                }}
                onPrevious={() => {
                  setListaActual(historialLista.at(-1));
                  setHistorialLista((historial) => historial.slice(0, -1));
                  setSelection({});
                }}
              >
                <EtiquetarSeleccion tenant={tenant}
                  contactIds={cargandoLista ? [] : lista.filter((deal) => selection[deal.id]).map((deal) => deal.contactId)}
                  onDone={() => setSelection((actual) => actual === selection ? {} : actual)} />
              </DataTable>
              {cargandoLista ? (
                <div className={estilos.cargaLista} role="status">
                  <span className={lista.length ? estilos.actualizando : 'sr-only'}>Cargando oportunidades…</span>
                  {!lista.length && <><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></>}
                </div>
              ) : errorLista ? (
                <ErrorDeCarga mensaje={errorLista} alReintentar={actualizarLista} />
              ) : lista.length === 0 ? (
                <EstadoVacio compacto
                  titulo={hayFiltros ? 'Ninguna oportunidad coincide' : 'Sin oportunidades en este embudo'}
                  descripcion={hayFiltros ? 'Quita los filtros para volver a ver las oportunidades del embudo.' : 'Crea una oportunidad desde una conversación para seguirla por sus etapas.'}
                  accion={hayFiltros ? { etiqueta: 'Limpiar filtros', onClick: () => setFiltros({}) } : { etiqueta: 'Ir a una conversación', href: '/bandeja' }} />
              ) : null}
            </div>
          </TabsContent>
        </>
      )}

      <Dialog open={pendiente !== null} onOpenChange={(abierto) => { if (!abierto && !moviendo) setPendiente(null); }}>
        <DialogContent onCloseAutoFocus={(e) => { e.preventDefault(); tablero.current?.focus(); }}>
          <DialogHeader>
            <DialogTitle>{pendiente?.hasta.type === 'lost' ? 'Cerrar como perdida' : 'Retroceder de etapa'}</DialogTitle>
            <DialogDescription>
              {pendiente?.hasta.type === 'lost'
                ? 'Elige el motivo de la lista del negocio; queda en la historia.'
                : 'Cuéntanos el motivo; queda en la historia de la oportunidad.'}
            </DialogDescription>
          </DialogHeader>
          {pendiente?.hasta.type === 'lost' ? (
            errorMotivos ? (
              <ErrorDeCarga mensaje={errorMotivos} alReintentar={() => setRevisionMotivos((actual) => actual + 1)} />
            ) : motivos === null ? (
              <p role="status" className="text-sm text-muted">Cargando motivos de pérdida…</p>
            ) : motivos.length === 0 ? (
              <p className="text-sm text-muted">No hay motivos de pérdida configurados.</p>
            ) : (
              <Select value={motivoDeCierre} onValueChange={setMotivoPerdidaId} disabled={moviendo}>
                <SelectTrigger className="h-control w-full bg-field" aria-label="Motivo de pérdida"><SelectValue /></SelectTrigger>
                <SelectContent className={estilos.menu}>
                  {motivos.map((m) => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}
                </SelectContent>
              </Select>
            )
          ) : (
            <Input aria-label="Motivo" placeholder="Motivo del retroceso" value={motivo} disabled={moviendo}
              onChange={(e) => setMotivo(e.target.value)} />
          )}
          {errorMovimiento && <p className={estilos.errorFormulario} role="alert">{errorMovimiento}</p>}
          <DialogFooter>
            <Button variant="secundario" disabled={moviendo} onClick={() => setPendiente(null)}>Cancelar</Button>
            <Button
              disabled={moviendo || (pendiente?.hasta.type === 'lost' ? !motivoDeCierre || !!errorMotivos : !motivo.trim())}
              onClick={() => {
                if (!pendiente) return;
                const extra: Record<string, string> = pendiente.hasta.type === 'lost'
                  ? { lostReasonId: motivoDeCierre }
                  : { reason: motivo.trim() };
                void ejecutarMovimiento(pendiente.deal, pendiente.hasta, extra);
              }}
            >
              {moviendo ? 'Guardando…' : pendiente?.hasta.type === 'lost' ? 'Cerrar perdida' : 'Mover'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}
