'use client';

import {
  createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import {
  ArrowUp,
  ArrowUpRight,
  Maximize,
  Minimize,
  Minus,
} from 'lucide-react';
import {
  AvisoResultado,
  Badge,
  Button,
  Conversation,
  ConversationContent,
  ConversationScrollButton,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  EncabezadoDePagina,
  Loader,
  MarcaJelly,
  Message,
  MessageContent,
  Textarea,
  toast,
  useSession,
} from '@iaxti/ui/react';
import { apiFetch } from '../lib/api';
import { selectedTenant, useSelectedTenant } from './tenant-switcher';
import { pantallaDe } from '../lib/donde-estoy';
import { useContextoVisualDelAsistente } from '../lib/contexto-visual-del-asistente';
import { crearMemoriaVentanaFlotante, useVentanaFlotante } from './ventana-flotante';
import { useConfiguracion } from './configuracion-contexto';
import estilos from './puesta-en-marcha.module.css';

/**
 * El Agente General, presente en toda la app (#493, ADR-0025).
 *
 * Un popup que se abre desde cualquier pantalla con Ctrl+I: le pides lo que
 * necesitas en tus palabras y él busca entre las 195 herramientas del
 * producto, hace lo que se puede deshacer, y lo que NO se puede deshacer te
 * lo muestra con sus datos y espera tu visto bueno.
 *
 * Los componentes de la conversación no están escritos acá: son los AI
 * Elements del AI SDK de Vercel tematizados Pulso (`Conversation`,
 * `Message`, `Loader` en `packages/ui`), y el popup es el `Dialog` de
 * shadcn que ya usa la paleta de comandos. Lo propio es el hilo y la
 * propuesta, que es la parte que este producto tiene y ningún componente
 * genérico trae.
 */

interface PasoDto {
  herramienta: string;
  modulo: string | null;
  metodo: string;
  ruta: string;
  ok: boolean;
}

interface PropuestaDto {
  herramienta: string;
  descripcion: string;
  metodo: string;
  ruta: string;
  permiso: string | null;
  argumentos: Record<string, unknown>;
}

interface RespuestaDto {
  texto: string;
  pasos: PasoDto[];
  propuesta: PropuestaDto | null;
  truncada: boolean;
}

interface Turno {
  role: 'user' | 'assistant';
  content: string;
  pasos?: PasoDto[];
  propuesta?: PropuestaDto | null;
  /** La propuesta ya se aplicó o se descartó: el bloque queda como registro. */
  resuelta?: 'aplicada' | 'descartada';
}

const NOMBRE_PANTALLA: Record<string, string> = {
  inicio: 'Inicio', bandeja: 'Bandeja', oportunidades: 'Oportunidades', contactos: 'Contactos',
  agenda: 'Agenda', campanas: 'Campañas', reportes: 'Reportes', pendientes: 'Pendientes',
  conocimiento: 'Conocimiento', asistente: 'Asistente', automatizaciones: 'Automatizaciones',
  canales: 'Canales', plantillas: 'Plantillas', embudos: 'Embudos', equipo: 'Equipo',
  cobros: 'Cobros', facturacion: 'Facturación', empresas: 'Empresas', ajustes: 'Ajustes',
};

const NOMBRE_AJUSTE: Record<string, string> = {
  api: 'Claves API', auditoria: 'Auditoría', bandeja: 'Ajustes de Bandeja', campos: 'Campos',
  etiquetas: 'Etiquetas', integraciones: 'Integraciones', notificaciones: 'Avisos', roles: 'Roles',
  webhooks: 'Webhooks',
};

const AREA_DE_LA_PROPUESTA: Record<string, string> = {
  conversations: 'Conversaciones', contacts: 'Contactos', deals: 'Oportunidades', pipelines: 'Embudos',
  calendar: 'Agenda', agents: 'Asistentes', analytics: 'Reportes', automations: 'Automatizaciones',
  billing: 'Facturación', crm: 'Clientes y ventas', channels: 'Canales', whatsapp: 'WhatsApp',
  audit: 'Auditoría', identity: 'Miembros y acceso', knowledge: 'Conocimiento', notifications: 'Avisos',
  organizations: 'Organización', payments: 'Cobros', platform: 'Configuración', webchat: 'Chat web',
  integrations: 'Integraciones', campaigns: 'Campañas', apikeys: 'Claves API', roles: 'Roles del equipo',
  'webhooks-salientes': 'Webhooks salientes',
};

function nombreDelDato(clave: string) {
  const palabras = clave.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
  return palabras.charAt(0).toUpperCase() + palabras.slice(1);
}

function valorPropuesto(valor: unknown) {
  if (valor === null || valor === '') return 'Sin valor';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  return typeof valor === 'object' ? JSON.stringify(valor) : String(valor);
}

/** Lo que el dueño ve de una acción: sus datos, no la ruta. */
function Propuesta({
  propuesta,
  modulo,
  resuelta,
  onAplicar,
  aplicando,
}: {
  propuesta: PropuestaDto;
  modulo?: string | null;
  resuelta?: 'aplicada' | 'descartada';
  onAplicar: (aplicar: boolean) => void;
  aplicando: boolean;
}) {
  const filas = Object.entries(propuesta.argumentos ?? {});
  const recurso = propuesta.ruta.replace(/^\/v1\//, '/').split('/')[1];
  const area = AREA_DE_LA_PROPUESTA[recurso] ?? (modulo ? AREA_DE_LA_PROPUESTA[modulo] : undefined) ?? 'Este negocio';
  return (
    <section aria-label="Propuesta del asistente" className="mt-2 flex min-w-0 flex-col gap-3 rounded-tarjeta border border-warn-soft-br bg-warn-soft p-4">
      <p className="flex flex-wrap items-center gap-2">
        <strong className="font-display text-dato font-bold text-ink">
          Propuesta de cambio
        </strong>
        <Badge role={resuelta === 'descartada' ? 'neutral' : resuelta ? 'good' : 'warn'}>
          {resuelta === 'aplicada' ? 'Aplicada' : resuelta === 'descartada' ? 'Descartada' : 'Necesito tu visto bueno'}
        </Badge>
      </p>
      <dl className="grid gap-2 text-dato sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-rotulo text-muted">Dónde se aplica</dt>
          <dd className="font-medium text-ink">{area}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-rotulo text-muted">Qué cambia</dt>
          <dd className="text-ink [overflow-wrap:anywhere]">{propuesta.descripcion}</dd>
        </div>
      </dl>
      {filas.length > 0 && (
        <dl className="grid gap-x-4 gap-y-2 rounded-campo border border-line bg-raised p-3 text-dato sm:grid-cols-2" aria-label="Datos propuestos">
          {filas.map(([clave, valor]) => (
            <div key={clave} className="min-w-0">
              <dt className="text-rotulo text-muted [overflow-wrap:anywhere]">{nombreDelDato(clave)}</dt>
              <dd className="text-ink [overflow-wrap:anywhere]">{valorPropuesto(valor)}</dd>
            </div>
          ))}
        </dl>
      )}
      {!resuelta && (
        <div className="flex flex-wrap gap-2">
          <Button size="chico" disabled={aplicando} onClick={() => onAplicar(true)}>
            {aplicando ? 'Aplicando…' : 'Confirmar cambio'}
          </Button>
          <Button size="chico" variant="secundario" disabled={aplicando} onClick={() => onAplicar(false)}>
            Descartar propuesta
          </Button>
        </div>
      )}
    </section>
  );
}

/**
 * La espera, contada en voz alta (#688).
 *
 * Decía «Buscando entre sus herramientas…» y nada más, para siempre. El 28/09
 * NVIDIA se puso a encolar —`curl` pelado con «di hola» tardó 139 s y 178 s,
 * cuando la noche anterior tardaba 2— y eso se vio exactamente igual que el
 * producto roto: «es como que no hay IA conectada».
 *
 * Un spinner mudo no distingue «está pensando» de «esto no va a volver nunca».
 * El número sí: a los diez segundos se dice que está tardando más de lo normal,
 * y de quién es el problema —del proveedor, no de tu cuenta—.
 *
 * El segundero es del componente y no del padre: si viviera arriba, cada tic
 * volvería a dibujar la conversación entera.
 */
function Esperando() {
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    const reloj = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(reloj);
  }, []);
  // A los 10 s avisaba que iba lento. En ESTE camino diez segundos son
  // normales: son hasta seis viajes al proveedor, no uno (#712). Avisar antes
  // de tiempo enseña a ignorar el aviso, que es justo lo contrario de para qué
  // está.
  const lento = segundos >= 30;
  return (
    <span className="flex flex-col gap-1 text-dato text-muted">
      <span className="flex items-center gap-2">
        <Loader size={14} /> Buscando entre sus herramientas…
        {segundos >= 3 ? <span className="font-mono">{segundos}s</span> : null}
      </span>
      {lento ? (
        <span>
          Está tardando más de lo normal. Buscar la herramienta y preparar la acción son varios
          viajes al proveedor de IA, y hoy va lento — no es algo de tu cuenta. Si no vuelve,
          ciérralo y pídeselo de nuevo.
        </span>
      ) : null}
    </span>
  );
}

type EstadoVentanaAsistente = 'cerrada' | 'abierta' | 'minimizada';

function useAgenteGeneral() {
  const { config, session } = useSession();
  const tenantActual = useSelectedTenant();
  const [estadoVentana, setEstadoVentana] = useState<EstadoVentanaAsistente>('cerrada');
  const abierto = estadoVentana === 'abierta';
  const [visibleEnInicio, setVisibleEnInicio] = useState(false);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [texto, setTexto] = useState('');
  const [pensando, setPensando] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const memoriaVentana = useRef(crearMemoriaVentanaFlotante());
  const campoDialogo = useRef<HTMLTextAreaElement>(null);
  const campoInicio = useRef<HTMLTextAreaElement>(null);
  const idDialogo = useId();
  const disparador = useRef<HTMLButtonElement>(null);
  const registrarDisparador = useCallback((boton: HTMLButtonElement | null) => {
    if (!boton) return;
    disparador.current = boton;
    return () => {
      if (disparador.current === boton) disparador.current = null;
    };
  }, []);
  const revisionDelNegocio = useRef(0);
  const consultaEnCurso = useRef(false);
  const aplicacionEnCurso = useRef(false);

  // El listener del evento se suscribe una vez y llama SIEMPRE a la última
  // versión de `preguntar`: sin este ref, la suscripción se quedaría con el
  // hilo de conversación de cuando se montó y la pregunta entraría a una
  // conversación vieja.
  const preguntarRef = useRef<((p: string, campo?: HTMLTextAreaElement | null, ruta?: string) => Promise<void>) | null>(null);
  const configuracion = useConfiguracion();
  const configuracionRef = useRef(configuracion);
  configuracionRef.current = configuracion;

  // Al agente solo se le pasa el ID de pantalla (#509). La entidad visible
  // orienta al operador y nunca se añade automáticamente a su solicitud.
  const ruta = usePathname() ?? '/';
  const navegacion = useRef({ ruta });
  if (navegacion.current.ruta !== ruta) navegacion.current = { ruta };
  const pantalla = useMemo(() => pantallaDe(ruta), [ruta]);
  const entidadVisible = useContextoVisualDelAsistente(ruta);
  const nombrePantalla = (pantalla.id === 'ajustes' ? NOMBRE_AJUSTE[ruta.split('/')[2]] : undefined)
    ?? NOMBRE_PANTALLA[pantalla.id];
  /**
   * Las sugerencias salen del SERVIDOR, no de una lista en el navegador (#584).
   *
   * Estaban en `donde-estoy.ts`, fijas por pantalla, y el propio issue había
   * advertido que eso sería «otra cosa declarada en un lado». Medido: un
   * vendedor en la bandeja veía «Deriva a una persona cuando el cliente se
   * enoja» —que necesita `automations.manage`, y `USER_PERMS` no lo tiene— y
   * el agente le contestaba que no puede.
   *
   * El servidor las filtra con el MISMO criterio con que el agente filtra sus
   * 195 herramientas, así que no hay sugerencia que falle al tocarla.
   *
   * Arranca en `null` y no en una lista de respaldo a propósito: un respaldo
   * sería volver a la lista fija, con su mismo defecto, justo el día que la
   * red falla. Mientras no lleguen, no se ofrece ninguna — la frase de arriba
   * ya dice qué se puede pedir.
   */
  const [sugerencias, setSugerencias] = useState<{ pantalla: string; tenant: string; items: string[] } | null>(null);
  const sugerenciasVisibles = sugerencias?.pantalla === pantalla.id && sugerencias.tenant === tenantActual
    ? sugerencias.items
    : [];

  const pedirSugerencias = abierto || visibleEnInicio;
  useEffect(() => {
    if (!pedirSugerencias || !session || !tenantActual) return;
    const controller = new AbortController();
    void apiFetch<{ sugerencias: string[] }>(
      config,
      session,
      tenantActual,
      `/agente-general/sugerencias?pantalla=${encodeURIComponent(pantalla.id)}`,
      { signal: controller.signal },
    )
      .then((r) => {
        if (!controller.signal.aborted) {
          setSugerencias({ pantalla: pantalla.id, tenant: tenantActual, items: r.sugerencias });
        }
      })
      // Un fallo acá no se le muestra: es una ayuda, no el producto. Lo que NO
      // se hace es caer a una lista fija, que es el defecto que esto saca.
      .catch(() => { if (!controller.signal.aborted) setSugerencias(null); });
    return () => controller.abort();
  }, [pedirSugerencias, session, config, pantalla.id, tenantActual]);

  // Ctrl+I / ⌘I lo abre desde cualquier pantalla: es la misma tecla en toda
  // la app y por eso está acá y no en cada página.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'i' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.isComposing) {
        if (document.querySelector('[role="dialog"][data-state="open"]:not([aria-modal="false"]):not([data-superficie-asistente])')) return;
        e.preventDefault();
        setEstadoVentana((estado) => estado === 'abierta' ? 'cerrada' : 'abierta');
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  // Las pantallas vacías abren el popup con la pregunta ya escrita (#509):
  // `EstadoVacio` vive en packages/ui y no puede saber de este componente, así
  // que el puente es un evento. La pregunta se manda sola: si solo abriéramos
  // el popup con el texto puesto, la persona tendría que apretar enviar sin
  // saber por qué, y el botón ya dijo lo que iba a pasar.
  useEffect(() => {
    const pedido = (e: Event) => {
      const pregunta = (e as CustomEvent<{ pregunta?: string }>).detail?.pregunta;
      if (!pregunta) return;
      const origen = configuracionRef.current?.destino;
      if (origen) configuracionRef.current?.cederAlAsistente();
      setEstadoVentana('abierta');
      void preguntarRef.current?.(pregunta, null, origen?.startsWith('/ajustes/') ? origen : undefined);
    };
    window.addEventListener('iaxti-preguntale', pedido);
    return () => window.removeEventListener('iaxti-preguntale', pedido);
  }, []);

  // Cambiar de negocio corta la conversación: lo que se habló era de ESE
  // negocio, y seguirla con otro sería configurarlo con el contexto ajeno.
  useEffect(() => {
    let anterior = selectedTenant();
    const cambio = () => {
      const actual = selectedTenant();
      if (actual === anterior) return;
      anterior = actual;
      revisionDelNegocio.current++;
      consultaEnCurso.current = false;
      aplicacionEnCurso.current = false;
      setTurnos([]);
      setTexto('');
      setPensando(false);
      setAplicando(false);
      setSugerencias(null);
      setAviso(null);
      setEstadoVentana('cerrada');
    };
    window.addEventListener('iaxti-tenant-changed', cambio);
    window.addEventListener('storage', cambio);
    return () => {
      window.removeEventListener('iaxti-tenant-changed', cambio);
      window.removeEventListener('storage', cambio);
    };
  }, []);

  const preguntar = useCallback(
    async (pregunta: string, campoOrigen?: HTMLTextAreaElement | null, rutaDeOrigen?: string) => {
      const tenant = selectedTenant();
      if (!session || !tenant || !pregunta.trim() || consultaEnCurso.current) return;
      const revision = revisionDelNegocio.current;
      const desde = navegacion.current;
      const superficie = campoOrigen?.closest('[data-superficie-asistente]');
      const sigueEnElNegocio = () => revisionDelNegocio.current === revision && selectedTenant() === tenant;
      const mios: Turno[] = [...turnos, { role: 'user', content: pregunta.trim() }];
      consultaEnCurso.current = true;
      setTurnos(mios);
      setTexto('');
      setPensando(true);
      setAviso(null);
      try {
        const r = await apiFetch<RespuestaDto>(config, session, tenant, '/agente-general', {
          method: 'POST',
          // Solo el hilo, sin los pasos ni las propuestas: eso es para la
          // pantalla, y mandárselo de vuelta al modelo sería pagar tokens
          // por algo que él mismo generó.
          body: JSON.stringify({
            turnos: mios.map(({ role, content }) => ({ role, content })),
            // El ID, no la frase: el servidor tiene la lista y la traduce.
            // Este valor termina en el system prompt, así que dejarlo libre
            // sería una puerta para escribirle instrucciones al agente. Y no
            // lo limita: tiene las mismas herramientas desde cualquier lado.
            pantalla: rutaDeOrigen ? pantallaDe(rutaDeOrigen).id : pantalla.id,
          }),
        });
        if (!sigueEnElNegocio()) return;
        setTurnos((antes) => [
          ...antes,
          { role: 'assistant', content: r.texto, pasos: r.pasos, propuesta: r.propuesta },
        ]);
        if (r.truncada) {
          setAviso('La respuesta quedó cortada. Pídele lo mismo en partes más chicas.');
        }
      } catch (err) {
        if (sigueEnElNegocio()) setAviso((err as Error).message);
      } finally {
        if (sigueEnElNegocio()) {
          consultaEnCurso.current = false;
          setPensando(false);
          if (
            campoOrigen && campoOrigen === (campoDialogo.current ?? campoInicio.current) &&
            navegacion.current === desde && superficie?.getAttribute('data-state') !== 'closed' &&
            superficie?.contains(document.activeElement)
          ) {
            campoOrigen.focus({ preventScroll: true });
          }
        }
      }
    },
    [config, session, turnos, pantalla],
  );
  preguntarRef.current = preguntar;

  /** Aplica —o descarta— la acción que quedó esperando. */
  const resolver = useCallback(
    async (indice: number, aplicar: boolean) => {
      const turno = turnos[indice];
      const propuesta = turno?.propuesta;
      const tenant = selectedTenant();
      if (!propuesta || turno?.resuelta || !session || !tenant || aplicacionEnCurso.current) return;
      if (!aplicar) {
        setTurnos((antes) => antes.map((t, i) => (i === indice ? { ...t, resuelta: 'descartada' } : t)));
        return;
      }
      const revision = revisionDelNegocio.current;
      const sigueEnElNegocio = () => revisionDelNegocio.current === revision && selectedTenant() === tenant;
      aplicacionEnCurso.current = true;
      setAplicando(true);
      setAviso(null);
      try {
        await apiFetch(config, session, tenant, '/agente-general/aplicar', {
          method: 'POST',
          body: JSON.stringify({
            herramienta: propuesta.herramienta,
            argumentos: propuesta.argumentos,
          }),
        });
        if (sigueEnElNegocio()) setTurnos((antes) => antes.map((t, i) => (i === indice ? { ...t, resuelta: 'aplicada' } : t)));
      } catch (err) {
        // El motivo viene del servidor con el formato único: se muestra tal
        // cual, porque explica qué pasó y qué hacer.
        if (sigueEnElNegocio()) setAviso((err as Error).message);
      } finally {
        if (sigueEnElNegocio()) {
          aplicacionEnCurso.current = false;
          setAplicando(false);
        }
      }
    },
    [config, session, turnos],
  );

  return {
    abierto, estadoVentana, setEstadoVentana, setVisibleEnInicio, turnos, texto, setTexto, pensando,
    aplicando, aviso, memoriaVentana, campoDialogo, campoInicio, nombrePantalla, entidadVisible,
    sugerenciasVisibles, preguntar, resolver, idDialogo, disparador, registrarDisparador,
  };
}

type ControlAgenteGeneral = ReturnType<typeof useAgenteGeneral>;
const ContextoAgenteGeneral = createContext<ControlAgenteGeneral | null>(null);

export function ProveedorAgenteGeneral({ children }: { children: ReactNode }) {
  const control = useAgenteGeneral();
  return (
    <ContextoAgenteGeneral.Provider value={control}>
      {children}
      <DialogoAgenteGeneral control={control} />
    </ContextoAgenteGeneral.Provider>
  );
}

export function AgenteGeneral() {
  const control = useContext(ContextoAgenteGeneral);
  return control ? <DisparadorAgenteGeneral control={control} /> : <AgenteGeneralIndependiente />;
}

function AgenteGeneralIndependiente() {
  const control = useAgenteGeneral();
  return <>
    <DisparadorAgenteGeneral control={control} />
    <DialogoAgenteGeneral control={control} />
  </>;
}

function DisparadorAgenteGeneral({ control }: { control: ControlAgenteGeneral }) {
  const { abierto, idDialogo, registrarDisparador, setEstadoVentana } = control;
  return (
    <button
      type="button"
      ref={registrarDisparador}
      aria-keyshortcuts="Control+i Meta+i"
      aria-label="Pedirle algo a IAxTi"
      aria-haspopup="dialog"
      aria-expanded={abierto}
      aria-controls={abierto ? idDialogo : undefined}
      data-state={abierto ? 'open' : 'closed'}
      className="pulso-topbar-pill iaxti-asistente-superior flex items-center gap-2 rounded-full border border-line bg-raised px-4 py-2 text-sm text-ink transition-colors hover:bg-rest"
      onClick={() => setEstadoVentana((estado) => estado === 'abierta' ? 'cerrada' : 'abierta')}
    >
      <DestelloDelAsistente />
      <MarcaJelly className="iaxti-asistente-isotipo" />
      <span className="hidden sm:inline">Pídeselo a IAxTi</span>
    </button>
  );
}

function DestelloDelAsistente() {
  const gradienteDestello = `destello-${useId().replace(/:/g, '')}`;
  return (
    <svg aria-hidden="true" focusable="false" className="iaxti-asistente-destello" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke={`url(#${gradienteDestello}) currentColor`} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <linearGradient id={gradienteDestello} x1="2" y1="3" x2="22" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--cian-destello-asistente)" />
          <stop offset="1" stopColor="var(--azul-destello-asistente)" />
        </linearGradient>
      </defs>
      <path d="m9 2.8 1.35 4.05a3.42 3.42 0 0 0 2.16 2.16l4.05 1.35-4.05 1.35a3.42 3.42 0 0 0-2.16 2.16L9 17.92l-1.35-4.05a3.42 3.42 0 0 0-2.16-2.16l-4.05-1.35 4.05-1.35a3.42 3.42 0 0 0 2.16-2.16L9 2.8Z" />
      <path d="m18.7 13.2.76 2.28a1.88 1.88 0 0 0 1.19 1.19l2.28.76-2.28.76a1.88 1.88 0 0 0-1.19 1.19l-.76 2.28-.76-2.28a1.88 1.88 0 0 0-1.19-1.19l-2.28-.76 2.28-.76a1.88 1.88 0 0 0 1.19-1.19l.76-2.28Z" />
    </svg>
  );
}

function DialogoAgenteGeneral({ control }: { control: ControlAgenteGeneral }) {
  const { abierto, estadoVentana, setEstadoVentana, nombrePantalla, entidadVisible } = control;
  const { escritorio, prepararFoco, propsVentana, propsCabecera, propsRedimension, ampliada, alternarTamano } = useVentanaFlotante('asistente', control.memoriaVentana, control.disparador);
  const enfocarDestello = useRef(false);
  const enfocarMinimizado = useCallback((boton: HTMLButtonElement | null) => {
    if (!boton || !enfocarDestello.current) return;
    enfocarDestello.current = false;
    boton.focus({ preventScroll: true });
  }, []);
  const accionDeTamano = ampliada ? 'Restaurar tamaño del asistente' : 'Ampliar asistente';

  return (
    <Dialog open={abierto} onOpenChange={(visible) => setEstadoVentana(visible ? 'abierta' : 'cerrada')} modal={!escritorio}>
      {escritorio && estadoVentana === 'minimizada' && createPortal(
        <button
          ref={enfocarMinimizado}
          type="button"
          className="iaxti-asistente-minimizado"
          aria-label="Restaurar asistente"
          aria-haspopup="dialog"
          title="Restaurar asistente"
          onClick={() => setEstadoVentana('abierta')}
        >
          <DestelloDelAsistente />
        </button>,
        document.body,
      )}
      <DialogContent
        {...propsVentana}
        id={control.idDialogo}
        className={`pulso-entrada iaxti-asistente flex max-h-[min(78vh,640px)] w-[calc(100vw-24px)] max-w-2xl flex-col gap-0 overflow-hidden p-0${escritorio ? ' iaxti-ventana-flotante iaxti-asistente-flotante' : ''}`}
        data-superficie-asistente
        onOpenAutoFocus={(evento) => prepararFoco(evento, control.campoDialogo.current)}
      >
        <div className="iaxti-asistente-cabecera flex min-w-0 shrink-0 flex-col gap-3 border-b border-line px-4 py-4 sm:px-6">
          <div className={escritorio ? 'iaxti-ventana-asa' : undefined} {...propsCabecera}>
            <div className="iaxti-asistente-identidad">
              <DestelloDelAsistente />
              <DialogTitle>Pídeselo a IAxTi</DialogTitle>
            </div>
            <div className="iaxti-asistente-introduccion">
              <DialogDescription className="leading-relaxed">
                Consulta tu negocio y revisa las propuestas antes de aplicarlas.
              </DialogDescription>
            </div>
          </div>
          {escritorio && (
            <div className="iaxti-asistente-controles">
              <button type="button" aria-label="Minimizar asistente" title="Minimizar asistente" onClick={() => {
                enfocarDestello.current = true;
                setEstadoVentana('minimizada');
              }}>
                <Minus aria-hidden="true" />
              </button>
              <button type="button" aria-label={accionDeTamano} title={accionDeTamano} onClick={alternarTamano}>
                {ampliada ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
              </button>
            </div>
          )}
          <dl className="iaxti-asistente-contexto flex min-w-0 flex-wrap gap-x-5 gap-y-1 text-dato" aria-label="Contexto de pantalla">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <dt className="text-rotulo text-muted">Pantalla abierta</dt>
              <dd className="font-medium text-ink">{nombrePantalla}</dd>
            </div>
            {entidadVisible && (
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <dt className="text-rotulo text-muted">{entidadVisible.tipo} en pantalla</dt>
                <dd className="font-medium text-ink [overflow-wrap:anywhere]">{entidadVisible.nombre}</dd>
              </div>
            )}
          </dl>
        </div>

        <HiloAgenteGeneral control={control} className="iaxti-asistente-hilo min-h-0" vacio={(
          <div className="flex flex-col gap-3">
            <p className="font-display text-lg font-semibold text-ink">¿En qué te ayudo?</p>
            <SugerenciasDelAgente control={control} />
          </div>
        )} />

        <div className="iaxti-asistente-pie flex shrink-0 flex-col gap-2 border-t border-line px-4 py-3 sm:px-6 sm:py-4">
          <CompositorDelAgente control={control} />
        </div>
        {escritorio && (
          <div
            {...propsRedimension}
            className="iaxti-asistente-redimension"
            role="group"
            tabIndex={0}
            aria-label="Cambiar tamaño del asistente"
            aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
            title="Arrastra esta esquina o usa las flechas para ajustar el tamaño"
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

// El texto que se envía sigue siendo la consulta exacta recibida del servidor.
const titulosSugerenciasInicio = new Map([
  ['Creame un asistente que conteste mis mensajes', 'Créame un asistente que conteste mis mensajes'],
  ['Dejame el CRM listo para mi rubro', 'Déjame el CRM listo para mi rubro'],
]);

function SugerenciasDelAgente({ control }: { control: ControlAgenteGeneral }) {
  return (
    <ul role="list" className="iaxti-asistente-sugerencias flex flex-col gap-1">
      {control.sugerenciasVisibles.map((sugerencia) => (
        <li key={sugerencia}>
          <Button
            variant="fantasma"
            size="chico"
            className="w-full justify-between gap-3 text-left"
            onClick={() => void control.preguntar(sugerencia, control.campoDialogo.current)}
          >
            <span className="min-w-0 whitespace-normal">{sugerencia}</span>
            <ArrowUpRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

const PREFERENCIA_MOVIMIENTO = '(prefers-reduced-motion: reduce)';
const PARPADEOS_SUGERENCIA = 10;
const MEDIO_PARPADEO_MS = 220;
const segmentador = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('es', { granularity: 'grapheme' }) : null;

interface CuadroSugerencia {
  letras: number;
  punto: boolean;
  borrando: boolean;
}

interface AvanceFrase {
  parpadeos: number;
  borrando: boolean;
}

function* animarFrase(longitud: number, reanudar?: AvanceFrase): Generator<CuadroSugerencia & AvanceFrase & { duracion: number }> {
  if (!reanudar) {
    for (let letras = 0; letras <= longitud; letras++) {
      yield { letras, punto: false, borrando: false, parpadeos: 0, duracion: 42 };
    }
  }

  if (!reanudar?.borrando) {
    const parpadeosPrevios = reanudar?.parpadeos ?? 0;
    const completa = { letras: longitud, punto: true, borrando: false };
    yield { ...completa, parpadeos: parpadeosPrevios, duracion: MEDIO_PARPADEO_MS };
    for (let parpadeos = parpadeosPrevios + 1; parpadeos <= PARPADEOS_SUGERENCIA; parpadeos++) {
      yield { ...completa, punto: false, parpadeos, duracion: MEDIO_PARPADEO_MS };
      yield { ...completa, parpadeos, duracion: MEDIO_PARPADEO_MS };
    }
  }
  for (let letras = longitud; letras >= 0; letras--) {
    yield { letras, punto: false, borrando: true, parpadeos: PARPADEOS_SUGERENCIA, duracion: letras === 0 ? 160 : 25 };
  }
}

function SugerenciaDeInicio({ control, editando }: { control: ControlAgenteGeneral; editando: boolean }) {
  const { sugerenciasVisibles } = control;
  const frases = useMemo(() => sugerenciasVisibles.map((sugerencia) => {
    const titulo = titulosSugerenciasInicio.get(sugerencia) ?? sugerencia;
    const cuerpo = titulo.endsWith('.') ? titulo.slice(0, -1) : titulo;
    const caracteres = segmentador
      ? Array.from(segmentador.segment(cuerpo), ({ segment }) => segment)
      : Array.from(cuerpo);
    // En una pregunta el punto funciona como cursor, después del signo de cierre.
    const cierre = /[?!…]$/.test(cuerpo) ? '\u202f.' : '.';
    return { titulo, cuerpo, caracteres, cierre };
  }), [sugerenciasVisibles]);
  const [cuadro, setCuadro] = useState({ indice: 0, letras: 0, punto: false, borrando: false });
  const avance = useRef<{ indice: number; frase?: AvanceFrase }>({ indice: 0 });
  const [anuncio, setAnuncio] = useState('');
  const [punteroDentro, setPunteroDentro] = useState(false);
  const [documentoVisible, setDocumentoVisible] = useState(
    () => typeof document === 'undefined' || !document.hidden,
  );
  const [reducirMovimiento, setReducirMovimiento] = useState(
    () => typeof window !== 'undefined' && (window.matchMedia?.(PREFERENCIA_MOVIMIENTO)?.matches ?? false),
  );

  const total = frases.length;
  const destacada = cuadro.indice % total;
  const frase = frases[destacada];
  const sugerencia = sugerenciasVisibles[destacada];
  const rotacionActiva = total > 1 && documentoVisible && !reducirMovimiento
    && !punteroDentro && !editando;
  const letrasVisibles = rotacionActiva ? cuadro.letras : frase.caracteres.length;
  const puntoVisible = rotacionActiva ? cuadro.punto : !cuadro.borrando;

  useEffect(() => {
    const preferencia = window.matchMedia?.(PREFERENCIA_MOVIMIENTO);
    const leerPreferencia = () => setReducirMovimiento(preferencia?.matches ?? false);
    const leerVisibilidad = () => setDocumentoVisible(!document.hidden);
    leerPreferencia();
    leerVisibilidad();
    preferencia?.addEventListener('change', leerPreferencia);
    document.addEventListener('visibilitychange', leerVisibilidad);
    return () => {
      preferencia?.removeEventListener('change', leerPreferencia);
      document.removeEventListener('visibilitychange', leerVisibilidad);
    };
  }, []);

  useEffect(() => {
    let indice = avance.current.indice % frases.length;
    if (!rotacionActiva) {
      const progreso = avance.current.frase ?? { parpadeos: 0, borrando: false };
      avance.current = { indice, frase: progreso };
      setCuadro({ indice, letras: frases[indice].caracteres.length, punto: !progreso.borrando, borrando: progreso.borrando });
      return;
    }
    let secuencia = animarFrase(frases[indice].caracteres.length, avance.current.frase);
    let reloj: number;

    function avanzar() {
      if (document.hidden) return;
      const siguiente = secuencia.next();
      if (siguiente.done) {
        indice = (indice + 1) % frases.length;
        secuencia = animarFrase(frases[indice].caracteres.length);
        avanzar();
        return;
      }
      const { letras, punto, borrando, parpadeos, duracion } = siguiente.value;
      // Al pausar, el punto vuelve a verse si estaba a mitad de un parpadeo.
      const progreso = punto || parpadeos > 0 ? { parpadeos, borrando } : undefined;
      avance.current = { indice, frase: progreso };
      setCuadro({ indice, letras, punto, borrando });
      reloj = window.setTimeout(avanzar, duracion);
    }

    avanzar();
    return () => window.clearTimeout(reloj);
  }, [frases, rotacionActiva]);

  return (
    <div
      className={estilos.sugerenciasInicio}
      onPointerEnter={() => setPunteroDentro(true)}
      onPointerLeave={() => setPunteroDentro(false)}
    >
      <Button
        variant="fantasma"
        size="chico"
        className={estilos.sugerenciaInicio}
        aria-label={frase.titulo}
        aria-keyshortcuts={total > 1 ? 'ArrowLeft ArrowRight' : undefined}
        onBlur={() => setAnuncio('')}
        onKeyDown={(evento) => {
          if (total < 2 || (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight')) return;
          evento.preventDefault();
          const indice = (destacada + total + (evento.key === 'ArrowRight' ? 1 : -1)) % total;
          avance.current = { indice, frase: { parpadeos: 0, borrando: false } };
          setCuadro({ indice, letras: frases[indice].caracteres.length, punto: true, borrando: false });
          setAnuncio(frases[indice].titulo);
        }}
        onClick={(evento) => {
          const campo = control.campoInicio.current;
          if (evento.detail === 0) campo?.focus({ preventScroll: true });
          void control.preguntar(sugerencia, campo);
        }}
      >
        <DestelloDelAsistente />
        <span className={estilos.textoSugerenciaInicio} aria-hidden="true">
          {frases.map(({ cuerpo, cierre }, indice) => (
            <span key={indice} className={estilos.textoSugerenciaOculto}>{cuerpo}{cierre}</span>
          ))}
          <span>
            <span className={estilos.letrasSugerenciaInicio}>{frase.caracteres.slice(0, letrasVisibles).join('')}</span>
            <span className={estilos.textoSugerenciaOculto}>{frase.caracteres.slice(letrasVisibles).join('')}</span>
            <span className={estilos.puntoSugerenciaInicio} data-visible={puntoVisible || undefined}>{frase.cierre}</span>
          </span>
        </span>
      </Button>
      <span className="sr-only" aria-live="polite" aria-atomic="true">{anuncio}</span>
    </div>
  );
}

function HiloAgenteGeneral({ control, className, vacio }: {
  control: ControlAgenteGeneral;
  className: string;
  vacio?: ReactNode;
}) {
  const { turnos, pensando, aplicando, resolver } = control;
  if (vacio && turnos.length === 0) {
    return (
      <div
        className={`${className} iaxti-asistente-desplazamiento flex-1 overflow-y-auto p-4`}
        tabIndex={0}
        role="region"
        aria-label="Sugerencias del asistente"
      >
        {vacio}
      </div>
    );
  }

  return (
    <Conversation className={className}>
      <ConversationContent
        scrollClassName={vacio ? 'iaxti-asistente-desplazamiento' : undefined}
        tabIndex={vacio ? 0 : undefined}
        role={vacio ? 'region' : undefined}
        aria-label={vacio ? 'Historial del asistente' : undefined}
      >
        {turnos.map((t, i) => (
          <Message key={`${i}-${t.content.slice(0, 12)}`} from={t.role}>
            {/* Los pasos: qué herramienta usó y de qué parte del producto.
                Se muestran ARRIBA de la respuesta porque es el orden en
                que pasaron, y porque explican de dónde salió lo que dice. */}
            {t.pasos && t.pasos.length > 0 && (
              <ul className="flex flex-col gap-1">
                {t.pasos.map((p, n) => (
                  <li
                    key={`${p.herramienta}-${n}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-campo border border-line bg-rest px-3 py-1.5"
                  >
                    <span className="dato text-rotulo text-ink">{p.herramienta}</span>
                    {p.modulo && <span className="dato text-rotulo text-action-text">{p.modulo}</span>}
                    {!p.ok && <Badge role="bad">no se pudo</Badge>}
                  </li>
                ))}
              </ul>
            )}
            <MessageContent>{t.content}</MessageContent>
            {/*
              Copiar lo que redactó (#584).

              El agente escribe cosas para pegar en otra parte —un texto
              para mandarle a un cliente, una descripción, un horario— y
              hasta ahora había que seleccionarlo a mano dentro de un
              popup, que es justo donde seleccionar sale mal.

              Solo en lo que dice ÉL: copiar lo que uno mismo escribió no
              le sirve a nadie, y un botón que no sirve en la mitad de los
              mensajes enseña a no mirar los botones.

              Mismo patrón que el rastro del error en la bandeja: con
              confirmación de que se copió, y con el caso del navegador
              que no deja —que existe, en contextos sin HTTPS o con el
              permiso denegado— dicho en vez de callado.
            */}
            {t.role === 'assistant' && t.content.trim() !== '' && (
              <button
                type="button"
                className="self-start text-rotulo text-action-text underline"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(t.content)
                    .then(() => toast.success('Copiado.'))
                    .catch(() =>
                      toast.error('Tu navegador no dejó copiar. Selecciónalo a mano.'),
                    );
                }}
              >
                Copiar
              </button>
            )}
            {t.propuesta && (
              <Propuesta
                propuesta={t.propuesta}
                modulo={t.pasos?.find((paso) => paso.herramienta === t.propuesta?.herramienta && paso.ruta === t.propuesta?.ruta)?.modulo}
                resuelta={t.resuelta}
                aplicando={aplicando}
                onAplicar={(aplicar) => void resolver(i, aplicar)}
              />
            )}
          </Message>
        ))}

        {pensando && (
          <Message from="assistant">
            <MessageContent>
              <Esperando />
            </MessageContent>
          </Message>
        )}
      </ConversationContent>
      <ConversationScrollButton />
    </Conversation>
  );
}

function CompositorDelAgente({ control, enInicio = false }: {
  control: ControlAgenteGeneral;
  enInicio?: boolean;
}) {
  const { texto, setTexto, preguntar, pensando, aviso, campoDialogo, campoInicio } = control;
  const campo = enInicio ? campoInicio : campoDialogo;
  return (
    <>
      {aviso && <AvisoResultado tono="error">{aviso}</AvisoResultado>}
      <form
        className={enInicio ? estilos.formularioInicio : 'flex items-end gap-2'}
        onSubmit={(e) => {
          e.preventDefault();
          void preguntar(texto, campo.current);
        }}
      >
        <Textarea
          ref={campo}
          rows={1}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void preguntar(texto, campo.current);
            }
          }}
          placeholder={enInicio ? 'Escribe tu consulta…' : 'Pídele lo que necesitas'}
          aria-label="Pídele algo a IAxTi"
          className={enInicio ? estilos.campoInicio : 'max-h-32'}
        />
        <button
          type="submit"
          aria-label={enInicio ? 'Enviar' : 'Pedir'}
          className={estilos.enviarConsulta}
          disabled={pensando || !texto.trim()}
        >
          <ArrowUp aria-hidden="true" />
        </button>
      </form>
    </>
  );
}

export function AgenteGeneralEnInicio() {
  const control = useContext(ContextoAgenteGeneral);
  return control && <VistaAgenteEnInicio control={control} />;
}

function VistaAgenteEnInicio({ control }: { control: ControlAgenteGeneral }) {
  const { abierto, setVisibleEnInicio, turnos, sugerenciasVisibles } = control;
  const [focoEnCompositor, setFocoEnCompositor] = useState(false);
  useEffect(() => {
    setVisibleEnInicio(true);
    return () => setVisibleEnInicio(false);
  }, [setVisibleEnInicio]);

  const tieneTurnos = turnos.length > 0;
  return (
    <section aria-label="Asistente de IAxTi" className={estilos.asistente} data-conversacion={tieneTurnos || undefined} data-superficie-asistente>
      <div className={estilos.espacioInicio}>
        <EncabezadoDePagina
          className={estilos.pregunta}
          titulo={tieneTurnos ? 'Asistente de IAxTi' : '¿Por dónde partimos?'}
          apoyo={tieneTurnos ? undefined : 'Pregunta por tus conversaciones, pendientes y resultados.'}
        />
        {tieneTurnos && !abierto && <HiloAgenteGeneral control={control} className={estilos.hiloInicio} />}
        <div
          className={estilos.compositor}
          onFocus={() => setFocoEnCompositor(true)}
          onBlur={(evento) => {
            if (!evento.currentTarget.contains(evento.relatedTarget)) setFocoEnCompositor(false);
          }}
        >
          <CompositorDelAgente control={control} enInicio />
          {!tieneTurnos && sugerenciasVisibles.length > 0 && (
            <SugerenciaDeInicio control={control} editando={abierto || focoEnCompositor || control.texto.length > 0} />
          )}
        </div>
      </div>
    </section>
  );
}
