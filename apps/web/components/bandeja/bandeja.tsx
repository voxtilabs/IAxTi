'use client';

import { AvisoResultado, EncabezadoDePagina } from '@iaxti/ui/react';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownNarrowWide, ArrowDownWideNarrow, Bell, Check, CircleHelp, Clock3,
  Flag, Inbox, List, Search, Send, SlidersHorizontal, UserRound,
} from 'lucide-react';
import {
  Button, Dialog, DialogContent, DialogTitle, DialogDescription, toast,
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  EstadoVacio,
  Badge,
  Input,
  Skeleton,
  cn,
  useSession,
  iniciales,
  nombreVisible,
} from '@iaxti/ui/react';
import { estaEscribiendo } from '../../lib/teclado';
import { useAhora } from '../../lib/use-ahora';
import { useArranque, usePieza, type Pieza } from '../arranque';
import type { SecuenciaDto, InscripcionDto } from './secuencias-ficha';
import { EscribirleAVarios } from './escribirle-a-varios';
import { ListaDeAtajos } from './atajos-de-la-bandeja';
import { useSelectedTenant } from '../tenant-switcher';
import {
  apiFetch,
  etiquetaDeLaVentana,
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
import { Ficha } from './ficha';
import { ESTADOS, fmtEspera, insigniaDePrioridad } from './estado';
import { useFichaVisible } from './ficha-visible';
import { CanalBandeja } from './canal-bandeja';
import styles from './bandeja.module.css';

// La bandeja de tres paneles (SPEC §11/§29, #37): lista sobre --bg-raised,
// chat sobre --bg, ficha sobre --bg-raised. En celular, tres pantallas
// apiladas navegables. Realtime por broadcast: el socket avisa (solo ids)
// y el cliente refresca por la API con sus permisos.

type Vista = 'todas' | 'mi_cola' | 'sin_responder';
type Pane = 'lista' | 'chat' | 'ficha';
type OrdenHilos = 'original' | 'recientes' | 'antiguos' | 'espera';

const ANCHO_LISTA_Y_CHAT = '(min-width: 1190px)';
const ANCHO_DETALLES_Y_CHAT = '(min-width: 1024px)';
const FECHA_DE_MENSAJE = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' });
type Busqueda =
  | { estado: 'cargando'; consulta: string }
  | { estado: 'lista'; consulta: string; hits: BusquedaHit[] }
  | { estado: 'error'; consulta: string; aviso: Aviso };
const COLAS = [
  { id: 'todas', titulo: 'Todas', icono: Inbox },
  { id: 'mi_cola', titulo: 'Mi cola', icono: UserRound },
  { id: 'sin_responder', titulo: 'Sin responder', icono: Clock3 },
] as const;

const ORDENES = [
  { id: 'original', titulo: 'Orden original', icono: List },
  { id: 'recientes', titulo: 'Más recientes', icono: ArrowDownWideNarrow },
  { id: 'antiguos', titulo: 'Más antiguos', icono: ArrowDownNarrowWide },
  { id: 'espera', titulo: 'Mayor espera', icono: Clock3 },
] as const;

function ordenarHilos(items: ConversacionItem[] | null, orden: OrdenHilos) {
  if (!items || orden === 'original') return items;
  function valor(hilo: ConversacionItem) {
    if (orden === 'espera') return hilo.unansweredSeconds;
    const fecha = Date.parse(hilo.lastMessageAt ?? '');
    return Number.isFinite(fecha) ? fecha : null;
  }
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
 * Cada cuánto se trae la lista cuando NO hay canal de tiempo real (#1116).
 *
 * 20 s y no 5: el respaldo tiene que mantener la bandeja utilizable, no imitar
 * al realtime. Cinco segundos por cada pestaña abierta de cada persona del
 * equipo es carga constante contra la API por una caída que puede durar horas,
 * y veinte segundos de atraso en el peor caso no le cuestan un cliente a nadie
 * —lo que se los cuesta es una bandeja que no se mueve NUNCA.
 */
const RESPALDO_MS = 20_000;
/**
 * Y cada cuánto cuando alguien está MIRANDO esa pestaña (#1198).
 *
 * El motivo de los 20 s de arriba es correcto por la mitad: describe pestañas
 * que nadie mira. La que alguien tiene adelante es donde el atraso se nota
 * —mandar un WhatsApp y esperar veinte segundos a verlo se siente como una
 * bandeja muerta— y donde la carga la justifica una persona esperando.
 *
 * La carga TOTAL baja igual, porque la pestaña escondida deja de pedir: hoy una
 * olvidada en otro escritorio pide tres veces por minuto para siempre.
 */
const RESPALDO_MIRANDO_MS = 4_000;

/**
 * Cada cuánto pedir, o `null` para no pedir (#1198).
 *
 * Vive aparte y exportada porque es LA decisión de este arreglo, y adentro de
 * un `useEffect` solo se puede probar montando la bandeja entera —sesión, SDK,
 * chat y ficha—. Acá se prueban los cuatro estados de una pestaña sin arnés,
 * y una guarda de fuente comprueba que el efecto la use y limpie sus escuchas.
 */
export function intervaloDelRespaldo(
  visibilidad: DocumentVisibilityState,
  conFoco: boolean,
): number | null {
  if (visibilidad === 'hidden') return null;
  return conFoco ? RESPALDO_MIRANDO_MS : RESPALDO_MS;
}
/**
 * Cuánto se espera antes de DECIR que no hay tiempo real (#1116).
 *
 * `enVivo` arranca en false porque al cargar todavía no conectó, y conectar
 * toma un instante. Sin esta gracia el aviso parpadearía en cada carga de la
 * bandeja, y un aviso que aparece y se va solo enseña a ignorarlo — que es
 * justo lo contrario de lo que este aviso tiene que conseguir.
 */
const GRACIA_MS = 6_000;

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

export function Bandeja() {
  const tenant = useSelectedTenant();
  const negocioDeEntrada = useRef<string | null>(null);
  if (tenant && !negocioDeEntrada.current) negocioDeEntrada.current = tenant;
  return tenant ? <BandejaDelNegocio key={tenant} tenant={tenant} abrirDesdeUrl={tenant === negocioDeEntrada.current} />
    : <p className="p-8 text-muted">Elige un negocio en el selector para ver su bandeja.</p>;
}

function BandejaDelNegocio({ tenant, abrirDesdeUrl }: { tenant: string; abrirDesdeUrl: boolean }) {
  const { supabase, session, config } = useSession();
  const usuario = session?.user.id;
  const { arranque } = useArranque();
  const etiquetasDelArranque = usePieza('etiquetas');
  const etiquetas = (etiquetasDelArranque.dato as Array<{ id: string; name: string }> | undefined) ?? [];
  /**
   * «Escribirle a varios» es del ADMIN (#1247): manda WhatsApp de verdad a
   * mucha gente de una vez. Sin el permiso no se ofrece la acción — llegaría
   * a un 403 después de escribir el texto.
   */
  const puedeDifundir = arranque?.permisos?.includes('conversations.broadcast') ?? false;
  const [varios, setVarios] = useState(false);
  const ayudaTrigger = useRef<HTMLButtonElement>(null);
  const difusionTrigger = useRef<HTMLButtonElement>(null);
  const [ayuda, setAyuda] = useState(false);
  const atajoEnCurso = useRef(false);
  const [vista, setVista] = useState<Vista>('todas');
  const [orden, setOrden] = useState<OrdenHilos>('original');
  const [lista, setLista] = useState<{ vista: Vista; items: ConversacionItem[] } | null>(null);
  const [errorLista, setErrorLista] = useState<{ vista: Vista; aviso: Aviso } | null>(null);
  const items = lista?.vista === vista ? lista.items : null;
  const itemsOrdenados = useMemo(() => ordenarHilos(items, orden), [items, orden]);
  const avisoLista = errorLista?.vista === vista ? errorLista.aviso : null;
  const cargaLista = useRef({ enviadas: 0, aplicada: 0 });
  const vistaActual = useRef(vista);
  vistaActual.current = vista;
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<ConversacionDetalle | null>(null);
  const [errorApertura, setErrorApertura] = useState<{ id: string; aviso: Aviso } | null>(null);
  const cargaDetalle = useRef({ enviadas: 0, urgente: 0, ficha: 0 });
  const [limites, setLimites] = useState<LimitesDeAdjunto | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[] | null>(null);
  const [estadoMensajes, setEstadoMensajes] = useState<Pieza<Mensaje[]>['estado'] | null>(null);
  // Cuántos trae cada página y si puede haber más. Si la página vino COMPLETA
  // puede haber anteriores; si vino corta, se llegó al principio del hilo. No se
  // cuenta cuántos quedan: sería una consulta sobre meses de mensajes para
  // responder algo que no se muestra en ningún lado (#581).
  const [hayAnteriores, setHayAnteriores] = useState(false);
  const [trayendoAnteriores, setTrayendoAnteriores] = useState(false);
  const [pane, setPane] = useState<Pane>('lista');
  const [accionesDetalle, setAccionesDetalle] = useState<HTMLDivElement | null>(null);
  const [cabeceraEnDetalles, setCabeceraEnDetalles] = useState(false);
  const [fichaVisible, alternarFicha] = useFichaVisible();
  const [aviso, setAviso] = useState<Aviso | null>(null);
  /** Si el canal de tiempo real está conectado. Arranca en false: todavía no (#1116). */
  const [enVivo, setEnVivo] = useState(false);
  /** Si además ya pasó la gracia, o sea: vale la pena decirlo. */
  const [decirSinVivo, setDecirSinVivo] = useState(false);
  /** El menú de click derecho sobre una conversación de la lista (#1417 pulido). */
  const [menuContextual, setMenuContextual] = useState<{ id: string; x: number; y: number; resuelta: boolean } | null>(null);
  const [archivando, setArchivando] = useState(false);
  const [atajos, setAtajos] = useState<QuickReplyDto[]>([]);
  /** Plantillas del negocio; null hasta que alguien abra el selector (#460). */
  const [plantillas, setPlantillas] = useState<PlantillaDto[] | null>(null);
  const [notas, setNotas] = useState<Pieza<NotaDto[]> | null>(null);
  const [sugerencia, setSugerencia] = useState<SugerenciaDto | null>(null);
  // Por qué NO hay sugerencia (#436). Sin esto, las cinco causas —sin
  // llave, sin asistente, apagado, sin saldo, todavía trabajando— se ven
  // igual desde acá: el panel vacío.
  const [sinSugerencia, setSinSugerencia] = useState<SinSugerenciaDto | null>(null);
  // Qué saliente se está reintentando (#445): sin esto, dos clics seguidos
  // mandan dos recuperaciones del mismo pedido.
  const [reintentando, setReintentando] = useState<string | null>(null);
  const [analisis, setAnalisis] = useState<AnalisisDto | null>(null);
  const cambiosModo = useRef(new Set<string>());
  const [modosPendientes, setModosPendientes] = useState<string[]>([]);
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
  const [resultados, setResultados] = useState<Busqueda | null>(null);
  const solicitudBusqueda = useRef(0);
  const seleccionRef = useRef<string | null>(null);
  seleccionRef.current = seleccion;
  const detalleAbierto = detalle && detalle.id === seleccion ? detalle : null;
  const avisoApertura = errorApertura?.id === seleccion ? errorApertura.aviso : null;
  const panelLista = useRef<HTMLElement>(null);
  const panelChat = useRef<HTMLElement>(null);
  const panelFicha = useRef<HTMLElement>(null);
  const cabeceraLista = useRef<HTMLDivElement>(null);
  const buscarCampo = useRef<HTMLInputElement>(null);
  const botonFichaMovil = useRef<HTMLButtonElement>(null);
  const botonFichaEscritorio = useRef<HTMLButtonElement>(null);
  const cambiarFocoFicha = useRef<'abrir' | 'cerrar' | null>(null);
  const paneAnterior = useRef(pane);
  useEffect(() => {
    const consulta = window.matchMedia(ANCHO_LISTA_Y_CHAT);
    const actualizar = () => setCabeceraEnDetalles(consulta.matches);
    actualizar();
    consulta.addEventListener?.('change', actualizar);
    return () => consulta.removeEventListener?.('change', actualizar);
  }, []);

  useEffect(() => {
    const cabecera = cabeceraLista.current;
    const lista = panelLista.current;
    if (!cabecera || !lista || typeof ResizeObserver === 'undefined') return;
    const ajustarScroll = () => {
      lista.style.setProperty('--bandeja-cabecera-alto', `${cabecera.offsetHeight + 3}px`);
    };
    const observador = new ResizeObserver(ajustarScroll);
    observador.observe(cabecera);
    return () => observador.disconnect();
  }, []);

  useLayoutEffect(() => {
    const anterior = paneAnterior.current;
    paneAnterior.current = pane;
    if (anterior === pane || window.matchMedia(ANCHO_LISTA_Y_CHAT).matches) return;
    if (pane === 'lista') {
      const fila = panelLista.current?.querySelector<HTMLButtonElement>('button[data-conversacion][aria-current="true"]');
      (fila ?? panelLista.current)?.focus({ preventScroll: true });
      fila?.scrollIntoView({ block: 'nearest' });
    } else if (anterior === 'ficha' && pane === 'chat' && botonFichaMovil.current) {
      botonFichaMovil.current.focus({ preventScroll: true });
    } else {
      (pane === 'chat' ? panelChat : panelFicha).current?.focus({ preventScroll: true });
    }
  }, [pane]);

  useLayoutEffect(() => {
    if (panelFicha.current) panelFicha.current.scrollTop = 0;
  }, [seleccion]);

  useLayoutEffect(() => {
    if (cambiarFocoFicha.current === 'abrir' && fichaVisible) {
      panelFicha.current?.focus({ preventScroll: true });
    } else if (cambiarFocoFicha.current === 'cerrar' && !fichaVisible) {
      botonFichaEscritorio.current?.focus({ preventScroll: true });
    }
    cambiarFocoFicha.current = null;
  }, [fichaVisible]);

  function alternarDetalles() {
    // En el ancho intermedio validamos mantener visible el chat al cerrar ficha.
    if (pane === 'ficha') setPane('chat');
    cambiarFocoFicha.current = fichaVisible ? 'cerrar' : 'abrir';
    alternarFicha();
  }

  useLayoutEffect(() => () => {
    cargaLista.current = { enviadas: 0, aplicada: 0 };
  }, [vista, usuario]);
  useLayoutEffect(() => () => {
    cargaDetalle.current = { enviadas: 0, urgente: 0, ficha: 0 };
  }, [seleccion, usuario]);
  useEffect(() => () => { solicitudBusqueda.current += 1; }, []);

  useEffect(() => {
    if (!abrirDesdeUrl) return;
    const id = new URLSearchParams(window.location.search).get('conversationId');
    if (id && /^[0-9a-f-]{36}$/i.test(id)) { setSeleccion(id); setPane('chat'); }
  }, [abrirDesdeUrl]);

  /**
   * En escritorio, la bandeja abre con la primera conversación puesta (#1165).
   *
   * Medido antes de esto a 1.440 px: la lista usaba 440 y los otros 1.000
   * quedaban en blanco, con la chuleta de atajos de teclado al medio. Lo
   * primero que ve alguien al abrir la pantalla donde más se trabaja no puede
   * ser `j / k`.
   *
   * Ningún buzón hace eso: Gmail, Front, Intercom y Superhuman abren la
   * primera. La pantalla de tres paneles existe para ver lista, conversación
   * y ficha a la vez; con el centro vacío son dos paneles y un hueco.
   *
   * En CELULAR no: ahí los paneles se apilan y la lista es la pantalla, así
   * que abrir sola dejaría a alguien adentro de una conversación que no pidió
   * y con el botón de volver como única salida.
   *
   * Una sola vez por montaje, y por eso el `ref` y no mirar solo `seleccion`:
   * sin él, cerrar una conversación volvería a abrir la primera y no habría
   * forma de quedarse en la lista.
   */
  const yaAbrioSola = useRef(false);
  useEffect(() => {
    if (yaAbrioSola.current) return;
    // Si la URL ya eligió una, esa manda y no se vuelve a intentar.
    if (seleccion) { yaAbrioSola.current = true; return; }
    if (!items || items.length === 0) return;
    if (!window.matchMedia(ANCHO_DETALLES_Y_CHAT).matches) return;
    yaAbrioSola.current = true;
    setSeleccion(items[0].id);
    setPane('chat');
  }, [items, seleccion]);

  const cargarLista = useCallback(async () => {
    if (!session || !tenant || vistaActual.current !== vista) return;
    const carga = cargaLista.current;
    const solicitud = ++carga.enviadas;
    // Un refresco pendiente no vuelve obsoleta la última respuesta disponible.
    const sigueVigente = () => cargaLista.current === carga
      && vistaActual.current === vista && solicitud > carga.aplicada;
    const query = vista === 'todas' ? '' : `?view=${vista}`;
    try {
      const res = await apiFetch<{ items: ConversacionItem[] }>(
        config, session, tenant, `/conversations${query}`,
      );
      if (!sigueVigente()) return;
      carga.aplicada = solicitud;
      setLista({ vista, items: res.items });
      setErrorLista(null);
    } catch (err) {
      if (!sigueVigente()) return;
      carga.aplicada = solicitud;
      setErrorLista({ vista, aviso: avisoDe(err) });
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
      if (seleccionRef.current === seleccion) {
        setMensajes((previos) => [...(previos ?? []), ...anteriores]);
        setHayAnteriores(anteriores.length >= PAGINA_MENSAJES);
      }
    } catch (err) {
      if (seleccionRef.current === seleccion) setAviso(avisoDe(err));
    } finally {
      if (seleccionRef.current === seleccion) setTrayendoAnteriores(false);
    }
  }, [config, session, tenant, seleccion, mensajes, trayendoAnteriores]);

  const cargarConversacion = useCallback(
    async (id: string) => {
      if (!session || !tenant || seleccionRef.current !== id) return;
      const carga = cargaDetalle.current;
      const solicitud = ++carga.enviadas;
      const sigueAbierta = () => seleccionRef.current === id && cargaDetalle.current === carga;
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
          if (!sigueAbierta() || solicitud <= carga.urgente) return;
          carga.urgente = solicitud;
          setErrorApertura(null);
          setDetalle(a.conversacion);
          const mensajes = a.mensajes.estado === 'ok' ? a.mensajes.dato : null;
          setEstadoMensajes(a.mensajes.estado);
          setMensajes(mensajes);
          setHayAnteriores((mensajes?.length ?? 0) >= PAGINA_MENSAJES);
          setLimites(a.limitesDeAdjunto);
        });

        // Y la ficha entra sola. Las piezas que no se pueden ver quedan en null,
        // que es lo que ya significaba «no está» para el panel.
        void pedir<ArranqueDeFicha>(`/conversations/${id}/arranque/ficha`)
          .then((f) => {
            // La ficha y el hilo avanzan por separado, incluso si hay otro refresco en curso.
            if (!sigueAbierta() || solicitud <= carga.ficha) return;
            carga.ficha = solicitud;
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
          }, () => {
            if (!sigueAbierta() || solicitud <= carga.ficha) return;
            setNotas((actual) => actual ?? { estado: 'falla' });
          })
          .catch(() => {});

        // Solo se espera lo urgente: si ESO falla, la pantalla lo dice.
        await loUrgente;
      } catch (err) {
        if (!sigueAbierta() || solicitud <= carga.urgente) return;
        carga.urgente = solicitud;
        setErrorApertura({ id, aviso: avisoDe(err) });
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
      setErrorApertura(null);
      setMensajes(null);
      setEstadoMensajes(null);
      setLimites(null);
      setHayAnteriores(false);
      setTrayendoAnteriores(false);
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
  //
  // `subscribe()` iba sin callback, así que nadie miraba nunca si el canal
  // quedó conectado (#1116). Cuando no queda —token vencido, política del
  // canal, la red del local, el wifi del celular— la lista se queda con lo que
  // había y se ve EXACTAMENTE IGUAL que una bandeja sin mensajes nuevos.
  //
  // Quien atiende no puede distinguir «no escribió nadie» de «dejamos de
  // escuchar», y va a creer lo primero, que es lo tranquilizador. Después hay
  // un cliente esperando.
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
    canal.subscribe((estado) => setEnVivo(estado === 'SUBSCRIBED'));
    return () => {
      setEnVivo(false);
      void supabase.removeChannel(canal);
    };
  }, [supabase, session, tenant, cargarLista, cargarConversacion]);

  /**
   * El respaldo mientras el canal no está (#1116).
   *
   * Un cartel que dice «no estás en vivo» y nada más deja a la persona
   * apretando F5. Lo que mantiene el trabajo andando es seguir trayendo la
   * lista, más lento, hasta que el canal vuelva.
   *
   * Solo mientras NO hay canal: en cuanto conecta, el intervalo se limpia. Un
   * respaldo que sigue corriendo con el canal sano se vuelve el camino normal
   * —y entonces nadie se entera el día que el realtime deje de andar del todo.
   */
  useEffect(() => {
    if (enVivo || !session || !tenant) return;
    let t: ReturnType<typeof setInterval> | undefined;
    const parar = () => { if (t) { clearInterval(t); t = undefined; } };
    /**
     * Escondida NO pide (#1198). `visibilityState` y no `hasFocus` para esto:
     * una pestaña visible en el segundo monitor, sin foco, sí se mira.
     */
    /**
     * La lista Y la conversación abierta (#1221).
     *
     * El respaldo traía solo la lista, y por eso había que recargar la
     * pestaña: con un chat abierto —que es justo lo que uno hace para mirar si
     * el bot contestó— los mensajes nuevos no llegaban nunca. La lista de la
     * izquierda sí se movía, así que la pantalla parecía viva y el panel del
     * medio estaba quieto.
     *
     * Es lo mismo que hace el camino de realtime unas líneas más arriba. Un
     * respaldo que refresca la mitad de lo que refresca el canal no es un
     * respaldo.
     */
    const traer = () => {
      void cargarLista();
      const abierta = seleccionRef.current;
      if (abierta) void cargarConversacion(abierta);
    };
    const acomodar = (recienVuelta: boolean) => {
      parar();
      const cada = intervaloDelRespaldo(document.visibilityState, document.hasFocus());
      if (cada === null) return;
      // Al volver, lo que pasó mientras no mirabas es lo primero que querés
      // ver: una vez al tiro y recién después el intervalo.
      if (recienVuelta) traer();
      t = setInterval(traer, cada);
    };
    acomodar(false);
    const alVolver = () => acomodar(true);
    const alCambiarFoco = () => acomodar(false);
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', alCambiarFoco);
    window.addEventListener('blur', alCambiarFoco);
    return () => {
      parar();
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('focus', alCambiarFoco);
      window.removeEventListener('blur', alCambiarFoco);
    };
  }, [enVivo, session, tenant, cargarLista, cargarConversacion]);

  // Decirlo recién pasada la gracia, y dejar de decirlo apenas vuelve.
  useEffect(() => {
    if (enVivo) {
      setDecirSinVivo(false);
      return;
    }
    const t = setTimeout(() => setDecirSinVivo(true), GRACIA_MS);
    return () => clearTimeout(t);
  }, [enVivo]);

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

  async function accion(path: string, body: unknown, id = seleccion): Promise<boolean> {
    if (!session || !tenant || !id) return false;
    setAviso(null);
    // Solo los mensajes: resolver o asignar no tiene nada que dibujar antes de
    // tiempo, y adelantarse ahí sería mentir sobre un estado que no cambió.
    const optimista = path === '/messages' ? mensajeOptimista(body, mensajes) : null;
    if (optimista) setMensajes((previos) => [optimista, ...(previos ?? [])]);
    try {
      await apiFetch(config, session, tenant, `/conversations/${id}${path}`, {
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
          apiFetch<ConversacionDetalle>(config, session, tenant, `/conversations/${id}`),
          cargarLista(),
        ]);
        if (seleccionRef.current === id) setDetalle(d);
      } else {
        await Promise.all([cargarConversacion(id), cargarLista()]);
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

  async function cambiarModo(modo: 'assist' | 'autonomous') {
    const id = seleccion;
    if (!session || !tenant || !id || cambiosModo.current.has(id)) return;
    cambiosModo.current.add(id);
    setModosPendientes((actuales) => [...actuales, id]);
    setAviso(null);
    try {
      await apiFetch(config, session, tenant, `/conversations/${id}/agent-mode`, {
        method: 'POST',
        body: JSON.stringify({ mode: modo }),
      });
      if (seleccionRef.current !== id) return;
      setAnalisis((actual) => (actual ? { ...actual, mode: modo } : actual));
      await cargarConversacion(id);
    } catch (err) {
      if (seleccionRef.current === id) {
        const aviso = avisoDe(err);
        setAviso(aviso);
        if (pane === 'ficha') toast.error(aviso.texto);
      }
    } finally {
      cambiosModo.current.delete(id);
      setModosPendientes((actuales) => actuales.filter((actual) => actual !== id));
    }
  }

  function cambiarBusqueda(valor: string) {
    solicitudBusqueda.current += 1;
    setBusqueda(valor);
    setResultados(null);
  }

  async function buscar(q: string): Promise<void> {
    const consulta = q.trim();
    if (!session || !tenant || !consulta) return;
    const solicitud = ++solicitudBusqueda.current;
    setResultados({ estado: 'cargando', consulta });
    try {
      const hits = await apiFetch<BusquedaHit[]>(config, session, tenant, `/search?q=${encodeURIComponent(consulta)}`);
      if (solicitudBusqueda.current === solicitud) setResultados({ estado: 'lista', consulta, hits });
    } catch (err) {
      if (solicitudBusqueda.current === solicitud) setResultados({ estado: 'error', consulta, aviso: avisoDe(err) });
    }
  }

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || estaEscribiendo(event.target) || document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"]')) return;
      if (event.key === '?') { event.preventDefault(); setAyuda(true); return; }
      if ((event.key === 'j' || event.key === 'k') && itemsOrdenados?.length) {
        event.preventDefault();
        const current = itemsOrdenados.findIndex((c) => c.id === seleccion);
        const last = itemsOrdenados.length - 1;
        const next = current < 0 ? (event.key === 'j' ? 0 : last) : Math.max(0, Math.min(last, current + (event.key === 'j' ? 1 : -1)));
        setSeleccion(itemsOrdenados[next].id);
        setPane('chat');
        if (window.matchMedia(ANCHO_LISTA_Y_CHAT).matches) {
          const fila = panelLista.current?.querySelector<HTMLButtonElement>(
            `[data-conversacion="${CSS.escape(itemsOrdenados[next].id)}"]`,
          );
          fila?.focus({ preventScroll: true });
          fila?.scrollIntoView({ block: 'nearest' });
        }
      } else if (event.key === 'e' && seleccion && detalle?.id === seleccion && detalle.state !== 'resolved' && !atajoEnCurso.current) {
        event.preventDefault(); atajoEnCurso.current = true;
        void accion('/state', { state: 'resolved' }).finally(() => { atajoEnCurso.current = false; });
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // Antes del `return` temprano: es un hook. Renueva «hace N min» de la lista.
  const ahora = useAhora();

  if (!tenant) {
    return <p className="p-8 text-muted">Elige un negocio en el selector para ver su bandeja.</p>;
  }

  const miId = session?.user?.id ?? '';
  const cambiandoModo = !!seleccion && modosPendientes.includes(seleccion);
  const colaActual = COLAS.find((cola) => cola.id === vista)?.titulo;
  const ordenActual = ORDENES.find((opcion) => opcion.id === orden)?.titulo;

  return (
    <div
      className={cn('relative flex h-full min-h-0 overflow-hidden', styles.bandeja)}
      data-panel={pane}
      onClick={() => setMenuContextual(null)}
    >
      {menuContextual && (
        <div
          className="fixed z-50"
          style={{ left: menuContextual.x, top: menuContextual.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <DropdownMenu open onOpenChange={(abierto) => { if (!abierto) setMenuContextual(null); }}>
            <DropdownMenuTrigger className="sr-only" aria-hidden>
              <span />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="right">
              <DropdownMenuItem
                onSelect={() => {
                  const id = menuContextual.id;
                  setMenuContextual(null);
                  setSeleccion(id);
                  setPane('chat');
                }}
              >
                Abrir
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={!menuContextual.resuelta || archivando}
                onSelect={() => {
                  const id = menuContextual.id;
                  setMenuContextual(null);
                  setArchivando(true);
                  void accion('/archivar', {}, id).finally(() => setArchivando(false));
                }}
              >
                {archivando ? 'Archivando…' : 'Archivar (queda buscable)'}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  const id = menuContextual.id;
                  setMenuContextual(null);
                  setSeleccion(id);
                  setPane('chat');
                  void accion('/state', { state: 'resolved' }, id);
                }}
              >
                Resolver
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
      <Dialog open={ayuda} onOpenChange={setAyuda}><DialogContent onCloseAutoFocus={(e) => { e.preventDefault(); ayudaTrigger.current?.focus(); }}>
        <DialogTitle>Atajos de la bandeja</DialogTitle>
        <DialogDescription>Funcionan cuando no estás escribiendo en un campo.</DialogDescription>
        <div className="mt-4"><ListaDeAtajos /></div>
      </DialogContent></Dialog>
      {puedeDifundir && (
        <EscribirleAVarios
          abierto={varios}
          onCerrar={() => setVarios(false)}
          devolverFoco={() => difusionTrigger.current?.focus()}
          etiquetas={etiquetas}
          onTermino={cargarLista}
        />
      )}
      {/* Panel 1 · Lista (--bg-raised) */}
      <section
        ref={panelLista}
        tabIndex={-1}
        aria-label="Conversaciones"
        data-densidad="densa"
        className={cn(styles.panel, styles.listaPanel)}
      >
        <div ref={cabeceraLista} className={styles.cabeceraLista}>
          <div className={styles.encabezadoLista}>
            <EncabezadoDePagina titulo="Bandeja" className={styles.tituloLista} />
            <form className={styles.busqueda} role="search" aria-label="Mensajes y notas" onSubmit={(e) => {
              e.preventDefault();
              void buscar(busqueda);
            }}>
              <Input
                ref={buscarCampo}
                type="search"
                aria-label="Buscar en mensajes y notas"
                placeholder="Buscar"
                title="Buscar en mensajes y notas"
                value={busqueda}
                onChange={(e) => cambiarBusqueda(e.target.value)}
              />
              <button type="submit" className={styles.enviarBusqueda} aria-label="Buscar">
                <Search size={16} aria-hidden="true" />
              </button>
            </form>
          </div>
          <div className={styles.controlesLista}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="fantasma" size="chico" className={styles.controlLista} data-activo={vista !== 'todas'}>
                  <SlidersHorizontal size={17} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
                  <span>Filtros</span>
                  <span className="sr-only">{colaActual}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className={styles.menuLista}>
                <DropdownMenuLabel>Colas de conversación</DropdownMenuLabel>
                {COLAS.map(({ id, titulo, icono: Icono }) => (
                  <DropdownMenuItem key={id} role="menuitemradio" aria-checked={vista === id} onSelect={() => setVista(id)}>
                    <Icono size={16} strokeWidth={1.45} absoluteStrokeWidth aria-hidden="true" />
                    <span>{titulo}</span>
                    {vista === id && <Check className="ml-auto" size={15} aria-hidden="true" />}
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
                {ORDENES.map(({ id, titulo, icono: Icono }) => (
                  <DropdownMenuItem key={id} role="menuitemradio" aria-checked={orden === id} onSelect={() => setOrden(id)}>
                    <Icono size={16} strokeWidth={1.45} absoluteStrokeWidth aria-hidden="true" />
                    <span>{titulo}</span>
                    {orden === id && <Check className="ml-auto" size={15} aria-hidden="true" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            {puedeDifundir && (
              <Button ref={difusionTrigger} variant="fantasma" size="icono" className={cn(styles.ayudaLista, styles.difundir)}
                onClick={() => setVarios(true)} aria-label="Escribirle a varios" title="Escribirle a varios">
                <Send size={17} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
              </Button>
            )}
            <Button ref={ayudaTrigger} variant="fantasma" size="icono" className={styles.ayudaLista}
              onClick={() => setAyuda(true)} aria-label="Ayuda de atajos (?)" title="Atajos de la bandeja">
              <CircleHelp size={17} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
            </Button>
          </div>
          {/* Degradado, no roto, y la diferencia es justo la que el producto
              tiene que saber decir (#1116). Nada de rojo: la bandeja SIGUE
              trayendo mensajes, solo que más lento. Lo que no puede pasar es
              que se vea igual que una bandeja sin novedades. */}
          {decirSinVivo && (
            <p role="status" className="rounded-campo bg-warn-soft px-3 py-2 text-dato text-warn-text">
              Sin conexión en vivo. Buscamos mensajes cada 4 segundos mientras miras la bandeja.
            </p>
          )}
        </div>
        {itemsOrdenados !== null && <span className="sr-only" role="status">
          {colaActual}. {itemsOrdenados.length} {itemsOrdenados.length === 1 ? 'conversación' : 'conversaciones'}.
        </span>}
        {resultados && (
          <div className="border-b border-line">
            <p className="rotulo px-4 pt-3">Resultados</p>
            {resultados.estado === 'cargando' && <p role="status" className="px-4 py-2 text-sm text-muted">Buscando…</p>}
            {resultados.estado === 'error' && (
              <AvisoResultado tono="error">
                {resultados.aviso.texto}
                {resultados.aviso.rastro && <p className="dato text-rotulo text-muted">{resultados.aviso.rastro}</p>}
                <Button variant="fantasma" size="chico" onClick={() => {
                  buscarCampo.current?.focus({ preventScroll: true });
                  void buscar(resultados.consulta);
                }}>Reintentar búsqueda</Button>
              </AvisoResultado>
            )}
            {resultados.estado === 'lista' && resultados.hits.length === 0 && (
              <EstadoVacio compacto className="m-3" titulo={`Nada con “${resultados.consulta}”`}
                descripcion="Prueba con otras palabras del mensaje o de la nota."
                accion={{ etiqueta: 'Limpiar búsqueda', onClick: () => {
                  cambiarBusqueda('');
                  buscarCampo.current?.focus({ preventScroll: true });
                } }} />
            )}
            {resultados.estado === 'lista' && resultados.hits.length > 0 && <ul>
              {resultados.hits.map((h, i) => (
                <li key={`${h.kind}-${i}`}>
                  <button
                    type="button"
                    className="w-full px-4 py-2 text-left transition-colors hover:bg-rest"
                    onClick={() => {
                      setSeleccion(h.conversationId);
                      setPane('chat');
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
            </ul>}
          </div>
        )}
        {aviso && (!detalleAbierto || pane === 'lista') && (
          <AvisoResultado>
            {aviso.texto}
            {aviso.rastro && <span className="dato mt-1 block text-rotulo text-muted">{aviso.rastro}</span>}
          </AvisoResultado>
        )}
        {avisoLista && (
          <AvisoResultado tono="error">
            {avisoLista.texto}
            {avisoLista.rastro && <p className="dato text-rotulo text-muted">{avisoLista.rastro}</p>}
            <Button variant="fantasma" size="chico" onClick={() => {
              panelLista.current?.focus({ preventScroll: true });
              setErrorLista(null);
              void cargarLista();
            }}>Reintentar lista</Button>
          </AvisoResultado>
        )}
        {itemsOrdenados === null ? (
          !avisoLista && <div className={styles.cargaLista} role="status">
            <span className="sr-only">Cargando conversaciones</span>
            <Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" />
          </div>
        ) : itemsOrdenados.length === 0 ? (
          <EstadoVacio compacto className={cn("m-3", styles.vacio)}
            titulo={vista === 'todas' ? 'Todavía no te escribe nadie' : 'Esta cola está al día'}
            descripcion={vista === 'todas' ? 'Cuando conectes WhatsApp, los mensajes de tus clientes llegan aquí con su historia.' : 'Las conversaciones que necesiten tu atención aparecerán aquí. Puedes revisar las demás colas.'}
            accion={vista === 'todas' ? { etiqueta: 'Conectar WhatsApp', href: '/ajustes/canales' } : { etiqueta: 'Ver todas las conversaciones', onClick: () => setVista('todas') }} />
        ) : (
          <ul className={styles.listaHilos}>
            {itemsOrdenados.map((c) => {
              const prioridad = insigniaDePrioridad(c.priority);
              const ventana = etiquetaDeLaVentana(c);
              const nombre = nombreVisible({ name: c.contactName, phone: c.contactPhone, channel: c.channel, identity: c.contactIdentity });
              const avatar = iniciales(c.contactName);
              const fecha = Date.parse(c.lastMessageAt ?? '');
              const identidad = c.contactIdentity ? `…${c.contactIdentity.slice(-6)}` : null;
              const dato = c.contactName ? c.contactPhone ?? identidad : null;
              const asignacion = c.ownerId === null ? 'Sin asignar' : c.ownerId === miId ? 'Asignada a ti' : 'A cargo del equipo';
              return (
              <li
                key={c.id}
                onContextMenu={(e) => {
                  // Click derecho: las acciones de la conversación donde está
                  // el cursor. El click izquierdo en cualquier lugar cierra.
                  e.preventDefault();
                  const { left, bottom } = e.currentTarget.getBoundingClientRect();
                  setMenuContextual({ id: c.id, x: e.clientX || left, y: e.clientY || bottom, resuelta: c.state === 'resolved' });
                }}
              >
                <button
                  type="button"
                  aria-current={seleccion === c.id ? 'true' : undefined}
                  onClick={() => { setMenuContextual(null); setSeleccion(c.id); setPane('chat'); }}
                  className={styles.hilo}
                  data-conversacion={c.id}
                  data-estado={c.state}
                >
                  <span className={styles.contactoHilo}>
                    <span className={styles.avatarHilo} aria-hidden="true">
                      {avatar ?? <UserRound size={15} strokeWidth={1.45} absoluteStrokeWidth />}
                    </span>
                    <span className={styles.nombreHilo} title={nombre}>{nombre}</span>
                    <span className={styles.actividadHilo}>
                      <CanalBandeja canal={c.channel} soloIcono />
                      {Number.isFinite(fecha) && (
                        <time dateTime={c.lastMessageAt ?? undefined} title={`Último mensaje: ${FECHA_DE_MENSAJE.format(fecha)}`}>
                          <span className="sr-only">Último mensaje: </span>
                          {fmtEspera(Math.max(0, Math.floor((ahora - fecha) / 1000)))}
                        </time>
                      )}
                    </span>
                    <span className={styles.datoHilo}>
                      {dato && <span title={c.contactPhone ?? c.contactIdentity ?? undefined}>{dato}</span>}
                      {c.lastMessagePreview && (
                        <span className={styles.vistaPrevia} title={c.lastMessagePreview}>{c.lastMessagePreview}</span>
                      )}
                    </span>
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
                      {ventana && (
                        <span title={ventana.titulo} className={styles.ventanaHilo} data-por-cerrar={ventana.rol === 'warn'}>
                          {ventana.rol === 'warn' && <Clock3 size={13} strokeWidth={1.35} absoluteStrokeWidth aria-hidden="true" />}
                          {ventana.rol === 'warn' ? ventana.texto : 'ventana cerrada'}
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

      {/* Panel 2 · Chat (--bg) */}
      <section
        ref={panelChat}
        tabIndex={-1}
        aria-label="Conversación"
        className={cn(styles.panel, styles.chatPanel)}
      >
        <Chat
          key={seleccion ?? 'sin-conversacion'}
          detalle={detalleAbierto}
          abriendo={!!seleccion}
          errorDeApertura={detalleAbierto ? null : avisoApertura}
          onReintentarApertura={() => {
            if (!seleccion) return;
            panelChat.current?.focus({ preventScroll: true });
            setErrorApertura(null);
            void cargarConversacion(seleccion);
          }}
          listaVacia={items !== null && items.length === 0 && !busqueda}
          mensajes={mensajes}
          estadoMensajes={estadoMensajes}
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
          onPedirUrl={async (key) => {
            if (!session || !tenant) throw new Error('sin sesión');
            const { url } = await apiFetch<{ url: string }>(
              config,
              session,
              tenant,
              `/attachments/url?key=${encodeURIComponent(key)}`,
            );
            return url;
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
          marcaManual={analisis?.marcaManual}
          miId={miId}
          aviso={aviso ?? (detalleAbierto ? avisoApertura : null)}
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
          cambiandoModo={cambiandoModo}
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
          onVolver={() => setPane('lista')}
          onVerFicha={() => setPane('ficha')}
          fichaVisible={fichaVisible}
          idFicha="detalles-conversacion"
          botonFichaMovil={botonFichaMovil}
          botonFichaEscritorio={botonFichaEscritorio}
          accionesDetalle={cabeceraEnDetalles && fichaVisible ? accionesDetalle : null}
          onAlternarFicha={alternarDetalles}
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
            return accion('/messages', {
              body: texto,
              ...(adjuntos ? { adjuntos } : {}),
              // La regla de #1416: si la conversación está en autónomo y una
              // persona escribe, la IA se apaga con la duración elegida.
              // Siempre una hora (#1452): antes se elegía, y sin elegir no pausaba nada.
              ...(analisis?.mode === 'autonomous' ? { pausa_ia: '1h' } : {}),
            });
          }}
          onAsignar={(aQuien, motivo) => accion('/assign', { toOwnerId: aQuien, reason: motivo })}
          onEstado={(estado, hasta) => accion('/state', { state: estado, snoozedUntil: hasta })}
          onPrioridad={(prioridad) => accion('/prioridad', { prioridad })}
        />
      </section>

      <section
        ref={panelFicha}
        id="detalles-conversacion"
        tabIndex={-1}
        aria-label="Ficha del contacto"
        className={cn(styles.panel, styles.fichaPanel)}
        data-abierta={fichaVisible}
      >
        <Ficha
          key={seleccion}
          detalle={detalleAbierto}
          cargando={!!seleccion && !detalleAbierto && !avisoApertura}
          errorApertura={avisoApertura}
          sinSugerencia={sinSugerencia}
          refAcciones={setAccionesDetalle}
          onCerrarDetalles={alternarDetalles}
          onReintentarNotas={() => {
            if (!seleccion) return;
            panelFicha.current?.focus({ preventScroll: true });
            setNotas(null);
            void cargarConversacion(seleccion);
          }}
          notas={notas?.estado === 'ok' ? notas.dato : []}
          estadoNotas={notas?.estado ?? null}
          analisis={analisis}
          onModo={cambiarModo}
          cambiandoModo={cambiandoModo}
          fichaDelContacto={fichaDelContacto}
          etiquetasDelContacto={etiquetasDelContacto}
          secuencias={secuencias}
          inscripciones={inscripciones}
          onVolver={() => setPane('chat')}
          onAgregarNota={async (texto) => {
            if (!session || !tenant || !seleccion) {
              return { texto: 'Vuelve a ingresar para guardar la nota.', rastro: null };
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
