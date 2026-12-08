'use client';

import { AvisoResultado, toast } from '@iaxti/ui/react';

import {
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  Clock3,
  Ellipsis,
  Info,
  Keyboard,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Send,
  ThumbsDown,
  ThumbsUp,
  TriangleAlert,
  UserRound,
} from 'lucide-react';

import { useEffect, useRef, useState, type FormEvent, type Ref } from 'react';
import { createPortal } from 'react-dom';
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Skeleton,
  Textarea,
  cn,
  nombreVisible,
  useArrastre,
} from '@iaxti/ui/react';
import {
  etiquetaDeLaVentana,
  ventanaAbierta,
  renderPlantilla,
  renderQuickReply,
  variablesDePlantilla,
  type ConversacionDetalle,
  type ConversacionItem,
  type Mensaje,
  type PlantillaDto,
  type QuickReplyDto,
  type SugerenciaDto,
  type Aviso,
} from '../../lib/api';
import { ESTADOS, PRIORIDADES, insigniaDePrioridad } from './estado';
import { CanalBandeja } from './canal-bandeja';
import styles from './chat-detalles.module.css';

/** Cuántos valores pide una plantilla: el mayor índice, como en el servidor. */
function cuantasVariables(p: PlantillaDto): number {
  const vars = variablesDePlantilla(p.body);
  return vars.length === 0 ? 0 : Math.max(...vars);
}

function HoraDato({ iso }: { iso: string }) {
  const d = new Date(iso);
  return <time dateTime={iso} title={d.toLocaleString('es-CL')}>{d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</time>;
}

function Entrega({ estado }: { estado: Mensaje['deliveryStatus'] }) {
  if (estado === 'read') return <CheckCheck className={cn(styles.iconoDato, 'text-action-text')} role="img" aria-label="Leído" />;
  if (estado === 'delivered') return <CheckCheck className={cn(styles.iconoDato, 'text-faint')} role="img" aria-label="Entregado" />;
  if (estado === 'sent') return <Check className={cn(styles.iconoDato, 'text-faint')} role="img" aria-label="Enviado" />;
  if (estado === 'failed') return <TriangleAlert className={cn(styles.iconoDato, 'text-bad-text')} role="img" aria-label="Falló" />;
  return <Clock3 className={cn(styles.iconoDato, 'text-faint')} role="img" aria-label="En cola" />;
}

function IconoConversacionesVacias() {
  return (
    <svg className={styles.iconoChatVacio} width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path className={styles.dialogoPosterior} d="M32 15.5h3a4 4 0 0 1 4 4V37l-6.5-4.5h-8a4.5 4.5 0 0 1-4.1-2.7" />
      <path d="M10 6.5h14a4.5 4.5 0 0 1 4.5 4.5v10a4.5 4.5 0 0 1-4.5 4.5H12l-6.5 5V11A4.5 4.5 0 0 1 10 6.5Z" />
      <path d="M11.5 13.5h11m-11 5.5H19" />
    </svg>
  );
}

/**
 * Lo que este canal acepta como adjunto (#560). Lo sirve la API desde la tabla
 * del módulo `channels`; acá no hay ningún número escrito a mano, a propósito.
 */
export interface LimitesDeAdjunto {
  canal: string;
  limites: Array<{
    clase: string;
    nombre: string;
    maxBytes: number;
    tipos: string[];
  }>;
}

export interface ChatProps {
  detalle: ConversacionDetalle | null;
  cargando?: boolean;
  errorDeApertura?: Aviso | null;
  onReintentarApertura?: () => void;
  mensajes: Mensaje[] | null;
  atajos: QuickReplyDto[];
  sugerencia: SugerenciaDto | null;
  /** Por qué NO hay sugerencia (#436). null = hay, o el módulo está apagado. */
  sinSugerencia: { codigo: string; texto: string; queHacer?: string; loArreglaElNegocio: boolean } | null;
  /** Modo efectivo del copiloto; null = módulo agents apagado. */
  modo: 'assist' | 'autonomous' | 'off' | null;
  cambiandoModo?: boolean;
  miId: string;
  aviso: Aviso | null;
  /** Qué acepta este canal; null mientras carga o si la ruta falló. */
  limitesDeAdjunto: LimitesDeAdjunto | null;
  /** Si puede haber mensajes anteriores a los que ya están (#581). */
  hayAnteriores?: boolean;
  trayendoAnteriores?: boolean;
  /** Trae la página anterior. Ausente = la bandeja no lo soporta todavía. */
  onVerAnteriores?: () => void | Promise<void>;
  onVolver: () => void;
  onVerFicha: () => void;
  fichaEscritorio?: { abierta: boolean; alternar: () => void; id: string };
  accionesDetalle?: HTMLDivElement | null;
  botonFichaMovil?: Ref<HTMLButtonElement>;
  /**
   * Responde. El adjunto es opcional: una foto sola ya es un mensaje (#458).
   *
   * Devuelve si SALIÓ. Antes devolvía `void`, así que un envío fallido —fuera
   * de la ventana, sin permiso, el adjunto rechazado— se veía igual que uno
   * bueno desde acá y el borrador se borraba de todas formas (#560).
   */
  onResponder: (texto: string, adjunto?: File) => Promise<boolean>;
  // Como `onResponder`, devuelven si salió: la bandeja ya sabe distinguirlo y
  // esconderlo acá era lo que hacía que un fallo se viera como un éxito (#560).
  onAsignar: (aQuien: string, motivo?: string) => Promise<boolean>;
  onEstado: (estado: string, hasta?: string) => Promise<boolean>;
  /**
   * Subir o bajar la prioridad (#550).
   *
   * Va en el menú de Acciones y no como botón suelto: no es algo que se toque
   * en cada conversación, y un control permanente para eso le quitaría espacio
   * a lo que sí.
   */
  onPrioridad: (prioridad: ConversacionItem['priority']) => Promise<boolean>;
  onSugerencia: (accion: 'send' | 'dismiss' | 'feedback' | 'accion', extra?: Record<string, unknown>) => Promise<void>;
  /** Retoma el despacho de un saliente que falló (#445). */
  onReintentar: (messageId: string) => Promise<void>;
  /** Qué mensaje se está reintentando ahora, para no ofrecerlo dos veces. */
  reintentando: string | null;
  onModo: (modo: 'assist' | 'autonomous') => Promise<void>;
  onCobrar: (montoClp: number, concepto: string) => Promise<void>;
  onCrearOportunidad: (titulo: string) => Promise<void>;
  /**
   * Las plantillas aprobadas del negocio (#460). `null` = todavía no se
   * piden: se cargan al abrir el selector, porque fuera de la ventana de
   * 24 h es cuando importan y el módulo puede estar apagado.
   */
  plantillas: PlantillaDto[] | null;
  onCargarPlantillas: () => Promise<void>;
  onEnviarPlantilla: (templateId: string, valores: string[]) => Promise<void>;
  /** Abre un adjunto recibido; la URL se firma al pedirla y dura 15 min (#460). */
  onAbrirAdjunto: (key: string) => void;
}

/**
 * En qué se apoyó la sugerencia (#717).
 *
 * Una respaldada por el conocimiento del negocio y una dicha de memoria se
 * veían idénticas, y quien aprieta «Enviar sugerencia» es quien se hace
 * responsable de lo que sale. Darle el texto sin decirle en qué se apoya es
 * pedirle que firme a ciegas.
 *
 * No es una alarma: responder de memoria a veces está bien —un saludo no
 * necesita el CRM— y pintarlo de rojo enseñaría a ignorarlo. Es un dato, en
 * rótulo, antes de apretar.
 *
 * `undefined` no se muestra: es una sugerencia anterior a #699, cuando la
 * corrida no registraba qué usaba. Decir «sin consultar» ahí sería afirmar algo
 * que no sabemos — exactamente el defecto que venimos sacando toda la semana.
 */
function EnQueSeApoyo({
  herramientas,
  fuentes,
}: {
  herramientas?: string[];
  fuentes?: Array<{ id: string; nombre: string }>;
}) {
  if (herramientas === undefined && fuentes === undefined) return null;
  return (
    <>
      {herramientas !== undefined && (
        <p className="mt-2 rotulo">
          {herramientas.length === 0
            ? 'Respondió sin consultar nada'
            : `Consultó ${herramientas.map(enCastellano).join(' y ')}`}
        </p>
      )}
      {/* De qué documento del negocio salió (#714). La otra mitad de la misma
          pregunta: #717 trajo QUÉ HERRAMIENTAS consultó, y lo que uno se
          pregunta cuando un cliente reclama un precio es de dónde salió ESE
          precio. Con enlace a la fuente, porque la respuesta útil no es el
          nombre del documento sino el documento. */}
      {fuentes !== undefined && (
        <p className="mt-1 rotulo">
          {fuentes.length === 0 ? (
            'Esto lo dijo sin consultar el conocimiento del negocio'
          ) : (
            <>
              Según{' '}
              {fuentes.map((f, i) => (
                <span key={f.id}>
                  {i > 0 && ', '}
                  <a href="/ajustes/conocimiento" className="text-action-text underline">
                    {f.nombre}
                  </a>
                </span>
              ))}
            </>
          )}
        </p>
      )}
    </>
  );
}

/** El nombre de la herramienta, como lo diría una persona. */
function enCastellano(herramienta: string): string {
  const nombres: Record<string, string> = {
    'knowledge.search': 'el conocimiento del negocio',
    'knowledge.get_product': 'el catálogo',
    'conversations.get_context': 'la conversación',
    'crm.get_contact': 'la ficha del contacto',
    'calendar.get_slots': 'la agenda',
  };
  return nombres[herramienta] ?? herramienta;
}

export function Chat({
  detalle, mensajes, atajos, sugerencia, sinSugerencia, modo, cambiandoModo, miId, aviso,
  cargando, errorDeApertura, onReintentarApertura,
  hayAnteriores, trayendoAnteriores, onVerAnteriores,
  onReintentar, reintentando,
  onVolver, onVerFicha, fichaEscritorio, accionesDetalle, botonFichaMovil, onResponder, onAsignar, onEstado, onPrioridad, onSugerencia, onModo, onCobrar, onCrearOportunidad,
  plantillas, onCargarPlantillas, onEnviarPlantilla, onAbrirAdjunto, limitesDeAdjunto,
}: ChatProps) {
  const [motivoAbajo, setMotivoAbajo] = useState(false);
  const [motivoFeedback, setMotivoFeedback] = useState('');
  const [texto, setTexto] = useState('');
  /** El archivo elegido, todavía sin subir: se sube al enviar (#458). */
  const [archivo, setArchivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [dialogoAsignar, setDialogoAsignar] = useState(false);
  const [dialogoCobrar, setDialogoCobrar] = useState(false);
  const [montoCobro, setMontoCobro] = useState('');
  const [conceptoCobro, setConceptoCobro] = useState('');
  const [aQuien, setAQuien] = useState('');
  const [dialogoPlantilla, setDialogoPlantilla] = useState(false);
  const [elegida, setElegida] = useState<PlantillaDto | null>(null);
  const [valores, setValores] = useState<string[]>([]);
  const [mandandoPlantilla, setMandandoPlantilla] = useState(false);
  const [motivo, setMotivo] = useState('');
  const botonPlantilla = useRef<HTMLButtonElement>(null);
  const historialRef = useRef<HTMLDivElement>(null);
  const estabaAbajo = useRef(true);
  /** Alto del historial antes de pegar los anteriores, para no perder el lugar. */
  const altoAntes = useRef<number | null>(null);
  /** Qué conversación está dibujada, para saber cuándo se está ABRIENDO otra. */
  const conversacionPintada = useRef<string | null>(null);

  /**
   * Bajar al último mensaje SOLO si ya estabas abajo (#581).
   *
   * Antes esto era `scrollTop = scrollHeight` en cada cambio de `mensajes`. Con
   * realtime encendido eso significa que si subís a leer algo que se le prometió
   * al cliente y entra un mensaje nuevo, te tira abajo de un tirón — justo
   * mientras estás leyendo, y justo en la conversación que más te importa.
   *
   * Y si lo que cambió son los mensajes ANTERIORES, bajar sería peor todavía:
   * pediste ver lo de antes y te manda al final. En ese caso se conserva el
   * lugar sumando lo que creció el contenido, que es lo que hace cualquier chat.
   */
  useEffect(() => {
    const historial = historialRef.current;
    if (!historial) return;
    if (altoAntes.current !== null) {
      // Llegaron los anteriores: el contenido creció hacia ARRIBA, así que se
      // empuja el scroll lo mismo que creció y la vista no se mueve un píxel.
      historial.scrollTop += historial.scrollHeight - altoAntes.current;
      altoAntes.current = null;
      return;
    }
    // Al ABRIR una conversación se baja siempre, sin preguntar. Lo primero que
    // alguien quiere ver es lo último que dijo el cliente, y el estado de «venía
    // mirando arriba» es de la conversación anterior, no de esta.
    //
    // Y no es solo lo correcto: es lo que hace falta. `estabaAbajo` se anota
    // desde el evento de scroll, que puede llegar ANTES de que corra este efecto
    // —React pinta y recién después ejecuta los efectos pasivos—, y con el
    // historial recién pintado arriba del todo esa anotación dice «no estabas
    // abajo». Sin esta rama, abrir una conversación te dejaba arriba de todo.
    const abriendo = conversacionPintada.current !== detalle?.id;
    if (abriendo || estabaAbajo.current) {
      historial.scrollTop = historial.scrollHeight;
      estabaAbajo.current = true;
    }
    // Solo se da por dibujada cuando TENÍA alto. En celular los tres paneles
    // están apilados y el del chat llega oculto: mientras lo está, su
    // `scrollHeight` es 0 y bajar no hace nada. Si se marcara igual, el efecto
    // no volvería a intentarlo y la conversación quedaría abierta arriba de
    // todo — que es lo que pasaba a 360 px.
    if (historial.scrollHeight > 0) conversacionPintada.current = detalle?.id ?? null;
  }, [mensajes, detalle?.id]);

  /**
   * Y cuando el panel PASA a ser visible, bajar (#581).
   *
   * El efecto de arriba corre cuando cambian los mensajes, no cuando el panel
   * aparece. En celular eso son dos momentos distintos: se toca la conversación,
   * el panel se muestra, y para entonces los mensajes ya estaban. Sin esto, abrir
   * una conversación desde el teléfono te deja en el primer mensaje del hilo.
   */
  useEffect(() => {
    const historial = historialRef.current;
    if (!historial || typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(() => {
      if (historial.scrollHeight === 0) return;
      if (conversacionPintada.current === (detalle?.id ?? null)) return;
      conversacionPintada.current = detalle?.id ?? null;
      historial.scrollTop = historial.scrollHeight;
      estabaAbajo.current = true;
    });
    observador.observe(historial);
    return () => observador.disconnect();
  }, [detalle?.id]);

  /**
   * La ventana de 24 h, y arrastrar y pegar (#561).
   *
   * Van ARRIBA del `return` de «elige una conversación», y esa posición es la
   * corrección: abajo, `useArrastre` quedaba después de un return condicional,
   * así que al elegir la primera conversación React pasaba de N a N+1 hooks y
   * reventaba el panel entero — en blanco, sin mensajes ni campo de texto. La
   * suite E2E lo cazó; ninguna de mis guardas de fuente puede verlo.
   *
   * Fuera de la ventana queda apagado: ahí solo salen plantillas, y aceptar que
   * sueltes una foto que no va a salir es prometer algo que el canal no permite.
   */
  const enVentana = detalle ? ventanaAbierta(detalle) : false;
  // Se recalcula en cada render y no con un temporizador: la bandeja ya se
  // repinta al llegar un mensaje y al cambiar de conversación, y un intervalo
  // para mover un número de minutos no paga su propio costo.
  const ventana = detalle ? etiquetaDeLaVentana(detalle) : null;
  const esMetaSocial = detalle?.channel === 'instagram' || detalle?.channel === 'messenger';
  const admiteAdjuntos = limitesDeAdjunto?.limites.length !== 0;
  // Las dos condiciones del arrastre, no una: la ventana de 24 h (#1086) y que
  // el canal admita adjuntos (#74). En Instagram y Messenger la segunda es la
  // que manda.
  const arrastre = useArrastre({ alRecibir: setArchivo, activo: enVentana && admiteAdjuntos });

  if (!detalle) {
    return (
      <div className={styles.chatSinHilo}>
        {cargando ? (
          <div role="status" className={styles.cargaChat}>
            <span className="sr-only">Cargando conversación</span>
            <Skeleton className="h-9 w-48 max-w-full" />
            <Skeleton className="mt-6 h-16 w-3/5" />
            <Skeleton className="ml-auto mt-4 h-14 w-2/5" />
          </div>
        ) : errorDeApertura ? (
          <div className={styles.errorChat}>
            <AvisoResultado tono="error" persistente>
              <p>{errorDeApertura.texto}</p>
              {errorDeApertura.rastro && <p className="dato mt-1 text-rotulo text-muted">{errorDeApertura.rastro}</p>}
            </AvisoResultado>
            {onReintentarApertura && <Button variant="secundario" size="chico" onClick={onReintentarApertura}>Reintentar conversación</Button>}
          </div>
        ) : (
          <div className={styles.vacioChat}>
            <IconoConversacionesVacias />
            <h2>Selecciona una conversación</h2>
            <p>Elige un chat de la lista para leer sus mensajes y responder.</p>
          </div>
        )}
        <Button variant="fantasma" size="chico" className={styles.volverLista} aria-label="Volver a la lista" onClick={onVolver}>
          <ArrowLeft className={styles.iconoAccion} aria-hidden="true" /> Ver la lista
        </Button>
      </div>
    );
  }

  // Ni un tipo MIME escrito a mano acá: si la ruta no contestó, no se pone
  // `accept` y el selector deja elegir cualquier cosa — que es como estaba
  // antes y sigue teniendo su rechazo del lado del servidor.
  const aceptados = limitesDeAdjunto?.limites.flatMap((l) => l.tipos).join(',') ?? null;
  const aprobadas = (plantillas ?? []).filter((p) => p.status === 'approved');
  const cronologicos = mensajes ? [...mensajes].reverse() : [];
  const contacto = nombreVisible({ name: detalle.contactName, phone: detalle.contactPhone, channel: detalle.channel, identity: detalle.contactIdentity });
  const credencialEnFicha = accionesDetalle && (sinSugerencia?.codigo === 'sin_llave' || sinSugerencia?.codigo === 'llave_invalida');
  const avisoDeSugerencia = modo === null || modo === 'off' || sugerencia || credencialEnFicha || sinSugerencia?.codigo === 'todavia_trabajando'
    ? null
    : sinSugerencia;
  const sinCredencial = avisoDeSugerencia?.codigo === 'sin_llave' || avisoDeSugerencia?.codigo === 'llave_invalida';
  const diagnosticoCredencial = sinCredencial
    ? [avisoDeSugerencia.texto, avisoDeSugerencia.queHacer].filter(Boolean).join(' ')
    : undefined;
  const hayAvisosAuxiliares = Boolean(aviso || avisoDeSugerencia || (enVentana && (sugerencia || !admiteAdjuntos)));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    // Con archivo, el texto es opcional: una foto sola es un mensaje
    // completo, y exigir un pie obliga a escribir "mira" para poder mandarla.
    if ((!texto.trim() && !archivo) || enviando) return;
    setEnviando(true);
    const enviado = texto.trim();
    const adjunto = archivo;
    // La caja se vacía AL INSTANTE (#671), junto con el mensaje que aparece en el
    // hilo. Antes se limpiaba recién al volver el servidor, y con el mensaje ya
    // dibujado el mismo texto quedaba en DOS lugares a la vez —en la conversación
    // y en el campo—, que se ve como si se hubiera escrito dos veces. Lo cazó una
    // prueba: `resolved to 2 elements`.
    setTexto('');
    setArchivo(null);
    try {
      // Y si NO salió, se devuelve lo escrito. Perder lo redactado porque
      // WhatsApp cerró la ventana obliga a escribirlo de nuevo, y eso pasa a
      // diario (#560). Solo se repone si el campo sigue vacío: si alcanzó a
      // escribir otra cosa mientras tanto, lo suyo manda.
      if (!(await onResponder(enviado, adjunto ?? undefined))) {
        setTexto((actual) => (actual === '' ? enviado : actual));
        setArchivo((actual) => actual ?? adjunto);
      }
    } finally {
      setEnviando(false);
    }
  }

  const pilotoActivo = modo === 'autonomous';
  const controlPiloto = (pilotoActivo || modo === 'assist') && (
    <Button
      variant="fantasma"
      size="chico"
      className={styles.modoChat}
      data-control-conversacion="modo"
      data-testid="piloto-automatico"
      aria-pressed={pilotoActivo}
      disabled={cambiandoModo}
      title={pilotoActivo ? 'Cambiar al modo asistido' : 'Configurar piloto automático para esta conversación'}
      onClick={() => onModo(pilotoActivo ? 'assist' : 'autonomous')}
    >
      {!accionesDetalle && <Bot className={styles.iconoDato} aria-hidden="true" />}
      {pilotoActivo ? 'Piloto automático' : 'Copiloto'}
      {accionesDetalle && <span className={styles.indicadorPiloto} aria-hidden="true" />}
    </Button>
  );

  const menuDeAcciones = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="fantasma" size="icono" className={styles.controlCabecera} data-control-conversacion="acciones" data-testid="acciones" aria-label="Acciones" title="Acciones de conversación">
          <Ellipsis className={styles.iconoAccion} aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Conversación</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void onAsignar(miId, 'la tomó desde la bandeja')}>
          Asignármela
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setDialogoAsignar(true)}>
          Asignar a otra persona…
        </DropdownMenuItem>
        <DropdownMenuItem data-testid="cobrar" onSelect={() => setDialogoCobrar(true)}>
          Cobrar con link de pago…
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {/* Prioridad (#550). Cada opción dice qué significa: sin eso,
            «alta» y «urgente» terminan queriendo decir lo mismo y la
            prioridad deja de ordenar nada. */}
        <DropdownMenuLabel>Prioridad</DropdownMenuLabel>
        {PRIORIDADES.map((p) => (
          <DropdownMenuItem
            key={p.valor}
            data-testid={`prioridad-${p.valor}`}
            disabled={detalle.priority === p.valor}
            onSelect={() => void onPrioridad(p.valor)}
          >
            <span className="flex min-w-0 flex-col">
              <span>
                {p.label}
                {detalle.priority === p.valor && ' · ahora'}
              </span>
              <span className="text-rotulo text-muted">{p.ayuda}</span>
            </span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {detalle.state === 'resolved' ? (
          <DropdownMenuItem onSelect={() => void onEstado('open')}>Reabrir</DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem onSelect={() => void onEstado('pending')}>
              Esperando al cliente
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="resolver" onSelect={() => void onEstado('resolved')}>
              Resolver
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <>
      {accionesDetalle && createPortal(<>{controlPiloto}{menuDeAcciones}</>, accionesDetalle)}
      {/* El panel entero recibe lo que se suelte (#561): apuntar a un recuadro
          chico obliga a mirar dónde se suelta, que es justo lo que el gesto
          viene a evitar. `relative` es para el aviso de acá abajo. */}
      <div className="relative flex min-h-0 flex-1 flex-col" {...arrastre.props}>
        {arrastre.arrastrando && (
          <div
            // `pointer-events-none` es lo que hace que esto funcione: un
            // overlay que recibe eventos se come el `drop` del contenedor y el
            // archivo nunca llega.
            //
            // El velo va con `color-mix` sobre el token y no con `bg-bg/85`:
            // los colores de Pulso no están definidos por canales, así que el
            // modificador de opacidad NO emite nada y el aviso habría quedado
            // sin fondo, con el texto encima de los mensajes. Lo cazó la guarda
            // de #548 — el mismo patrón que usa el velo del diálogo.
            className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-bloque border-2 border-dashed border-action bg-[color-mix(in_srgb,var(--bg)_88%,transparent)]"
          >
            <p className="font-display text-seccion font-bold text-action-text">
              Suéltalo acá para adjuntarlo
            </p>
          </div>
        )}
      {accionesDetalle ? <h2 className="sr-only">{contacto}</h2> : <header className={styles.cabeceraChat}>
        <Button variant="fantasma" size="icono" className={cn(styles.volverLista, styles.controlCabecera)} aria-label="Volver a la lista" onClick={onVolver}>
          <ArrowLeft className={styles.iconoAccion} aria-hidden="true" />
        </Button>
        <div className={styles.contactoChat}>
          <Avatar nombre={detalle.contactName} fallback={contacto} className={styles.avatarChat} />
          <div className="min-w-0 flex-1">
            <h2 className={styles.nombreChat} title={contacto}>{contacto}</h2>
            <div className={styles.contextoChat}>
              <p className={styles.canalCabecera}>
                <CanalBandeja canal={detalle.channel} />
                {detalle.contactPhone && detalle.contactPhone !== contacto && <span className="truncate font-mono text-rotulo">{detalle.contactPhone}</span>}
              </p>
              {controlPiloto}
            </div>
          </div>
        </div>
        <div className={styles.estadosChat}>
          <Badge className={styles.estadoChat} role={ESTADOS[detalle.state].role} data-estado={detalle.state}>
            <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
            {ESTADOS[detalle.state].label}
          </Badge>
          {/* La ventana de 24 h (#1085), como la pide `ui-pulso.md`: `warn` a
              menos de 2 h con lo que queda, `bad` cerrada. Sale de `cierraA`,
              que la API calculaba para esto y nadie leía. Mismo criterio que la
              prioridad: lejos del cierre no hay etiqueta. */}
          {ventana && (
            <Badge className={styles.estadoChat} role={ventana.rol} title={ventana.titulo}>
              <Clock3 className={styles.iconoDato} aria-hidden="true" />
              {ventana.texto}
            </Badge>
          )}
          {/* La prioridad, solo si NO es normal (#550): una lista donde todo
              tiene etiqueta es una lista sin etiquetas. Y el color no va solo —
              la insignia lleva la palabra. */}
          {insigniaDePrioridad(detalle.priority) && (
            <Badge className={styles.estadoChat} role={insigniaDePrioridad(detalle.priority)!.role}>
              {insigniaDePrioridad(detalle.priority)!.label}
            </Badge>
          )}
        </div>
        <div className={styles.accionesCabecera}>
          <Button ref={botonFichaMovil} variant="fantasma" size="chico" className={cn(styles.controlCabecera, styles.fichaMovil)} aria-label="Ficha" title="Ver ficha del contacto" aria-controls={fichaEscritorio?.id} onClick={onVerFicha}>
            <UserRound className={styles.iconoAccion} aria-hidden="true" /> <span>Ficha</span>
          </Button>
          {fichaEscritorio && (
            <Button
              variant="fantasma"
              size="icono"
              className={cn(styles.controlCabecera, styles.fichaEscritorio)}
              id={`${fichaEscritorio.id}-disparador`}
              aria-label={fichaEscritorio.abierta ? 'Ocultar ficha del contacto' : 'Mostrar ficha del contacto'}
              title={fichaEscritorio.abierta ? 'Ocultar ficha del contacto' : 'Mostrar ficha del contacto'}
              aria-expanded={fichaEscritorio.abierta}
              aria-controls={fichaEscritorio.id}
              onClick={(evento) => {
                const disparador = evento.currentTarget;
                fichaEscritorio.alternar();
                if (!fichaEscritorio.abierta) window.requestAnimationFrame(() => {
                  if (!disparador.isConnected) document.getElementById(`${fichaEscritorio.id}-cerrar`)?.focus({ preventScroll: true });
                });
              }}
            >
              {fichaEscritorio.abierta
                ? <PanelRightClose className={styles.iconoAccion} aria-hidden="true" />
                : <PanelRightOpen className={styles.iconoAccion} aria-hidden="true" />}
            </Button>
          )}
          {menuDeAcciones}
        </div>
      </header>}

      <div
        ref={historialRef}
        className={styles.historial}
        // Se anota si estás abajo en CADA scroll, no al llegar el mensaje: para
        // cuando llega ya es tarde —el contenido creció y la cuenta da que no
        // estabas—. 120 px de margen porque «abajo» no es el píxel exacto.
        onScroll={(e) => {
          const el = e.currentTarget;
          estabaAbajo.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        }}
      >
        {/* Leer hacia atrás (#581). Antes se veían los últimos 50 y ahí se
            terminaba: una conversación de tres meses mostraba su último pedazo
            y el resto no estaba al alcance de nadie —ni de quien toma una
            conversación que atendía otra persona y necesita ver qué se le
            prometió al cliente, ni del copiloto, que arma su contexto con lo
            que hay—. */}
        {hayAnteriores && (
          <div className="mb-4 flex justify-center">
            <Button
              variant="secundario"
              size="chico"
              disabled={trayendoAnteriores}
              onClick={() => {
                // Se anota el alto ANTES de pedir: cuando lleguen, el efecto
                // empuja el scroll lo mismo que creció y no se pierde el lugar.
                altoAntes.current = historialRef.current?.scrollHeight ?? null;
                void onVerAnteriores?.();
              }}
            >
              {trayendoAnteriores ? 'Trayendo…' : 'Ver mensajes anteriores'}
            </Button>
          </div>
        )}
        {mensajes === null ? (
          <div className={styles.historialVacio}>
            <p role="status">No pudimos cargar el historial.</p>
            {onReintentarApertura && <Button variant="secundario" size="chico" className="mt-2" onClick={onReintentarApertura}>Reintentar historial</Button>}
          </div>
        ) : mensajes.length === 0 && <p className={styles.historialVacio}>Todavía no hay mensajes en esta conversación.</p>}
        <ol className={styles.mensajes}>
          {cronologicos.map((m, indice) => {
            const fecha = new Date(m.createdAt);
            const anterior = cronologicos[indice - 1];
            const mostrarFecha = !anterior || fecha.toDateString() !== new Date(anterior.createdAt).toDateString();
            return (
              <li key={m.id} className={styles.entrada} data-sentido={m.direction}>
                {mostrarFecha && <div className={styles.fechaChat}>
                  <time dateTime={m.createdAt}>{fecha.toLocaleDateString('es-CL', { dateStyle: 'long' })}</time>
                </div>}
                <div className={styles.mensaje}>
                  {m.authorKind === 'agent' && (
                    <p className={styles.autorMensaje}>Respondió el asistente</p>
                  )}
                  {m.body && <p className={styles.cuerpoMensaje}>{m.body}</p>}
                  {/* Abrir lo que mandó el cliente (#460). Se guardan en R2
                      desde #42 —Meta los expira, por eso se bajan al llegar—
                      y la bandeja no los mostraba: un mensaje con foto se
                      veía vacío, y la foto era todo el mensaje. */}
                  {(m.lostAttachments ?? 0) > 0 && (
                    <p className="mt-2 text-rotulo text-muted">
                      {m.lostAttachments === 1
                        ? 'Llegó un archivo que no alcanzamos a guardar; pídeselo de nuevo.'
                        : `Llegaron ${m.lostAttachments} archivos que no alcanzamos a guardar; pídeselos de nuevo.`}
                    </p>
                  )}
                  {/* `?? []` y no `.length` a secas: la bandeja también se
                      dibuja con mensajes que no vienen de esta API —las
                      pruebas de navegador los sirven a mano—, y un campo que
                      falte no puede dejar en blanco la conversación entera. */}
                  {(m.attachments ?? []).length > 0 && (
                    <ul className={styles.adjuntosMensaje}>
                      {(m.attachments ?? []).map((a) => (
                        <li key={a.key}>
                          <button
                            type="button"
                            className={styles.adjuntoMensaje}
                            onClick={() => onAbrirAdjunto(a.key)}
                          >
                            <Paperclip className={styles.iconoAccion} aria-hidden="true" />
                            <span className="truncate">{a.name}</span>
                            <span className="ml-auto shrink-0 text-rotulo text-muted">Abrir</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <p className={styles.horaMensaje}>
                  <HoraDato iso={m.createdAt} />
                  {m.direction === 'out' && <Entrega estado={m.deliveryStatus} />}
                </p>
                {/* Un mensaje que no llegó es una conversación perdida
                    (#445). La recuperación existe desde #380 y retoma el
                    MISMO pedido —no crea otro mensaje, así que no duplica
                    si en realidad sí había salido— y no la llamaba nadie:
                    la bandeja mostraba el ícono rojo y ninguna acción. */}
                {m.direction === 'out' && m.deliveryStatus === 'failed' && (
                  <div className={styles.errorMensaje}>
                    {/* El motivo, que estaba escrito en la base desde siempre y
                        no se mostraba (#645): la bandeja decía «No llegó» y
                        ofrecía reintentar, once veces, mientras la frase que lo
                        explicaba esperaba en `meta.error`. */}
                    <span className="text-rotulo text-bad-text">
                      {m.error ? `No llegó. ${m.error}` : 'No llegó.'}
                    </span>
                    {enVentana ? (
                      <Button
                        size="chico"
                        variant="secundario"
                        disabled={reintentando === m.id}
                        onClick={() => void onReintentar(m.id)}
                      >
                        {reintentando === m.id ? 'Reintentando…' : 'Reintentar'}
                      </Button>
                    ) : (
                      /* Con la ventana cerrada, reintentar un mensaje libre
                         falla SIEMPRE, por definición. Un botón que garantiza
                         fallar es peor que no tener botón: invita a gastar el
                         intento de nuevo. Lo que sí sirve es la plantilla, y
                         el selector ya está abajo reemplazando al campo. */
                      <span className="text-rotulo text-muted">
                        {esMetaSocial ? 'Podrás responder cuando vuelva a escribirte.' : 'Reintentar no va a servir hasta que te escriba: mándale una plantilla.'}
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {hayAvisosAuxiliares && (
        <section className={styles.auxiliarChat} aria-label="Avisos y ayudas de conversación" tabIndex={0}>
          {aviso && (
            <AvisoResultado>
              {aviso.texto}
              {aviso.rastro && (
                /* El identificador, para pedir ayuda (#659). La API lo manda en
                   toda respuesta de error y se descartaba, así que la pantalla
                   decía «ya quedó registrado» sin dar con qué. Va en mono porque
                   es un identificador (ui-pulso.md), discreto porque quien atiende
                   lee la frase, y CON su botón: desde un teléfono seleccionar texto
                   chico es imposible, y la bandeja se usa desde el teléfono. */
                <span className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="dato text-rotulo text-muted">{aviso.rastro}</span>
                  <button
                    type="button"
                    className="text-rotulo text-action-text underline"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(aviso.rastro ?? '')
                        .then(() => toast.success('Copiado. Pásalo para que puedan buscarlo.'))
                        .catch(() => toast.error('Tu navegador no dejó copiar. Selecciónalo a mano.'));
                    }}
                  >
                    Copiar
                  </button>
                </span>
              )}
            </AvisoResultado>
          )}


          {/* Por qué no hay sugerencia (#436). Solo cuando el copiloto está
              encendido: con el módulo apagado no falta nada, y explicar la
              ausencia de algo que nadie contrató sería ruido.
              `todavia_trabajando` tampoco se muestra: el copiloto corre después
              del camino de entrada a propósito, y avisar de eso en cada mensaje
              convertiría lo normal en una alarma. */}
          {avisoDeSugerencia && (
            <div className={cn(styles.avisoChat, sinCredencial && styles.avisoCredencial)}>
              <Info className={cn(styles.iconoDato, 'mt-0.5 text-muted')} aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-dato leading-snug text-body">
                  {sinCredencial ? (
                    <span title={diagnosticoCredencial} aria-description={diagnosticoCredencial}>
                      {avisoDeSugerencia.codigo === 'sin_llave' ? 'IA no disponible · Falta la llave del proveedor' : 'IA no disponible · Llave del proveedor rechazada'}
                    </span>
                  ) : avisoDeSugerencia.texto}
                </p>
                {avisoDeSugerencia.queHacer && (
                  <p className="mt-0.5 text-xs leading-snug text-muted">{avisoDeSugerencia.queHacer}</p>
                )}
              </div>
            </div>
          )}

          {/* El copiloto (#48): la sugerencia queda junto al campo de respuesta. */}
          {sugerencia && enVentana && (
            <div className={styles.sugerenciaChat}>
              {/* Sin texto no hay nada que enviar (#1030): el asistente ya
                  respondió solo y lo único pendiente es la acción. Ofrecer
                  «Enviar sugerencia» acá mandaría un mensaje vacío — o peor,
                  repetiría lo que el cliente ya recibió. */}
              <p className="rotulo">
                {sugerencia.text.trim() === ''
                  ? 'El asistente respondió solo — esto quedó esperando tu visto bueno'
                  : `Sugerencia del asistente${sugerencia.confidence !== null ? ` · ${Math.round(sugerencia.confidence * 100)} %` : ''}`}
              </p>
              {sugerencia.text.trim() !== '' && (
                <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{sugerencia.text}</p>
              )}
              <EnQueSeApoyo herramientas={sugerencia.herramientas} fuentes={sugerencia.fuentes} />
              {/* La acción que el asistente dejó propuesta (#1000).
                  Va ARRIBA de «Enviar sugerencia» porque es la decisión más
                  pesada de las dos: el texto sale hacia el cliente, y esto toca
                  la agenda, el cobro o el estado. Y dice «propone», nunca «hizo»:
                  hasta que alguien aprieta, no pasó nada. */}
              {sugerencia.accionEnPalabras && (
                <div className={styles.accionSugerida}>
                  <p className="rotulo">El asistente propone</p>
                  <p className="mt-1 text-sm text-ink">{sugerencia.accionEnPalabras}</p>
                  <Button
                    className="mt-2"
                    variant="soft"
                    size="chico"
                    data-testid="confirmar-accion"
                    onClick={() => void onSugerencia('accion')}
                  >
                    Confirmar
                  </Button>
                </div>
              )}
              {sugerencia.suggestDeal && detalle && (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-action-text">
                  Parece que quiere cotizar —
                  <Button
                    variant="soft"
                    size="chico"
                    onClick={() =>
                      void onCrearOportunidad(
                        `${sugerencia.intent === 'agendar' ? 'Agendamiento' : 'Cotización'} · ${detalle.contactName ?? detalle.contactPhone}`,
                      )
                    }
                  >
                    Crear la oportunidad
                  </Button>
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {sugerencia.text.trim() !== '' && (
                  <Button size="chico" data-testid="enviar-sugerencia" onClick={() => void onSugerencia('send')}>
                    Enviar sugerencia
                  </Button>
                )}
                <Button variant="fantasma" size="chico" onClick={() => void onSugerencia('dismiss')}>
                  Descartar
                </Button>
                <span className="ml-auto flex items-center gap-1">
                  <Button
                    variant="fantasma"
                    size="icono"
                    aria-label="La sugerencia sirvió"
                    onClick={() => void onSugerencia('feedback', { feedback: 'up' })}
                  >
                    <ThumbsUp className={styles.iconoAccion} aria-hidden="true" />
                  </Button>
                  <Button
                    variant="fantasma"
                    size="icono"
                    aria-label="La sugerencia no sirvió"
                    onClick={() => setMotivoAbajo((v) => !v)}
                  >
                    <ThumbsDown className={styles.iconoAccion} aria-hidden="true" />
                  </Button>
                </span>
              </div>
              {motivoAbajo && (
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void onSugerencia('feedback', { feedback: 'down', reason: motivoFeedback.trim() || undefined }).then(() => {
                      setMotivoAbajo(false);
                      setMotivoFeedback('');
                    });
                  }}
                >
                  <Input
                    aria-label="Qué estuvo mal"
                    placeholder="¿Qué estuvo mal? (opcional)"
                    className="h-9 text-sm"
                    value={motivoFeedback}
                    onChange={(e) => setMotivoFeedback(e.target.value)}
                  />
                  <Button type="submit" variant="secundario" size="chico">Enviar</Button>
                </form>
              )}
            </div>
          )}
          {!admiteAdjuntos && enVentana && <p className="mx-4 mb-2 text-sm text-muted">Esta conexión solo permite enviar texto por este canal.</p>}
        </section>
      )}
      {/* Lo que se va a mandar, visible y quitable: un archivo elegido por
          error y no visto sale igual. */}
      {archivo && enVentana && (
        <p className="mx-4 mb-2 flex shrink-0 flex-wrap items-center gap-2 rounded-campo border border-line bg-rest px-3 py-2 text-sm text-body">
          <Paperclip className={cn(styles.iconoDato, 'text-muted')} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{archivo.name}</span>
          <span className="text-rotulo text-muted">{Math.ceil(archivo.size / 1024)} KB</span>
          {/* El tope de SU clase, no uno genérico (#560): «máx. 100 MB» junto a
              una foto de 6 MB que no va a salir es peor que no decir nada. */}
          {(() => {
            const tipo = (archivo.type || '').split(';')[0]!.toLowerCase();
            const suyo = limitesDeAdjunto?.limites.find((l) => l.tipos.includes(tipo));
            if (!suyo) return null;
            return (
              <span className="text-rotulo text-muted">
                máx. {Math.round(suyo.maxBytes / (1024 * 1024))} MB
              </span>
            );
          })()}
          <Button variant="fantasma" size="chico" onClick={() => setArchivo(null)}>
            Quitar
          </Button>
        </p>
      )}

      {/* Fuera de la ventana de 24 h el campo se reemplaza por el selector de
          plantillas (SPEC §11); llega con los canales reales en Fase 3. */}
      {enVentana ? (
        <form onSubmit={enviar} className={styles.compositor}>
          <Textarea
            aria-label="Mensaje"
            placeholder={detalle.channel === 'whatsapp' ? 'Envía un WhatsApp…' : 'Escribe tu respuesta…'}
            rows={2}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            // Pegar una captura la adjunta (#561); pegar texto sigue pegando
            // texto, que es lo que pasa el 99 % de las veces.
            onPaste={arrastre.alPegar}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void enviar(e);
              }
            }}
            className={styles.respuesta}
          />
          <div className={styles.barraCompositor}>
            <div className={styles.canalCompositor}>
              <CanalBandeja canal={detalle.channel} />
            </div>
            {atajos.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="fantasma" size="icono" aria-label="Atajos de respuesta" title="Atajos de respuesta" className={styles.herramienta}>
                    <Keyboard className={styles.iconoAccion} aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" side="top">
                  <DropdownMenuLabel>Atajos</DropdownMenuLabel>
                  {atajos.map((a) => (
                    <DropdownMenuItem
                      key={a.id}
                      onSelect={() =>
                        setTexto((previo) =>
                          (previo ? `${previo} ` : '') +
                          renderQuickReply(a.body, {
                            nombre: detalle.contactName,
                            telefono: detalle.contactPhone,
                          }),
                        )
                      }
                    >
                      <span className="dato mr-2 text-muted">/{a.shortcut}</span>
                      <span className="max-w-56 truncate">{a.body}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {/* Adjuntar (#458). Antes el camino entero existía sin puerta:
                la URL prefirmada, el campo en el mensaje y el tipo del
                adaptador. Lo que faltaba era esto y que el adaptador lo
                tradujera. */}
            {admiteAdjuntos && <label className={styles.herramienta} title="Adjuntar un archivo">
              <Paperclip className={styles.iconoAccion} aria-hidden="true" />
              <span className="sr-only">Adjuntar un archivo</span>
              <input
                type="file"
                className="sr-only"
                // Los tipos salen de la tabla del canal (#560): que el selector
                // ni ofrezca un .exe es mejor que rechazarlo después. Es una
                // pista y no la cerradura — la cerradura está en la ruta que
                // firma la subida, y es la que manda.
                {...(aceptados ? { accept: aceptados } : {})}
                onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
              />
            </label>}
            <Button type="submit" variant="fantasma" size="chico" aria-label="Enviar" disabled={(!texto.trim() && !archivo) || enviando} className={styles.enviar}>
              <Send className={styles.iconoAccion} aria-hidden="true" />
              <span aria-hidden="true">Enviar</span>
            </Button>
          </div>
        </form>
      ) : esMetaSocial ? (
        <p className="border-t border-line p-4 text-sm text-muted">
          Pasaron más de 24 horas desde su último mensaje. Podrás responder cuando vuelva a escribirte por este canal.
        </p>
      ) : (
        <div className={styles.ventanaCerrada}>
          <div className={styles.canalVentanaCerrada}>
            <CanalBandeja canal={detalle.channel} />
            <p>Pasaron más de 24 horas desde el último mensaje. Elige una plantilla aprobada por Meta para responder.</p>
          </div>
          <Button
            ref={botonPlantilla}
            variant="fantasma"
            size="chico"
            className={styles.elegirPlantilla}
            onClick={() => {
              setDialogoPlantilla(true);
              if (plantillas === null) void onCargarPlantillas();
            }}
          >
            Elegir plantilla
          </Button>
        </div>
      )}

      {/* Elegir plantilla (#460).
          La ruta existía desde #44 y el botón estaba DESHABILITADO con un
          texto que decía que las plantillas llegaban "con la conexión real".
          Ya habían llegado: lo que faltaba era esto, y sin esto, pasadas las
          24 h, quien atiende no le podía escribir a nadie. */}
      <Dialog open={dialogoPlantilla} onOpenChange={(abierto) => {
        setDialogoPlantilla(abierto);
        if (!abierto) { setElegida(null); setValores([]); }
      }}>
        <DialogContent onCloseAutoFocus={(evento) => {
          if (!botonPlantilla.current) return;
          evento.preventDefault();
          botonPlantilla.current.focus();
        }}>
          <DialogHeader>
            <DialogTitle>{elegida ? elegida.name : 'Elegir una plantilla'}</DialogTitle>
            <DialogDescription>
              {elegida
                ? 'Completa lo que cambia en cada envío. Así es como lo va a leer.'
                : 'Solo aparecen las que Meta aprobó: una en revisión falla en el proveedor y la persona nunca la recibe.'}
            </DialogDescription>
          </DialogHeader>

          {plantillas === null ? (
            <p className="py-4 text-sm text-muted">Buscando las plantillas del negocio…</p>
          ) : elegida === null ? (
            aprobadas.length === 0 ? (
              <div className="flex flex-col gap-2 py-2">
                <p className="text-sm text-body">
                  Todavía no hay ninguna plantilla aprobada. Meta se demora en revisarlas, así que
                  conviene tenerlas antes de necesitarlas.
                </p>
                <a href="/ajustes/plantillas" className="text-sm font-medium text-action-text underline">
                  Ir a Plantillas de WhatsApp
                </a>
              </div>
            ) : (
              <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto py-1">
                {aprobadas.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="w-full rounded-tarjeta border border-line bg-raised p-3 text-left hover:bg-rest"
                      onClick={() => {
                        setElegida(p);
                        setValores(Array.from({ length: cuantasVariables(p) }, () => ''));
                      }}
                    >
                      <span className="dato text-sm text-ink">{p.name}</span>
                      <span className="ml-2 text-xs text-muted">{p.language}</span>
                      <p className="mt-1 line-clamp-2 text-sm text-body">{p.body}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <div className="flex flex-col gap-3 py-1">
              {variablesDePlantilla(elegida.body).map((n, i) => (
                <label key={n} className="flex flex-col gap-1 text-sm text-body">
                  Valor de {`{{${n}}}`}
                  <Input
                    value={valores[i] ?? ''}
                    onChange={(e) => {
                      const nuevo = [...valores];
                      nuevo[i] = e.target.value;
                      setValores(nuevo);
                    }}
                  />
                  <span className="flex gap-2">
                    {[
                      { etiqueta: 'Su nombre', valor: detalle.contactName },
                      { etiqueta: 'Su teléfono', valor: detalle.contactPhone },
                    ]
                      .filter((c) => Boolean(c.valor))
                      .map((c) => (
                        <Button
                          key={c.etiqueta}
                          type="button"
                          variant="fantasma"
                          size="chico"
                          onClick={() => {
                            const nuevo = [...valores];
                            nuevo[i] = c.valor as string;
                            setValores(nuevo);
                          }}
                        >
                          {c.etiqueta}
                        </Button>
                      ))}
                  </span>
                </label>
              ))}
              <div className="rounded-tarjeta border border-line bg-rest p-3">
                <p className="rotulo mb-1">Así llega</p>
                <p className="whitespace-pre-wrap text-sm text-body">
                  {renderPlantilla(elegida.body, valores)}
                </p>
              </div>
            </div>
          )}

          <DialogFooter>
            {elegida && (
              <Button variant="fantasma" onClick={() => { setElegida(null); setValores([]); }}>
                Ver las otras
              </Button>
            )}
            <Button variant="secundario" onClick={() => setDialogoPlantilla(false)}>Cancelar</Button>
            {elegida && (
              <Button
                disabled={mandandoPlantilla || valores.some((v) => !v.trim())}
                onClick={async () => {
                  setMandandoPlantilla(true);
                  try {
                    await onEnviarPlantilla(elegida.id, valores);
                    setDialogoPlantilla(false);
                    setElegida(null);
                    setValores([]);
                  } finally {
                    setMandandoPlantilla(false);
                  }
                }}
              >
                {mandandoPlantilla ? 'Enviando…' : 'Enviar la plantilla'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogoCobrar} onOpenChange={setDialogoCobrar}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cobrar con link de pago</DialogTitle>
            <DialogDescription>
              El link llega al chat y te avisamos apenas paguen. Los montos van en pesos.
            </DialogDescription>
          </DialogHeader>
          <label className="mt-2 flex flex-col gap-1 text-sm text-body">
            Monto (CLP)
            <Input
              type="number"
              min={1}
              step={1000}
              className="dato"
              value={montoCobro}
              onChange={(e) => setMontoCobro(e.target.value)}
              placeholder="45000"
            />
          </label>
          <label className="mt-3 flex flex-col gap-1 text-sm text-body">
            Concepto
            <Input
              value={conceptoCobro}
              onChange={(e) => setConceptoCobro(e.target.value)}
              placeholder="Ej: Manicure gel + retiro"
            />
          </label>
          <DialogFooter>
            <Button variant="secundario" onClick={() => setDialogoCobrar(false)}>Cancelar</Button>
            <Button
              data-testid="enviar-cobro"
              disabled={!(Number(montoCobro) > 0) || !conceptoCobro.trim()}
              onClick={async () => {
                await onCobrar(Number(montoCobro), conceptoCobro.trim());
                setDialogoCobrar(false);
                setMontoCobro('');
                setConceptoCobro('');
              }}
            >
              Crear y enviar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogoAsignar} onOpenChange={setDialogoAsignar}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Asignar la conversación</DialogTitle>
            <DialogDescription>
              El selector de equipo llega con la asignación automática; por ahora pega el ID de la
              persona.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <Input
              aria-label="ID de la persona"
              placeholder="ID de la persona"
              value={aQuien}
              onChange={(e) => setAQuien(e.target.value)}
            />
            <Input
              aria-label="Motivo"
              placeholder="Motivo (queda en la historia)"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="secundario" onClick={() => setDialogoAsignar(false)}>Cancelar</Button>
            <Button
              disabled={!aQuien.trim()}
              onClick={() => {
                void onAsignar(aQuien.trim(), motivo.trim() || undefined).then(() => {
                  setDialogoAsignar(false);
                  setAQuien('');
                  setMotivo('');
                });
              }}
            >
              Asignar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </div>
    </>
  );
}
