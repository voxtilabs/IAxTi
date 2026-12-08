'use client';

import { AvisoResultado, EncabezadoDePagina } from '@iaxti/ui/react';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowDownNarrowWide, ArrowDownWideNarrow, Bell, Check, CircleHelp, Clock3, Flag, Inbox, List, Search, SlidersHorizontal, UserRound, type LucideIcon } from 'lucide-react';
import {
  Button, Dialog, DialogContent, DialogTitle, DialogDescription, toast,
  EstadoVacio,
  Badge,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  Input,
  Skeleton,
  cn,
  iniciales,
  useSession,
  nombreVisible,
} from '@iaxti/ui/react';
import { estaEscribiendo } from '../../lib/teclado';
import { usePublicarContextoVisualDelAsistente } from '../../lib/contexto-visual-del-asistente';
import { usePieza, type Pieza } from '../arranque';
import type { SecuenciaDto, InscripcionDto } from './secuencias-ficha';
import { useSelectedTenant } from '../tenant-switcher';
import {
  apiFetch,
  type BusquedaHit,
  type ConversacionDetalle,
  type ConversacionItem,
  type Mensaje,
  type AnalisisDto,
  type EtiquetaDto,
  type FichaContacto as FichaDeContacto,
  type NotaDto,
  type PlantillaDto,
  type QuickReplyDto,
  type SugerenciaDto,
  avisoDe,
  type Aviso,
} from '../../lib/api';
import { Chat, type LimitesDeAdjunto } from './chat';
import { CanalBandeja } from './canal-bandeja';
import { Ficha } from './ficha';
import { ESTADOS, fmtEspera, insigniaDePrioridad } from './estado';
import styles from './bandeja.module.css';

// La bandeja comparte selección entre la vista dividida, la lista de trabajo
// y los paneles apilados en móvil. Realtime avisa sólo ids; la API aplica
// los permisos al refrescar el contenido.

type Vista = 'todas' | 'mi_cola' | 'sin_responder';
type Pane = 'lista' | 'chat' | 'ficha';
type OrdenHilos = 'original' | 'recientes' | 'antiguos' | 'espera';
type EstadoBusqueda =
  | { estado: 'cargando'; consulta: string }
  | { estado: 'lista'; consulta: string; hits: BusquedaHit[] }
  | { estado: 'error'; consulta: string; aviso: Aviso };

const COLAS: { id: Vista; nombre: string; icono: LucideIcon }[] = [
  { id: 'todas', nombre: 'Todas', icono: Inbox },
  { id: 'mi_cola', nombre: 'Mi cola', icono: UserRound },
  { id: 'sin_responder', nombre: 'Sin responder', icono: Clock3 },
];

const ORDENES: { id: OrdenHilos; nombre: string; icono: LucideIcon }[] = [
  { id: 'original', nombre: 'Orden original', icono: List },
  { id: 'recientes', nombre: 'Más recientes', icono: ArrowDownWideNarrow },
  { id: 'antiguos', nombre: 'Más antiguos', icono: ArrowDownNarrowWide },
  { id: 'espera', nombre: 'Mayor espera', icono: Clock3 },
];

const FECHA_DE_MENSAJE = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' });

function ordenarHilos(items: ConversacionItem[] | null, orden: OrdenHilos) {
  if (items === null || orden === 'original') return items;

  const valor = (hilo: ConversacionItem) => {
    if (orden === 'espera') return hilo.unansweredSeconds;
    const fecha = Date.parse(hilo.lastMessageAt ?? '');
    return Number.isFinite(fecha) ? fecha : null;
  };

  return [...items].sort((primero, segundo) => {
    const a = valor(primero);
    const b = valor(segundo);
    if (a === null) return b === null ? 0 : 1;
    if (b === null) return -1;
    return orden === 'antiguos' ? a - b : b - a;
  });
}

interface SinSugerenciaDto {
  codigo: string;
  texto: string;
  queHacer?: string;
  loArreglaElNegocio: boolean;
}

interface RespuestaDeSugerencia {
  sugerencia: SugerenciaDto | null;
  motivo: SinSugerenciaDto | null;
}

/**
 * Cuántos mensajes trae cada página (#581).
 *
 * Es el mismo número que el servidor usa por omisión, y va explícito acá por un
 * motivo: la pantalla decide «puede haber anteriores» comparando cuántos vinieron
 * contra cuántos pidió. Si el número vive solo en el servidor, esa comparación se
 * hace contra una suposición y el botón de «ver lo anterior» aparece o desaparece
 * por su cuenta el día que alguien cambie el defecto.
 */
const PAGINA_MENSAJES = 50;

/**
 * Lo que contesta `GET /conversations/:id/arranque` (#761).
 *
 * Cada pieza trae su estado porque «no tienes permiso» no es «no hay»: un `null`
 * para los dos haría que el panel diga «sin notas» a quien no puede verlas.
 */
interface ArranqueUrgente {
  conversacion: ConversacionDetalle;
  limitesDeAdjunto: LimitesDeAdjunto;
  mensajes: Pieza<Mensaje[]>;
}

/**
 * Tres piezas, no siete: la ficha del contacto y las secuencias las piden sus
 * propios componentes cuando se abren, que es otro momento y con otros
 * parámetros. Traerlas acá era pagar cuatro consultas por apertura para tirar
 * el resultado.
 */
interface ArranqueDeFicha {
  notas: Pieza<NotaDto[]>;
  sugerencia: Pieza<RespuestaDeSugerencia>;
  analisis: Pieza<AnalisisDto>;
  contacto: Pieza<FichaDeContacto | null>;
  etiquetasDelContacto: Pieza<EtiquetaDto[]>;
  /**
   * Las inscripciones son del CONTACTO; el catálogo de secuencias no — ese sale
   * del arranque del shell, porque es del negocio y es el mismo para toda
   * conversación. Un dato vive donde dice su alcance.
   */
  inscripciones: Pieza<InscripcionDto[]>;
}

function retirarConversacionDeUrl(esperada?: string) {
  const url = new URL(window.location.href);
  const actual = url.searchParams.get('conversationId');
  if (!actual || (esperada && actual !== esperada)) return;
  url.searchParams.delete('conversationId');
  window.history.replaceState(null, '', url);
}

export function Bandeja() {
  const tenant = useSelectedTenant();
  const conversacionEnUrl = useSearchParams().get('conversationId');
  const [ubicacion, setUbicacion] = useState<{ tenant: string | null; heredada: string | null }>({ tenant, heredada: null });
  if (ubicacion.tenant !== tenant) {
    setUbicacion({ tenant, heredada: ubicacion.tenant ? conversacionEnUrl : null });
  }
  useEffect(() => {
    if (ubicacion.heredada) retirarConversacionDeUrl(ubicacion.heredada);
  }, [ubicacion]);
  const destino = ubicacion.heredada === conversacionEnUrl ? null : conversacionEnUrl;
  return tenant ? <BandejaDelNegocio key={tenant} tenant={tenant} destino={destino} />
    : <p className="p-8 text-muted">Elige un negocio en el selector para ver su bandeja.</p>;
}

function BandejaDelNegocio({ tenant, destino }: { tenant: string; destino: string | null }) {
  const { supabase, session, config } = useSession();
  const ayudaTrigger = useRef<HTMLButtonElement>(null);
  const panelLista = useRef<HTMLElement>(null);
  const panelChat = useRef<HTMLElement>(null);
  const panelFicha = useRef<HTMLElement>(null);
  const focoAlCambiarVista = useRef<string | null>(null);
  const botonFichaMovil = useRef<HTMLButtonElement>(null);
  const campoBusqueda = useRef<HTMLInputElement>(null);
  const [ayuda, setAyuda] = useState(false);
  const atajoEnCurso = useRef(false);
  const [vista, setVista] = useState<Vista>('todas');
  const [orden, setOrden] = useState<OrdenHilos>('original');
  const [cargaLista, setCargaLista] = useState<
    | { vista: Vista; estado: 'lista'; items: ConversacionItem[] }
    | { vista: Vista; estado: 'error'; aviso: Aviso }
    | null
  >(null);
  const vistaActual = useRef(vista);
  vistaActual.current = vista;
  const ultimoIntentoLista = useRef(0);
  const items = cargaLista?.vista === vista && cargaLista.estado === 'lista' ? cargaLista.items : null;
  const errorLista = cargaLista?.vista === vista && cargaLista.estado === 'error' ? cargaLista.aviso : null;
  const itemsOrdenados = useMemo(() => ordenarHilos(items, orden), [items, orden]);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const ultimoIntentoHilo = useRef(0);
  const [detalle, setDetalle] = useState<ConversacionDetalle | null>(null);
  const [errorDeApertura, setErrorDeApertura] = useState<{ id: string; aviso: Aviso } | null>(null);
  const [limites, setLimites] = useState<LimitesDeAdjunto | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[] | null>(null);
  // Cuántos trae cada página y si puede haber más. Si la página vino COMPLETA
  // puede haber anteriores; si vino corta, se llegó al principio del hilo. No se
  // cuenta cuántos quedan: sería una consulta sobre meses de mensajes para
  // responder algo que no se muestra en ningún lado (#581).
  const [hayAnteriores, setHayAnteriores] = useState(false);
  const [trayendoAnteriores, setTrayendoAnteriores] = useState(false);
  const [pane, setPane] = useState<Pane>('lista');
  const [enEscritorio, setEnEscritorio] = useState(false);
  const [fichaEscritorioAbierta, setFichaEscritorioAbierta] = useState(true);
  const [accionesDetalle, setAccionesDetalle] = useState<HTMLDivElement | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [atajos, setAtajos] = useState<QuickReplyDto[]>([]);
  /** Plantillas del negocio; null hasta que alguien abra el selector (#460). */
  const [plantillas, setPlantillas] = useState<PlantillaDto[] | null>(null);
  const [notas, setNotas] = useState<Pieza<NotaDto[]> | null>(null);
  const [sugerencia, setSugerencia] = useState<SugerenciaDto | null>(null);
  const solicitudesModo = useRef(new Set<string>());
  const [modosPendientes, setModosPendientes] = useState<string[]>([]);
  // Por qué NO hay sugerencia (#436). Sin esto, las cinco causas —sin
  // llave, sin asistente, apagado, sin saldo, todavía trabajando— se ven
  // igual desde acá: el panel vacío.
  const [sinSugerencia, setSinSugerencia] = useState<SinSugerenciaDto | null>(null);
  // Qué saliente se está reintentando (#445): sin esto, dos clics seguidos
  // mandan dos recuperaciones del mismo pedido.
  const [reintentando, setReintentando] = useState<string | null>(null);
  const [analisis, setAnalisis] = useState<AnalisisDto | null>(null);
  /**
   * Lo de la FICHA, que viene en el mismo arranque y baja por props (#761).
   *
   * `null` significa «todavía no» o «no se puede ver», y los componentes de
   * abajo tratan las dos igual que antes: piden lo suyo si no les llega nada.
   * Así la pantalla de contactos —que usa el mismo `FichaContacto` y no tiene
   * conversación— sigue funcionando sin cambios.
   */
  const [fichaDelContacto, setFichaDelContacto] = useState<FichaDeContacto | null>(null);
  const [etiquetasDelContacto, setEtiquetasDelContacto] = useState<EtiquetaDto[]>([]);
  const [inscripciones, setInscripciones] = useState<InscripcionDto[] | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [estadoBusqueda, setEstadoBusqueda] = useState<EstadoBusqueda | null>(null);
  const solicitudBusqueda = useRef<AbortController | null>(null);
  const seleccionRef = useRef<string | null>(null);
  seleccionRef.current = seleccion;
  const detalleAbierto = detalle?.id === seleccion ? detalle : null;
  const errorDelHilo = errorDeApertura?.id === seleccion ? errorDeApertura.aviso : null;
  usePublicarContextoVisualDelAsistente(detalle && detalle.id === seleccion && (enEscritorio || pane !== 'lista') ? {
    tipo: 'Conversación',
    nombre: nombreVisible({ name: detalle.contactName, phone: detalle.contactPhone, channel: detalle.channel, identity: detalle.contactIdentity }),
  } : null);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1190px)');
    const actualizar = () => {
      const enfocado = document.activeElement;
      const controles = [panelChat.current, panelFicha.current].flatMap((panel) =>
        Array.from(panel?.querySelectorAll<HTMLButtonElement>('[data-control-conversacion]') ?? []),
      );
      const control = controles.find((boton) => {
        const menu = boton.getAttribute('aria-controls');
        return boton === enfocado || Boolean(menu && document.getElementById(menu)?.contains(enfocado));
      });
      focoAlCambiarVista.current = control?.dataset.controlConversacion ?? null;
      setEnEscritorio(media.matches);
    };
    actualizar();
    media.addEventListener('change', actualizar);
    return () => media.removeEventListener('change', actualizar);
  }, []);

  useLayoutEffect(() => {
    const control = focoAlCambiarVista.current;
    focoAlCambiarVista.current = null;
    if (!control || document.activeElement !== document.body) return;
    const selector = `[data-control-conversacion="${control}"]`;
    const destino = panelChat.current?.querySelector<HTMLButtonElement>(selector)
      ?? panelFicha.current?.querySelector<HTMLButtonElement>(selector);
    if (destino?.getClientRects().length) destino.focus({ preventScroll: true });
  }, [enEscritorio]);

  useEffect(() => {
    if (destino && /^[0-9a-f-]{36}$/i.test(destino)) {
      setSeleccion(destino);
      setPane('chat');
    }
  }, [destino]);

  useEffect(() => {
    const volver = () => {
      if (!new URL(window.location.href).searchParams.has('conversationId')) {
        setSeleccion(null);
        setPane('lista');
      }
    };
    window.addEventListener('popstate', volver);
    return () => window.removeEventListener('popstate', volver);
  }, []);

  useEffect(() => () => solicitudBusqueda.current?.abort(), []);

  function abrirConversacion(id: string, desdeResultado = false) {
    const url = new URL(window.location.href);
    if (url.searchParams.get('conversationId') !== id) {
      url.searchParams.set('conversationId', id);
      window.history.replaceState(null, '', url);
    }
    setSeleccion(id);
    setPane('chat');
    window.requestAnimationFrame(() => {
      if (desdeResultado || !panelLista.current?.getClientRects().length) {
        panelChat.current?.focus({ preventScroll: true });
      }
    });
  }

  function volverALista() {
    retirarConversacionDeUrl();
    setPane('lista');
    window.requestAnimationFrame(() => {
      const control = panelLista.current?.querySelector<HTMLElement>('[aria-current="true"]')
        ?? panelLista.current?.querySelector<HTMLElement>('input[type="search"]');
      control?.focus();
    });
  }

  function verFicha() {
    setPane('ficha');
    window.requestAnimationFrame(() => panelFicha.current?.focus({ preventScroll: true }));
  }

  function volverAlChat() {
    setPane('chat');
    window.requestAnimationFrame(() => botonFichaMovil.current?.focus({ preventScroll: true }));
  }

  const cargarLista = useCallback(async () => {
    if (!session || !tenant || vistaActual.current !== vista) return;
    const intento = ++ultimoIntentoLista.current;
    const sigueVigente = () => intento === ultimoIntentoLista.current && vistaActual.current === vista;
    const query = vista === 'todas' ? '' : `?view=${vista}`;
    try {
      const res = await apiFetch<{ items: ConversacionItem[] }>(
        config, session, tenant, `/conversations${query}`,
      );
      if (sigueVigente()) setCargaLista({ vista, estado: 'lista', items: res.items });
    } catch (err) {
      if (sigueVigente()) setCargaLista({ vista, estado: 'error', aviso: avisoDe(err) });
    }
  }, [config, session, tenant, vista]);

  /**
   * Traer los mensajes ANTERIORES a los que ya están (#581).
   *
   * El cursor es el `seq` del más viejo que tenemos, y no su fecha: `seq` es
   * estrictamente creciente por conversación, así que no se puede saltar ni
   * repetir un mensaje aunque dos lleguen en el mismo milisegundo — y en
   * WhatsApp llegan ráfagas.
   *
   * Los anteriores se pegan al FINAL del arreglo porque la lista viaja del más
   * nuevo al más viejo; la pantalla la da vuelta para dibujar.
   */
  const traerAnteriores = useCallback(async () => {
    if (!session || !tenant || !seleccion || trayendoAnteriores) return;
    const actuales = mensajes;
    if (!actuales || actuales.length === 0) return;
    const masViejo = actuales[actuales.length - 1];
    if (!masViejo?.seq) return;
    setTrayendoAnteriores(true);
    try {
      const anteriores = await apiFetch<Mensaje[]>(
        config,
        session,
        tenant,
        `/conversations/${seleccion}/messages?limit=${PAGINA_MENSAJES}&antesDe=${masViejo.seq}`,
      );
      setMensajes((previos) => [...(previos ?? []), ...anteriores]);
      setHayAnteriores(anteriores.length >= PAGINA_MENSAJES);
    } catch (err) {
      setAviso(avisoDe(err));
    } finally {
      setTrayendoAnteriores(false);
    }
  }, [config, session, tenant, seleccion, mensajes, trayendoAnteriores]);

  const cargarConversacion = useCallback(
    async (id: string) => {
      if (!session || !tenant || seleccionRef.current !== id) return;
      const intento = ++ultimoIntentoHilo.current;
      const sigueAbierta = () => seleccionRef.current === id && ultimoIntentoHilo.current === intento;
      try {
        /**
         * Dos llamadas en vez de seis (#761), SIN deshacer lo de #690.
         *
         * La primera versión de esto era una sola llamada que traía todo, y las
         * pruebas de #690 la frenaron — con razón. Esas seis peticiones estaban
         * separadas a propósito: la pantalla se dibuja CUANDO LLEGA el hilo en
         * vez de esperar a la última, porque el 28/09 el proveedor de IA se puso
         * a encolar y la misma petición pasó de 2 s a 170 s con la bandeja en
         * blanco. Y una respuesta agrupada es PEOR que un `Promise.all`: dentro
         * de una respuesta HTTP no hay forma de dibujar lo que ya llegó.
         *
         * Así que el arranque son dos: el urgente —hilo, mensajes y qué se puede
         * adjuntar, todo lectura de base— que es el único que se espera, y la
         * ficha, que entra sola y puede no llegar.
         *
         * Lo que se gana: 6 puertas → 2, y cada una pagaba su propio
         * BEGIN/set_config/COMMIT (#711: 64 ms por viaje).
         */
        const pedir = <T,>(ruta: string) => apiFetch<T>(config, session, tenant, ruta);

        // Lo urgente: el hilo y poder responder.
        const loUrgente = pedir<ArranqueUrgente>(`/conversations/${id}/arranque`).then((a) => {
          if (!sigueAbierta()) return;
          setErrorDeApertura(null);
          setDetalle(a.conversacion);
          const mensajes = a.mensajes.estado === 'ok' ? a.mensajes.dato : null;
          setMensajes(mensajes);
          setHayAnteriores(mensajes !== null && mensajes.length >= PAGINA_MENSAJES);
          setLimites(a.limitesDeAdjunto);
        });

        // Y la ficha entra sola. Las notas conservan su estado para distinguir
        // una lista vacía de una carga pendiente o denegada.
        void pedir<ArranqueDeFicha>(`/conversations/${id}/arranque/ficha`)
          .then((f) => {
            if (!sigueAbierta()) return;
            setNotas(f.notas);
            setSugerencia(f.sugerencia.estado === 'ok' ? f.sugerencia.dato.sugerencia : null);
            setSinSugerencia(f.sugerencia.estado === 'ok' ? f.sugerencia.dato.motivo : null);
            setAnalisis(f.analisis.estado === 'ok' ? f.analisis.dato : null);
            // Lo de la ficha baja por props: antes cada componente lo pedía por
            // su cuenta y eran cuatro puertas más por conversación abierta,
            // medidas en el e2e de #711.
            setFichaDelContacto(f.contacto.estado === 'ok' ? f.contacto.dato : null);
            setEtiquetasDelContacto(
              f.etiquetasDelContacto.estado === 'ok' ? f.etiquetasDelContacto.dato : [],
            );
            setInscripciones(f.inscripciones.estado === 'ok' ? f.inscripciones.dato : null);
          })
          .catch(() => {
            if (sigueAbierta()) setNotas({ estado: 'falla' });
          });

        // Solo se espera lo urgente: si ESO falla, la pantalla lo dice.
        await loUrgente;
      } catch (err) {
        if (!sigueAbierta()) return;
        setErrorDeApertura({ id, aviso: avisoDe(err) });
      }
    },
    [config, session, tenant],
  );

  useEffect(() => void cargarLista(), [cargarLista]);
  // Los atajos vienen del arranque del shell (#761): son del negocio y míos,
  // no de la conversación, así que se piden una vez por sesión y no por tenant
  // en cada montaje de la bandeja.
  // El catálogo de secuencias del negocio, del arranque del shell: igual para
  // toda conversación, así que no se descarta al cambiar de contacto.
  const secuenciasDelNegocio = usePieza('secuencias');
  const secuencias = (secuenciasDelNegocio.dato as SecuenciaDto[] | undefined) ?? null;
  const atajosDelArranque = usePieza('respuestasRapidas');
  useEffect(() => {
    if (atajosDelArranque.puedeVerla && atajosDelArranque.dato) {
      setAtajos(atajosDelArranque.dato as QuickReplyDto[]);
    }
  }, [atajosDelArranque.puedeVerla, atajosDelArranque.dato]);
  useEffect(() => {
    if (seleccion) {
      /**
       * TODO lo de la conversación anterior se descarta, no solo el hilo.
       *
       * Faltaban seis: `notas`, `sugerencia`, `sinSugerencia`, `analisis`, la
       * ficha del contacto y sus etiquetas. Y el hueco lo abrió #761 al partir
       * el arranque en dos llamadas: cuando vuelve la URGENTE —hilo y
       * mensajes— `detalle` ya es el contacto NUEVO, pero lo de la ficha sigue
       * siendo del anterior hasta que llega la segunda respuesta.
       *
       * O sea que durante esa ventana la pantalla muestra **las notas internas
       * de un cliente bajo el nombre de otro**. En una bandeja compartida eso
       * no es un parpadeo: es leer sobre Ana lo que el equipo escribió sobre
       * Pedro, y actuar en consecuencia.
       *
       * Antes de #761 no pasaba porque cada pieza tenía su propia llamada y su
       * propio `setX(null)` al empezar. Agrupar movió el momento en que llega
       * cada dato, y los reinicios se quedaron donde estaban.
       */
      setDetalle(null);
      setErrorDeApertura(null);
      setMensajes(null);
      setLimites(null);
      setHayAnteriores(false);
      setNotas(null);
      setSugerencia(null);
      setSinSugerencia(null);
      setAnalisis(null);
      setFichaDelContacto(null);
      setEtiquetasDelContacto([]);
      setInscripciones(null);
      void cargarConversacion(seleccion);
    }
  }, [seleccion, cargarConversacion]);

  // Realtime por broadcast (SPEC §40): canal privado del tenant; cualquier
  // evento refresca la lista, y la conversación abierta si es la suya.
  useEffect(() => {
    if (!session || !tenant) return;
    supabase.realtime.setAuth(session.access_token);
    const canal = supabase
      .channel(`tenant:${tenant}:bandeja`, { config: { private: true } })
      .on('broadcast', { event: '*' }, (msg) => {
        void cargarLista();
        const payload = msg.payload as { conversationId?: string } | undefined;
        if (payload?.conversationId && payload.conversationId === seleccionRef.current) {
          void cargarConversacion(payload.conversationId);
        }
      });
    canal.subscribe();
    return () => void supabase.removeChannel(canal);
  }, [supabase, session, tenant, cargarLista, cargarConversacion]);

  /**
   * Devuelve si la acción SALIÓ. Antes era `void` y se tragaba el fallo: quien
   * la llamaba no podía distinguir un envío bueno de uno rechazado, así que la
   * bandeja mostraba el aviso y al mismo tiempo borraba el borrador (#560).
   */
  /**
   * El mensaje que se dibuja ANTES de que el servidor conteste (#671).
   *
   * Responder tomaba el POST más seis llamadas de recarga, y hasta que volvía la
   * última el chat se veía igual que antes de apretar Enviar. Con el proveedor
   * lento eso son segundos mirando una pantalla que no acusa recibo, y la reacción
   * natural es apretar otra vez.
   *
   * Nace en `queued`, que es el estado real —aún no salió— y el mismo que usa la
   * entrega: cuando vuelve el servidor, el mensaje de verdad lo reemplaza con su
   * id y su estado. Si falla, se saca.
   */
  function mensajeOptimista(body: unknown, previos: Mensaje[] | null): Mensaje | null {
    const texto = (body as { body?: unknown })?.body;
    if (typeof texto !== 'string' || texto.trim() === '') return null;
    const tope = (previos ?? []).reduce((max, m) => Math.max(max, m.seq ?? 0), 0);
    return {
      id: `optimista-${Date.now()}`,
      direction: 'out',
      type: 'text',
      body: texto,
      deliveryStatus: 'queued',
      authorKind: 'user',
      seq: tope + 1,
      createdAt: new Date().toISOString(),
    };
  }

  async function accion(path: string, body: unknown): Promise<boolean> {
    if (!session || !tenant || !seleccion) return false;
    setAviso(null);
    // Solo los mensajes: resolver o asignar no tiene nada que dibujar antes de
    // tiempo, y adelantarse ahí sería mentir sobre un estado que no cambió.
    const optimista = path === '/messages' ? mensajeOptimista(body, mensajes) : null;
    if (optimista) setMensajes((previos) => [optimista, ...(previos ?? [])]);
    try {
      await apiFetch(config, session, tenant, `/conversations/${seleccion}${path}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      // Un cambio de ESTADO refresca solo el detalle y la lista (#654).
      //
      // `cargarConversacion` pide SEIS cosas en paralelo: detalle, mensajes,
      // notas, sugerencia del copiloto, análisis y límites de adjunto. Resolver,
      // asignar o posponer no cambia ninguna de las cinco últimas, y sin embargo
      // el encabezado no mostraba el estado nuevo hasta que volvía la más lenta
      // —que puede ser la sugerencia, que la calcula un modelo—. Una acción ya
      // confirmada por el servidor se veía colgada esperando a la IA.
      //
      // Para todo lo demás se recarga el paquete entero, y eso NO es por las
      // dudas: al responder, el mensaje nuevo aparece porque se recargan los
      // mensajes. La primera versión de este arreglo lo aplicó a todas las
      // acciones y el mensaje enviado dejó de aparecer en el chat — lo cazó la
      // prueba de la bandeja, fallando en otro punto.
      if (path === '/state') {
        const [d] = await Promise.all([
          apiFetch<ConversacionDetalle>(config, session, tenant, `/conversations/${seleccion}`),
          cargarLista(),
        ]);
        if (seleccionRef.current === seleccion) setDetalle(d);
      } else {
        await Promise.all([cargarConversacion(seleccion), cargarLista()]);
      }
      toast.success(path === '/state' && (body as { state?: string }).state === 'resolved' ? 'Conversación resuelta' : 'Conversación actualizada');
      return true;
    } catch (err) {
      // Se saca el que se adelantó: dejarlo ahí diría que el mensaje salió.
      if (optimista) setMensajes((previos) => (previos ?? []).filter((m) => m.id !== optimista.id));
      setAviso(avisoDe(err));
      return false;
    }
  }

  function cambiarBusqueda(valor: string) {
    solicitudBusqueda.current?.abort();
    setBusqueda(valor);
    setEstadoBusqueda(null);
  }

  async function buscar(valor: string): Promise<void> {
    if (!session || !tenant) return;
    const consulta = valor.trim();
    if (!consulta) return;
    solicitudBusqueda.current?.abort();
    const solicitud = new AbortController();
    solicitudBusqueda.current = solicitud;
    setEstadoBusqueda({ estado: 'cargando', consulta });
    try {
      const hits = await apiFetch<BusquedaHit[]>(config, session, tenant, `/search?q=${encodeURIComponent(consulta)}`, {
        signal: solicitud.signal,
      });
      if (!solicitud.signal.aborted) setEstadoBusqueda({ estado: 'lista', consulta, hits });
    } catch (err) {
      if (!solicitud.signal.aborted) setEstadoBusqueda({ estado: 'error', consulta, aviso: avisoDe(err) });
    }
  }

  async function cambiarModo(modo: 'assist' | 'autonomous'): Promise<void> {
    const conversacion = seleccion;
    if (!session || !tenant || !conversacion || solicitudesModo.current.has(conversacion)) return;
    solicitudesModo.current.add(conversacion);
    setModosPendientes([...solicitudesModo.current]);
    setAviso(null);
    try {
      await apiFetch(config, session, tenant, `/conversations/${conversacion}/agent-mode`, {
        method: 'POST',
        body: JSON.stringify({ mode: modo }),
      });
      if (seleccionRef.current === conversacion) setAnalisis((actual) => actual ? { ...actual, mode: modo } : actual);
    } catch (err) {
      if (seleccionRef.current === conversacion) setAviso(avisoDe(err));
    } finally {
      solicitudesModo.current.delete(conversacion);
      setModosPendientes([...solicitudesModo.current]);
    }
  }

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || estaEscribiendo(event.target)) return;
      if (event.target instanceof Element && event.target.closest('[role="dialog"][aria-modal="false"]')) return;
      if (document.querySelector('[role="dialog"][data-state="open"]:not([aria-modal="false"]), [role="menu"][data-state="open"]')) return;
      if (event.key === '?') { event.preventDefault(); setAyuda(true); return; }
      if ((event.key === 'j' || event.key === 'k') && itemsOrdenados?.length) {
        event.preventDefault();
        const current = itemsOrdenados.findIndex((c) => c.id === seleccion);
        const next = current < 0 ? (event.key === 'j' ? 0 : itemsOrdenados.length - 1) : Math.max(0, Math.min(itemsOrdenados.length - 1, current + (event.key === 'j' ? 1 : -1)));
        abrirConversacion(itemsOrdenados[next].id);
      } else if (event.key === 'e' && (enEscritorio || pane !== 'lista') && seleccion && detalle?.id === seleccion && detalle.state !== 'resolved' && !atajoEnCurso.current) {
        event.preventDefault(); atajoEnCurso.current = true;
        void accion('/state', { state: 'resolved' }).finally(() => { atajoEnCurso.current = false; });
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  if (!tenant) {
    return <p className="p-8 text-muted">Elige un negocio en el selector para ver su bandeja.</p>;
  }

  const miId = session?.user?.id ?? '';
  const ahora = Date.now();
  const colaActual = COLAS.find(({ id }) => id === vista)?.nombre;
  const ordenActual = ORDENES.find(({ id }) => id === orden)?.nombre;
  const cambiandoModo = seleccion !== null && modosPendientes.includes(seleccion);
  const fichaEscritorio = {
    id: 'ficha-de-bandeja',
    abierta: fichaEscritorioAbierta,
    alternar: () => {
      if (fichaEscritorioAbierta && pane === 'ficha') setPane('chat');
      setFichaEscritorioAbierta((abierta) => !abierta);
    },
  };

  return (
    <div className={cn('pulso-inbox relative flex h-full min-h-0 overflow-hidden', styles.bandeja)} data-panel={pane}>
      <Dialog open={ayuda} onOpenChange={setAyuda}><DialogContent onCloseAutoFocus={(e) => { e.preventDefault(); ayudaTrigger.current?.focus(); }}>
        <DialogTitle>Atajos de la bandeja</DialogTitle>
        <DialogDescription>Funcionan cuando no estás escribiendo en un campo.</DialogDescription>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-dato">
          <dt><kbd>j</kbd> / <kbd>k</kbd></dt><dd>Siguiente / anterior conversación</dd>
          <dt><kbd>e</kbd></dt><dd>Resolver la conversación abierta</dd>
          <dt><kbd>?</kbd></dt><dd>Mostrar esta ayuda</dd>
          <dt><kbd>Ctrl+K</kbd> / <kbd>⌘K</kbd></dt><dd>Buscar o ir a una pantalla</dd>
        </dl>
      </DialogContent></Dialog>
      {/* La lista mantiene su propio scroll para conservar la posición al cambiar de panel. */}
      <section
        ref={panelLista}
        aria-label="Conversaciones"
        data-densidad="densa"
        className={cn(styles.panel, styles.listaPanel)}
      >
        <div className={styles.cabeceraLista}>
          <div className={styles.encabezadoLista}>
            <EncabezadoDePagina titulo="Bandeja" className={styles.tituloLista} />
            <form role="search" aria-label="Mensajes y notas" className={styles.busqueda} onSubmit={(e) => {
              e.preventDefault();
              void buscar(busqueda);
            }}>
              <Input
                ref={campoBusqueda}
                type="search"
                enterKeyHint="search"
                aria-label="Buscar en mensajes y notas"
                placeholder="Buscar"
                value={busqueda}
                onChange={(e) => cambiarBusqueda(e.target.value)}
              />
              <button type="submit" className={styles.enviarBusqueda} aria-label="Buscar" title="Buscar">
                <Search size={17} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
              </button>
            </form>
          </div>
          <div className={styles.controlesLista}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="fantasma" size="chico" className={styles.controlLista} data-activo={vista !== 'todas'}>
                  <SlidersHorizontal size={17} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
                  <span className={vista === 'todas' ? undefined : 'sr-only'}>Filtros</span>
                  <span className={vista === 'todas' ? 'sr-only' : undefined}>{colaActual}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className={styles.menuLista}>
                <DropdownMenuLabel>Colas de la bandeja</DropdownMenuLabel>
                {COLAS.map(({ id, nombre, icono: Icono }) => (
                  <DropdownMenuItem key={id} role="menuitemradio" aria-checked={vista === id} onSelect={() => setVista(id)} className="flex items-center gap-2">
                    <Icono size={16} strokeWidth={1.45} absoluteStrokeWidth aria-hidden="true" />
                    <span>{nombre}</span>{vista === id && <Check size={15} strokeWidth={1.45} absoluteStrokeWidth className="ml-auto" aria-hidden="true" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="fantasma" size="chico" className={styles.controlLista} data-activo={orden !== 'original'}>
                  <ArrowDownWideNarrow size={17} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
                  <span>Ordenar</span>
                  <span className="sr-only">{ordenActual}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className={styles.menuLista}>
                <DropdownMenuLabel>Orden de hilos cargados</DropdownMenuLabel>
                {ORDENES.map(({ id, nombre, icono: Icono }) => (
                  <DropdownMenuItem key={id} role="menuitemradio" aria-checked={orden === id} onSelect={() => setOrden(id)} className="flex items-center gap-2">
                    <Icono size={16} strokeWidth={1.45} absoluteStrokeWidth aria-hidden="true" />
                    <span>{nombre}</span>{orden === id && <Check size={15} strokeWidth={1.45} absoluteStrokeWidth className="ml-auto" aria-hidden="true" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button ref={ayudaTrigger} variant="fantasma" size="icono" className={styles.ayudaLista} aria-label="Ayuda de atajos (?)" title="Atajos de la bandeja" onClick={() => setAyuda(true)}>
              <CircleHelp size={17} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
            </Button>
          </div>
        </div>
        {itemsOrdenados !== null && <span className="sr-only" role="status">
          {colaActual}. {itemsOrdenados.length} {itemsOrdenados.length === 1 ? 'conversación' : 'conversaciones'}.
        </span>}
        {estadoBusqueda && (
          <div className="border-b border-line">
            <p className="rotulo px-4 pt-3">Resultados</p>
            {estadoBusqueda.estado === 'cargando' && <p role="status" className="px-4 py-2 text-sm text-muted">Buscando…</p>}
            {estadoBusqueda.estado === 'error' && <div className="m-3">
              <AvisoResultado tono="error" persistente>
                <p>{estadoBusqueda.aviso.texto}</p>
                {estadoBusqueda.aviso.rastro && <p className="dato mt-1 text-rotulo text-muted">{estadoBusqueda.aviso.rastro}</p>}
              </AvisoResultado>
              <Button variant="fantasma" size="chico" onClick={() => {
                campoBusqueda.current?.focus({ preventScroll: true });
                void buscar(estadoBusqueda.consulta);
              }}>Reintentar búsqueda</Button>
            </div>}
            {estadoBusqueda.estado === 'lista' && (estadoBusqueda.hits.length === 0 ? (
              <EstadoVacio compacto className="m-3" titulo={`Nada con “${estadoBusqueda.consulta}”`}
                descripcion="Prueba con otras palabras del mensaje o de la nota."
                accion={{ etiqueta: 'Limpiar búsqueda', onClick: () => {
                  cambiarBusqueda('');
                  campoBusqueda.current?.focus({ preventScroll: true });
                } }} />
            ) : (
              <ul>
                {estadoBusqueda.hits.map((h, i) => (
                  <li key={`${h.kind}-${i}`}>
                    <button
                      type="button"
                      className="w-full px-4 py-2 text-left transition-colors hover:bg-rest"
                      onClick={() => {
                        abrirConversacion(h.conversationId, true);
                        cambiarBusqueda('');
                      }}
                    >
                      <span className="flex items-center gap-2 text-sm font-medium text-ink">
                        {h.contactName ?? h.contactPhone}
                        {h.kind === 'nota' && <Badge role="warn">Nota</Badge>}
                      </span>
                      <span
                        className="block truncate text-xs text-muted [&_b]:text-action-text"
                        dangerouslySetInnerHTML={{ __html: h.snippet }}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        )}
        {aviso && pane === 'lista' && (
          <AvisoResultado>
            {aviso.texto}
            {aviso.rastro && <span className="dato mt-1 block text-rotulo text-muted">{aviso.rastro}</span>}
          </AvisoResultado>
        )}
        {errorLista ? (
          <AvisoResultado>
            {errorLista.texto}
            {errorLista.rastro && <span className="dato mt-1 block text-rotulo text-muted">{errorLista.rastro}</span>}
            <Button variant="fantasma" size="chico" onClick={() => { setCargaLista(null); void cargarLista(); }}>Reintentar</Button>
          </AvisoResultado>
        ) : itemsOrdenados === null ? (
          <div role="status" className={styles.cargaLista}>
            <span className="sr-only">Cargando conversaciones</span>
            <Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" />
          </div>
        ) : itemsOrdenados.length === 0 ? (
          <EstadoVacio compacto className={cn('m-3', styles.vacio)}
            titulo={vista === 'todas' ? 'Todavía no te escribe nadie' : 'Esta cola está al día'}
            descripcion={vista === 'todas' ? 'Cuando conectes WhatsApp, los mensajes de tus clientes llegan aquí con su historia.' : 'Las conversaciones que necesiten tu atención aparecerán aquí. Puedes revisar las demás colas.'}
            accion={vista === 'todas'
              ? { etiqueta: 'Conectar WhatsApp', href: '/ajustes/canales', icono: <CanalBandeja canal="whatsapp" soloIcono /> }
              : { etiqueta: 'Ver todas las conversaciones', onClick: () => setVista('todas'), icono: <Inbox size={15} /> }} />
        ) : (
          <ul className={styles.listaHilos}>
            {itemsOrdenados.map((c) => {
              const prioridad = insigniaDePrioridad(c.priority);
              const fecha = Date.parse(c.lastMessageAt ?? '');
              const identidad = c.contactIdentity ? `…${c.contactIdentity.slice(-6)}` : null;
              const dato = c.contactName ? c.contactPhone ?? identidad : null;
              const asignacion = c.ownerId === null ? 'Sin asignar' : c.ownerId === miId ? 'Asignada a ti' : 'A cargo del equipo';
              const nombre = nombreVisible({ name: c.contactName, phone: c.contactPhone, channel: c.channel, identity: c.contactIdentity });
              const inicialesContacto = iniciales(c.contactName, c.contactPhone ?? undefined);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-current={seleccion === c.id ? 'true' : undefined}
                    onClick={() => abrirConversacion(c.id)}
                    className={styles.hilo}
                    data-estado={c.state}
                  >
                    <span className={styles.contactoHilo}>
                      <span className={styles.avatarHilo} aria-hidden="true">
                        {inicialesContacto === '?'
                          ? <UserRound size={15} strokeWidth={1.45} absoluteStrokeWidth aria-hidden="true" />
                          : inicialesContacto}
                      </span>
                      <span className={styles.nombreHilo} title={nombre}>{nombre}</span>
                      <span className={styles.actividadHilo}>
                        <CanalBandeja canal={c.channel} soloIcono />
                        {Number.isFinite(fecha) && (
                          <time dateTime={c.lastMessageAt ?? undefined} title={`Último mensaje: ${FECHA_DE_MENSAJE.format(fecha)}`}>
                            <span className="sr-only">Último mensaje: </span>
                            {fmtEspera(Math.floor((ahora - fecha) / 1000))}
                          </time>
                        )}
                      </span>
                      <span className={styles.datoHilo} title={dato ? c.contactPhone ?? c.contactIdentity ?? undefined : undefined}>{dato}</span>
                    </span>
                    <span className={styles.lineaHilo}>
                      <span className={styles.insigniasHilo}>
                        <Badge className={styles.estadoHilo} role={ESTADOS[c.state].role}>
                          {c.state === 'new' && <Bell size={13} strokeWidth={1.45} absoluteStrokeWidth aria-hidden="true" />}
                          {ESTADOS[c.state].label}
                        </Badge>
                        {prioridad && (
                          <Badge className={styles.prioridadHilo} role={prioridad.role}>
                            <Flag size={13} strokeWidth={1.35} absoluteStrokeWidth aria-hidden="true" />
                            {prioridad.label}
                          </Badge>
                        )}
                        {c.unansweredSeconds !== null && (
                          <span className={styles.esperaHilo} title={`${fmtEspera(c.unansweredSeconds)} sin respuesta`}>
                            <Clock3 size={13} strokeWidth={1.35} absoluteStrokeWidth aria-hidden="true" />
                            <span>{fmtEspera(c.unansweredSeconds)}<span className="sr-only"> sin respuesta</span></span>
                          </span>
                        )}
                      </span>
                      <span className={styles.asignacionHilo} title={asignacion}>{asignacion}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Panel central · Chat */}
      <section
        ref={panelChat}
        aria-label="Conversación"
        tabIndex={-1}
        className={cn(styles.panel, styles.chatPanel)}
      >
        <Chat
          detalle={detalleAbierto}
          cargando={Boolean(seleccion && !detalleAbierto && !errorDelHilo)}
          errorDeApertura={detalleAbierto ? null : errorDelHilo}
          onReintentarApertura={() => {
            if (!seleccion) return;
            panelChat.current?.focus({ preventScroll: true });
            setErrorDeApertura(null);
            setAviso(null);
            void cargarConversacion(seleccion);
          }}
          mensajes={mensajes}
          hayAnteriores={hayAnteriores}
          trayendoAnteriores={trayendoAnteriores}
          onVerAnteriores={traerAnteriores}
          atajos={atajos}
          plantillas={plantillas}
          onCargarPlantillas={async () => {
            if (!session || !tenant) return;
            try {
              setPlantillas(await apiFetch<PlantillaDto[]>(config, session, tenant, '/plantillas'));
            } catch (err) {
              // Sin plantillas no hay selector, pero sí hay que decir por qué:
              // el módulo whatsapp puede estar apagado en este plan.
              setPlantillas([]);
              setAviso(avisoDe(err));
            }
          }}
          onAbrirAdjunto={(key) => {
            if (!session || !tenant) return;
            // La pestaña se abre DENTRO del clic y se llena después: si se
            // abriera al volver la URL firmada, el navegador la bloquearía
            // por no venir de un gesto de la persona.
            const ventana = window.open('', '_blank', 'noopener');
            void (async () => {
              try {
                const { url } = await apiFetch<{ url: string }>(
                  config,
                  session,
                  tenant,
                  `/attachments/url?key=${encodeURIComponent(key)}`,
                );
                if (ventana) ventana.location.href = url;
                else window.location.href = url;
              } catch (err) {
                ventana?.close();
                setAviso(avisoDe(err));
              }
            })();
          }}
          onEnviarPlantilla={async (templateId, valores) => {
            if (!session || !tenant || !seleccion) return;
            setAviso(null);
            try {
              await apiFetch(config, session, tenant, `/plantillas/${templateId}/enviar`, {
                method: 'POST',
                body: JSON.stringify({ conversationId: seleccion, valores }),
              });
              await cargarConversacion(seleccion);
            } catch (err) {
              setAviso(avisoDe(err));
              throw err;
            }
          }}
          sugerencia={sugerencia}
          sinSugerencia={sinSugerencia}
          reintentando={reintentando}
          onReintentar={async (messageId) => {
            if (!session || !tenant || !seleccion) return;
            setAviso(null);
            setReintentando(messageId);
            try {
              await apiFetch(
                config,
                session,
                tenant,
                `/conversations/${seleccion}/messages/${messageId}/retry-delivery`,
                { method: 'POST' },
              );
              // El estado lo cambia el despacho, no esta respuesta: se
              // recarga para mostrar lo que de verdad quedó.
              await cargarConversacion(seleccion);
            } catch (err) {
              setAviso(avisoDe(err));
            } finally {
              setReintentando(null);
            }
          }}
          modo={analisis?.mode ?? null}
          cambiandoModo={cambiandoModo}
          miId={miId}
          aviso={aviso ?? errorDelHilo}
          onSugerencia={async (accion, extra) => {
            if (!session || !tenant || !seleccion || !sugerencia) return;
            setAviso(null);
            try {
              await apiFetch(
                config, session, tenant,
                `/conversations/${seleccion}/suggestions/${sugerencia.id}/${accion}`,
                { method: 'POST', body: JSON.stringify(extra ?? {}) },
              );
              if (accion !== 'feedback') setSugerencia(null);
              // Aplicar la acción cambia el negocio —una cita, un cobro, un
              // estado— así que se recarga igual que al enviar la sugerencia.
              if (accion === 'send' || accion === 'accion') {
                await Promise.all([cargarConversacion(seleccion), cargarLista()]);
              }
            } catch (err) {
              setAviso(avisoDe(err));
            }
          }}
          onCobrar={async (montoClp, concepto) => {
            if (!session || !tenant || !seleccion) return;
            setAviso(null);
            try {
              await apiFetch(config, session, tenant, '/payments/links', {
                method: 'POST',
                body: JSON.stringify({ conversationId: seleccion, amountClp: montoClp, concept: concepto }),
              });
              await cargarConversacion(seleccion);
            } catch (err) {
              setAviso(avisoDe(err));
            }
          }}
          onModo={cambiarModo}
          onCrearOportunidad={async (titulo) => {
            if (!session || !tenant || !detalle) return;
            setAviso(null);
            try {
              await apiFetch(config, session, tenant, '/deals', {
                method: 'POST',
                body: JSON.stringify({ contactId: detalle.contactId, title: titulo }),
              });
              setSugerencia((s) => (s ? { ...s, suggestDeal: false } : s));
            } catch (err) {
              setAviso(avisoDe(err));
            }
          }}
          limitesDeAdjunto={limites}
          onVolver={volverALista}
          onVerFicha={verFicha}
          botonFichaMovil={botonFichaMovil}
          fichaEscritorio={fichaEscritorio}
          accionesDetalle={enEscritorio && fichaEscritorioAbierta ? accionesDetalle : null}
          onResponder={async (texto, archivo) => {
            // El archivo se sube a R2 con una URL prefirmada ANTES de
            // mandar el mensaje: si la subida falla, no queda un mensaje
            // prometiendo un adjunto que no existe (#458).
            let adjuntos;
            if (archivo && session && tenant && seleccion) {
              const contentType = archivo.type || 'application/octet-stream';
              try {
                // La ruta revisa tipo y tamaño ANTES de firmar (#560): si el
                // archivo no cabe, no se sube nada y el mensaje que vuelve ya
                // dice cuál es el máximo de ESA clase.
                const permiso = await apiFetch<{ key: string; uploadUrl: string }>(
                  config,
                  session,
                  tenant,
                  `/conversations/${seleccion}/attachments`,
                  {
                    method: 'POST',
                    body: JSON.stringify({
                      filename: archivo.name,
                      contentType,
                      sizeBytes: archivo.size,
                    }),
                  },
                );
                const subida = await fetch(permiso.uploadUrl, {
                  method: 'PUT',
                  headers: { 'Content-Type': contentType },
                  body: archivo,
                });
                if (!subida.ok) throw new Error('No pudimos subir el archivo. Inténtalo de nuevo.');
                adjuntos = [{ key: permiso.key, filename: archivo.name, contentType }];
              } catch (err) {
                // Sin este catch el error se escapaba de `onResponder` y de
                // `enviar`, que tampoco lo tenía: quedaba una promesa
                // rechazada sin dueño, el clip puesto y NINGÚN aviso en
                // pantalla. Con el rechazo por tamaño de #560 eso habría hecho
                // invisible justamente lo que se agregó.
                setAviso(avisoDe(err));
                return false;
              }
            }
            return accion('/messages', { body: texto, ...(adjuntos ? { adjuntos } : {}) });
          }}
          onAsignar={(aQuien, motivo) => accion('/assign', { toOwnerId: aQuien, reason: motivo })}
          onEstado={(estado, hasta) => accion('/state', { state: estado, snoozedUntil: hasta })}
          onPrioridad={(prioridad) => accion('/prioridad', { prioridad })}
        />
      </section>

      {/* Panel derecho · Detalles */}
      <section
        ref={panelFicha}
        id={fichaEscritorio.id}
        aria-label="Ficha del contacto"
        tabIndex={-1}
        className={cn(styles.panel, styles.fichaPanel)}
        data-abierta={fichaEscritorioAbierta}
      >
        <Ficha
          detalle={detalleAbierto}
          cargando={Boolean(seleccion && !detalleAbierto && !errorDelHilo)}
          notas={notas}
          analisis={analisis}
          sinSugerencia={sinSugerencia}
          fichaEscritorio={fichaEscritorio}
          refAcciones={setAccionesDetalle}
          onModo={cambiarModo}
          cambiandoModo={cambiandoModo}
          fichaDelContacto={fichaDelContacto}
          etiquetasDelContacto={etiquetasDelContacto}
          secuencias={secuencias}
          inscripciones={inscripciones}
          onVolver={volverAlChat}
          onReintentarNotas={() => {
            if (!seleccion) return;
            setNotas(null);
            void cargarConversacion(seleccion);
          }}
          onAgregarNota={async (texto) => {
            if (!session || !tenant || !seleccion) {
              return { texto: 'Tu sesión ya no está disponible. Vuelve a ingresar para guardar la nota.', rastro: null };
            }
            try {
              await apiFetch(config, session, tenant, `/conversations/${seleccion}/notes`, {
                method: 'POST',
                body: JSON.stringify({ body: texto }),
              });
              await cargarConversacion(seleccion);
              return null;
            } catch (err) {
              return avisoDe(err);
            }
          }}
        />
      </section>
    </div>
  );
}
