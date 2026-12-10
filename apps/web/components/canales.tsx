'use client';

import { AvisoResultado, EncabezadoDePagina, EstadoVacio, Formulario } from '@iaxti/ui/react';

import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode, type Ref } from 'react';
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Skeleton, useSession } from '@iaxti/ui/react';
import { CircleHelp, Code, FlaskConical, Link2, MessageSquare, PanelsTopLeft, Send, Unplug } from 'lucide-react';
import type { BadgeRole } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, avisoDe, type Aviso, mensajeDeError } from '../lib/api';
import estilos from './canales.module.css';

// La pantalla de canales (#45): el estado del número EXPLICADO — un número
// bloqueado por Meta deja al cliente sin su canal de ventas.

interface NumeroDto {
  id: string;
  displayPhone: string | null;
  phoneNumberId: string;
  quality: 'green' | 'yellow' | 'red' | null;
  messagingLimit: string | null;
  businessPausedAt?: string | null;
  /** Desconectado y archivado (#600): ya no ocupa cupo del plan. */
  disconnectedAt?: string | null;
}

/** Lo que contesta la prueba de envío (#587). */
interface ResultadoPruebaDto {
  ok: boolean;
  motivo: string | null;
  mensaje: string;
  detalle?: string;
  providerMessageId?: string;
}

interface WidgetDto {
  id: string;
  name: string;
  allowedDomain: string;
  active: boolean;
}

interface CanalDto {
  id: string;
  kind: string;
  name: string;
  state: 'connecting' | 'active' | 'degraded' | 'disconnected';
  numbers: NumeroDto[];
}

/** Lo que contesta el estado del historial de un número (#1406). */
interface HistorialDto {
  coexistencia: boolean;
  historial: { estado: string; autorizadoPor: string; autorizadoEl: string } | null;
  deMeta: string | null;
}

type AccionDelHistorial = 'autorizar' | 'retirar';

interface HistorialDeCuenta {
  dato?: HistorialDto | null;
  accion?: AccionDelHistorial | null;
  pospuesto?: boolean;
}

const ESTADO_CANAL: Record<CanalDto['state'], { label: string; role: BadgeRole; ayuda: string }> = {
  connecting: { label: 'Conectando', role: 'neutral', ayuda: 'Terminando la conexión con el proveedor.' },
  active: { label: 'Activo', role: 'good', ayuda: 'Recibiendo y enviando con normalidad.' },
  degraded: { label: 'Degradado', role: 'warn', ayuda: 'Funciona con restricciones: revisa la calidad del número.' },
  disconnected: { label: 'Desconectado', role: 'bad', ayuda: 'Sin conexión: los mensajes no entran ni salen.' },
};

const CALIDAD: Record<string, { label: string; role: BadgeRole; ayuda: string }> = {
  green: { label: 'Calidad buena', role: 'good', ayuda: 'Meta ve buenas respuestas de tus clientes. Todo normal.' },
  yellow: { label: 'Calidad media', role: 'warn', ayuda: 'Algunos clientes reportaron o bloquearon mensajes. Cuida el contenido y la frecuencia.' },
  red: { label: 'Calidad baja', role: 'bad', ayuda: 'Meta puede restringir el número. Pausamos los envíos del negocio para protegerlo; responder conversaciones sigue funcionando.' },
};


/**
 * Probar sin número real (#41).
 *
 * `POST /v1/dev/inbound` encola un entrante por el MISMO camino que el
 * canal de verdad: la misma cola, el mismo worker, el mismo copiloto. Es la
 * forma de ver el producto funcionando antes de conectar un número — y la
 * única mientras el número no esté.
 *
 * Existía desde #41 y no había cómo usarlo sin armar un curl a mano.
 *
 * Solo fuera de producción, porque allá la ruta NI SIQUIERA se registra
 * (ver app.module.ts): ofrecer el botón sería ofrecer un 404.
 */
function ProbarSinNumero() {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [telefono, setTelefono] = useState('+56961234567');
  const [texto, setTexto] = useState('Hola! Tienen hora para mañana?');
  const [estado, setEstado] = useState<'inicial' | 'enviando' | 'listo' | 'error'>('inicial');
  const [detalle, setDetalle] = useState<string | null>(null);

  if (config.env === 'production') return null;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!session || !tenant || estado === 'enviando') return;
    setEstado('enviando');
    try {
      await apiFetch(config, session, tenant, '/dev/inbound', {
        method: 'POST',
        body: JSON.stringify({ phone: telefono, body: texto, channel: 'simulador' }),
      });
      setEstado('listo');
      setDetalle(null);
    } catch (err) {
      setEstado('error');
      setDetalle(mensajeDeError(err));
    }
  }

  return (
    <section className={`${estilos.panel} ${estilos.bloque}`} aria-label="Probar sin número real">
      <header className={estilos.cabeceraPanel}>
        <h2 className={estilos.titulo}><FlaskConical aria-hidden /> Probar sin número real</h2>
        <p className={estilos.apoyo}>Entra por el mismo camino que un WhatsApp de verdad: la misma cola, el mismo copiloto.</p>
      </header>
      <Formulario onSubmit={enviar} className={`${estilos.formulario} ${estilos.simulador}`}>
        <label className="flex flex-col gap-1 text-sm font-medium text-ink">
          Desde qué teléfono
          <Input
            required
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            className="dato"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-ink">
          Qué escribe
          <Input required value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <Button type="submit" variant="secundario" className={estilos.accionFormulario} disabled={estado === 'enviando'}>
          {estado === 'enviando' ? 'Enviando…' : 'Simular mensaje'}
        </Button>
      </Formulario>

      {estado === 'listo' && (
        <AvisoResultado tono="success">
          <span className="font-medium">Entró.</span>{' '}
          <a href="/bandeja" className="underline">
            Míralo en la bandeja
          </a>
          : la sugerencia del copiloto tarda unos segundos en aparecer.
        </AvisoResultado>
      )}
      {estado === 'error' && (
        <AvisoResultado tono="error">
          {detalle}
        </AvisoResultado>
      )}
    </section>
  );
}

interface PasoDto {
  id: string;
  titulo: string;
  estado: 'bien' | 'mal' | 'atencion' | 'desconocido';
  detalle: string;
  queHacer?: string;
}

interface DiagnosticoDto {
  accountId: string;
  problema: string | null;
  pasos: PasoDto[];
}

const TONO_DEL_PASO: Record<PasoDto['estado'], { rol: BadgeRole; texto: string }> = {
  bien: { rol: 'good', texto: 'Bien' },
  atencion: { rol: 'warn', texto: 'Atención' },
  mal: { rol: 'bad', texto: 'Falla' },
  desconocido: { rol: 'neutral', texto: 'Sin datos' },
};

/**
 * Por qué este canal no está recibiendo (#434).
 *
 * «No me llegan los mensajes» tiene cuatro causas que se arreglan en
 * lugares distintos y que desde afuera se ven todas iguales: la bandeja
 * vacía. Esto las separa. Se abre a pedido y no al cargar la pantalla: es
 * una pregunta que se hace cuando algo no anda, no en cada visita.
 */
function Diagnostico({ accountId }: { accountId: string }) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [datos, setDatos] = useState<DiagnosticoDto | null>(null);
  const [mirando, setMirando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mirar = async () => {
    if (!session || !tenant) return;
    setMirando(true);
    setError(null);
    try {
      setDatos(
        await apiFetch<DiagnosticoDto>(config, session, tenant, `/channels/${accountId}/diagnostico`),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos revisarlo.');
    } finally {
      setMirando(false);
    }
  };

  return (
    <div className={estilos.cuenta}>
      <Button variant="fantasma" size="chico" className={estilos.diagnostico} onClick={() => void mirar()} disabled={mirando} aria-busy={mirando}>
        <CircleHelp size={15} aria-hidden />
        {mirando ? 'Revisando…' : datos ? 'Revisar de nuevo' : '¿Por qué no llegan los mensajes?'}
      </Button>
      {error && <p className="mt-2 text-sm text-bad-text">{error}</p>}
      {datos && (
        <ul className="mt-3 flex flex-col gap-2">
          {datos.pasos.map((paso) => {
            const tono = TONO_DEL_PASO[paso.estado];
            return (
              <li key={paso.id} className="rounded-campo border border-line bg-bg p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge role={tono.rol}>{tono.texto}</Badge>
                  <span className="text-sm font-medium text-ink">{paso.titulo}</span>
                  {datos.problema === paso.id && (
                    <span className="text-xs text-warn-text">— es esto</span>
                  )}
                </div>
                <p className="mt-1 text-sm text-body">{paso.detalle}</p>
                {paso.queHacer && (
                  <p className="mt-1 text-sm text-muted">
                    <strong className="font-medium text-body">Qué hacer:</strong> {paso.queHacer}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * Probar el envío por el camino real (#587).
 *
 * De dónde sale: «no puedo enviar mensajes desde la bandeja», tres veces, sin
 * poder contestar ninguna. El diagnóstico de al lado revisa la CONFIGURACIÓN y
 * nada intentaba enviar, así que la diferencia entre «no funciona» y «falta el
 * emisor en la cuenta» costaba una sesión entera.
 *
 * Esto manda un mensaje de verdad, al número que se escriba, por el mismo
 * adaptador y la misma credencial que un mensaje del negocio. Y por eso pide el
 * número explícitamente en vez de ofrecer un botón suelto: lo que sale le llega
 * a una persona.
 *
 * El detalle crudo del proveedor se muestra acá —plegado— y no en la bandeja:
 * es la contraparte de #556. El vendedor lee la frase humana; quien conecta el
 * canal necesita el cuerpo del error.
 */
export function ProbarEnvio({ accountId, kind = 'whatsapp' }: { accountId: string; kind?: string }) {
  const social = kind === 'instagram' || kind === 'messenger';
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [telefono, setTelefono] = useState('');
  const [probando, setProbando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoPruebaDto | null>(null);
  const [error, setError] = useState<Aviso | null>(null);

  const probar = async () => {
    if (!session || !tenant || !telefono.trim()) return;
    setProbando(true);
    setError(null);
    setResultado(null);
    try {
      setResultado(
        await apiFetch<ResultadoPruebaDto>(config, session, tenant, `/channels/${accountId}/probar-envio`, {
          method: 'POST',
          body: JSON.stringify({ telefono: telefono.trim() }),
        }),
      );
    } catch (e) {
      setError(avisoDe(e));
    } finally {
      setProbando(false);
    }
  };

  return (
    <div className={`${estilos.interior} ${estilos.prueba}`}>
      <h4 className={estilos.subtitulo}><Send aria-hidden /> Probar el envío</h4>
      <p className={estilos.textoPrueba}>
        Manda un mensaje de prueba por este canal, por el camino real, y te dice exactamente qué
        pasó. Le llega a una persona: usa {social ? 'el identificador de quien' : 'un número que'} te haya escrito en las últimas 24 horas.
      </p>
      <Formulario
        className={estilos.formulario}
        onSubmit={(e) => {
          e.preventDefault();
          void probar();
        }}
      >
        <Input
          aria-label={social ? 'Identificador del contacto para la prueba' : 'Número para la prueba'}
          placeholder={social ? 'ID del contacto en el canal' : '+56912345678'}
          value={telefono}
          onChange={(e) => setTelefono(e.target.value)}
        />
        <Button type="submit" variant="secundario" className={estilos.accionFormulario} disabled={probando || !telefono.trim()}>
          {probando ? 'Enviando…' : 'Enviar prueba'}
        </Button>
      </Formulario>
      {error && <AvisoResultado tono="error" persistente>{error.texto}{error.rastro && <span className="dato block break-all">{error.rastro}</span>}</AvisoResultado>}
      {resultado && (
        <div className="mt-3">
          <p className="flex flex-wrap items-center gap-2">
            <Badge role={resultado.ok ? 'good' : 'bad'}>{resultado.ok ? 'Salió' : 'No salió'}</Badge>
            {resultado.motivo && <span className="dato text-muted">{resultado.motivo}</span>}
          </p>
          <p className="mt-2 text-sm text-body">{resultado.mensaje}</p>
          {resultado.detalle && (
            <details className="mt-2 text-sm">
              <summary className="w-fit cursor-pointer text-action-text">Ver el detalle técnico</summary>
              <pre className="mt-2 overflow-x-auto rounded-campo border border-line bg-raised p-3 text-xs text-body">
                {resultado.detalle}
              </pre>
            </details>
          )}
          {resultado.ok && (
            <p className="mt-2 text-xs text-muted">
              Esta prueba no queda en la bandeja: queda en el libro de auditoría, con el destinatario y el
              resultado.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function Canales() {
  const { session } = useSession();
  const tenant = useSelectedTenant();
  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;
  return <CanalesDelNegocio key={`${tenant}:${session?.access_token}`} />;
}

/**
 * Los tipos de canal muestran su disponibilidad junto con las herramientas
 * de las cuentas conectadas. El alta de WhatsApp conserva su propio diálogo.
 */
type TipoDeCanal = 'whatsapp' | 'instagram' | 'messenger' | 'webchat';

interface Tipo {
  tipo: TipoDeCanal;
  nombre: string;
  /** El logo oficial (SVG del kit de marca, sin redibujar). Webchat usa un ícono. */
  logo: string | null;
  queEs: string;
  /** Todavía no se puede conectar desde IAxTi (#74, #158). */
  pronto?: boolean;
}

const TIPOS: Tipo[] = [
  { tipo: 'whatsapp', nombre: 'WhatsApp', logo: '/marca/whatsapp-icon.svg', queEs: 'Tu número de WhatsApp Business: las conversaciones llegan a la bandeja.' },
  { tipo: 'instagram', nombre: 'Instagram', logo: '/marca/instagram-icon.svg', queEs: 'Los mensajes directos de tu cuenta de Instagram.', pronto: true },
  { tipo: 'messenger', nombre: 'Messenger', logo: '/marca/messenger-icon.svg', queEs: 'Los mensajes de tu página de Facebook.', pronto: true },
  { tipo: 'webchat', nombre: 'Chat del sitio', logo: null, queEs: 'Un chat en tu página web que cae en la misma bandeja. Sin número.' },
];

/** El estado de un tipo de canal, en una frase y un tono. */
function estadoDelTipo(canales: CanalDto[], widgets: WidgetDto[], tipo: TipoDeCanal) {
  if (tipo === 'webchat') {
    const activos = widgets.filter((w) => w.active);
    if (activos.length === 0) return { conectado: false, rol: 'neutral' as BadgeRole, texto: 'Sin conectar', numero: null };
    return { conectado: true, rol: 'good' as BadgeRole, texto: activos.length === 1 ? `Activo en ${activos[0].allowedDomain}` : `Activo en ${activos.length} sitios`, numero: null };
  }
  const suyos = canales.filter((c) => c.kind === tipo && c.state !== 'disconnected');
  if (suyos.length === 0) return { conectado: false, rol: 'neutral' as BadgeRole, texto: 'Sin conectar', numero: null };
  // Un alta que se cortó a mitad (#1393): la cuenta existe pero no manda ni
  // recibe. Se ofrece «Conectar» para terminarla, no «Administrar».
  if (suyos.every((c) => c.state === 'connecting')) {
    return { conectado: false, rol: 'warn' as BadgeRole, texto: 'Sin terminar', numero: null };
  }
  const conProblema = suyos.find((c) => c.state === 'degraded' || c.numbers.some((n) => n.quality === 'red' || n.businessPausedAt));
  const numero = suyos.flatMap((c) => c.numbers).find((n) => !n.disconnectedAt)?.displayPhone;
  if (conProblema) return { conectado: true, rol: 'warn' as BadgeRole, texto: 'Requiere atención', numero: null };
  // El número va en mono (es un dato); sin número, «Conectado» en letra normal.
  return numero
    ? { conectado: true, rol: 'good' as BadgeRole, texto: numero, numero }
    : { conectado: true, rol: 'good' as BadgeRole, texto: suyos.length === 1 ? 'Conectado' : `${suyos.length} cuentas conectadas`, numero: null };
}

function Logo({ tipo }: { tipo: Tipo }) {
  return (
    <span className={estilos.logoTipo}>
      {tipo.logo ? (
        // El logo oficial de la marca: es la forma en que la gente reconoce
        // el canal de un vistazo, que es justo lo que faltaba.
        <img src={tipo.logo} alt="" className="size-7" />
      ) : (
        <MessageSquare className="size-6 text-muted" strokeWidth={1.5} aria-hidden />
      )}
    </span>
  );
}

function ResumenCanal({ tipo, estado, abrir, referencia, integrado = false }: {
  tipo: Tipo;
  estado: ReturnType<typeof estadoDelTipo>;
  abrir?: (evento: MouseEvent<HTMLButtonElement>) => void;
  referencia?: Ref<HTMLButtonElement>;
  integrado?: boolean;
}) {
  return (
    <li className={abrir && !integrado ? `${estilos.bloque} ${estilos.panel}` : estilos.resumenCanal}>
      <div className={estilos.fila}>
        <div className={estilos.identidad}>
          <Logo tipo={tipo} />
          <div className="min-w-0">
            <h3 className={estilos.subtitulo}>{tipo.nombre}</h3>
            <p className={estilos.metadato}>{tipo.queEs}</p>
          </div>
        </div>
        <Badge role={tipo.pronto ? 'neutral' : estado.rol} className={estilos.estado}>
          {tipo.pronto ? 'Próximamente' : estado.texto}
        </Badge>
      </div>
      {abrir && (
        <Button ref={referencia} variant={tipo.tipo === 'whatsapp' && !estado.conectado ? 'primario' : 'secundario'}
          size="chico" className={estilos.abrirCanal} onClick={abrir}>
          {estado.conectado ? 'Administrar' : 'Conectar'}
        </Button>
      )}
    </li>
  );
}

/** Las dos vistas leen y operan sobre el mismo historial por cuenta. */
function useHistorialesDeChats(onCambio: () => Promise<void>, onAviso: (texto: string | null) => void) {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const [porCuenta, setPorCuenta] = useState(() => new Map<string, HistorialDeCuenta>());
  const lecturas = useRef(new Map<string, AbortController>());
  const pendientes = useRef(new Set<string>());
  const vigente = useRef(true);

  useEffect(() => {
    vigente.current = true;
    const solicitudes = lecturas.current;
    return () => {
      vigente.current = false;
      solicitudes.forEach((solicitud) => solicitud.abort());
      solicitudes.clear();
    };
  }, []);

  const actualizar = useCallback((id: string, cambio: HistorialDeCuenta) => {
    setPorCuenta((antes) => new Map(antes).set(id, { ...antes.get(id), ...cambio }));
  }, []);

  const cargar = useCallback(async (id: string, renovar = false) => {
    if (!session || !tenant) return;
    const anterior = lecturas.current.get(id);
    if (!renovar && (anterior || pendientes.current.has(id))) return;
    anterior?.abort();
    const solicitud = new AbortController();
    lecturas.current.set(id, solicitud);
    try {
      const dato = await apiFetch<HistorialDto>(config, session, tenant, `/channels/whatsapp/${id}/historial`, {
        signal: solicitud.signal,
      });
      if (solicitud.signal.aborted) return;
      let pospuesto = false;
      try {
        pospuesto = sessionStorage.getItem(`iaxti-aprender-no-${tenant}-${id}`) === '1';
      } catch { /* La preferencia sigue disponible en esta vista. */ }
      actualizar(id, { dato, ...(pospuesto ? { pospuesto } : {}) });
    } catch {
      // La tarjeta solo aparece cuando sabemos qué autorización tiene la cuenta.
      if (!solicitud.signal.aborted) actualizar(id, { dato: null });
    } finally {
      if (lecturas.current.get(id) === solicitud) lecturas.current.delete(id);
    }
  }, [actualizar, config, session, tenant]);

  async function cambiar(id: string, accion: AccionDelHistorial) {
    if (!session || !tenant || pendientes.current.has(id)) return;
    pendientes.current.add(id);
    lecturas.current.get(id)?.abort();
    onAviso(null);
    actualizar(id, { accion });
    try {
      await apiFetch(config, session, tenant, `/channels/whatsapp/${id}/historial/${accion}`, { method: 'POST' });
      if (!vigente.current) return;
      await cargar(id, true);
      if (vigente.current) await onCambio();
    } catch (err) {
      if (vigente.current) onAviso(mensajeDeError(err));
    } finally {
      pendientes.current.delete(id);
      if (vigente.current) actualizar(id, { accion: null });
    }
  }

  function posponer(id: string) {
    try {
      sessionStorage.setItem(`iaxti-aprender-no-${tenant}-${id}`, '1');
    } catch { /* La preferencia sigue disponible en esta vista. */ }
    actualizar(id, { pospuesto: true });
  }

  return { porCuenta, cargar, cambiar, posponer };
}

function CanalesDelNegocio() {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const [canales, setCanales] = useState<CanalDto[] | null>(null);
  const [widgets, setWidgets] = useState<WidgetDto[] | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<TipoDeCanal | 'simulador' | null>(null);
  const retornoDetalle = useRef<HTMLButtonElement | null>(null);
  const accesoWhatsApp = useRef<HTMLButtonElement>(null);

  function abrirDetalle(tipo: TipoDeCanal | 'simulador', disparador: HTMLButtonElement) {
    retornoDetalle.current = disparador;
    setAbierto(tipo);
  }

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      const [nuevosCanales, nuevosWidgets] = await Promise.all([
        apiFetch<CanalDto[]>(config, session, tenant, '/channels'),
        apiFetch<WidgetDto[]>(config, session, tenant, '/webchat/widgets').catch(() => null),
      ]);
      setCanales(nuevosCanales);
      setWidgets(nuevosWidgets);
    } catch (err) {
      setAviso(mensajeDeError(err));
    }
  }, [config, session, tenant]);
  useEffect(() => void cargar(), [cargar]);
  const historiales = useHistorialesDeChats(cargar, setAviso);

  // Volver de Meta (#1393): el enlace se pidió con vuelta a
  // /ajustes/canales?whatsapp=volvio. El parámetro se lee UNA vez, al montar,
  // y se limpia en ese mismo instante —un F5 no tiene que volver a abrir el
  // diálogo—. La apertura espera a que los canales carguen, para que la lista
  // no aparezca vacía un instante, y ocurre una sola vez: una recarga
  // posterior no puede releer un parámetro que ya no está.
  const volveronDeMeta = useRef(false);
  useEffect(() => {
    volveronDeMeta.current = new URLSearchParams(window.location.search).get('whatsapp') === 'volvio';
    if (volveronDeMeta.current) window.history.replaceState(null, '', '/ajustes/canales');
  }, []);
  useEffect(() => {
    if (!volveronDeMeta.current || canales === null) return;
    volveronDeMeta.current = false;
    setAbierto('whatsapp');
  }, [canales]);

  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;
  const tipoAbierto = TIPOS.find((t) => t.tipo === abierto) ?? null;
  const simulados = (canales ?? []).filter((c) => !TIPOS.some((t) => t.tipo === c.kind));
  const cuentasDelSitio = (canales ?? []).filter((c) => c.kind === 'webchat');
  const cuentasWhatsApp = (canales ?? []).filter((c) => c.kind === 'whatsapp' && c.state !== 'disconnected');
  const cuentasDeAtencion = [...simulados, ...cuentasDelSitio, ...cuentasWhatsApp];
  const avisoDeDetalle = aviso && <AvisoResultado persistente>{aviso}</AvisoResultado>;

  return (
    <div className={estilos.vista}>
      <EncabezadoDePagina
        className={estilos.encabezado}
        titulo="Tus canales conectados"
        apoyo="Revisa el estado de tus canales y configura el chat que recibe mensajes de tu sitio."
      />

      {aviso && !abierto && <AvisoResultado>{aviso}</AvisoResultado>}

      {canales === null ? (
        <div className={estilos.columnas} role="status" aria-label="Cargando canales">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      ) : (
        <div className={estilos.columnas}>
          <section className={estilos.columna} aria-labelledby="canales-cuentas">
            <h2 id="canales-cuentas" className={`${estilos.titulo} ${estilos.rotuloColumna}`}>
              <MessageSquare aria-hidden /> Canales de atención
            </h2>
            <DetalleDeCanales canales={cuentasDeAtencion} historiales={historiales} onCambio={cargar} onAviso={setAviso} />
            <ul className={estilos.lista} aria-label="Conexión de WhatsApp">
              <ResumenCanal
                tipo={TIPOS[0]}
                estado={estadoDelTipo(canales, widgets ?? [], 'whatsapp')}
                abrir={(evento) => abrirDetalle('whatsapp', evento.currentTarget)}
                referencia={accesoWhatsApp}
              />
            </ul>
            {canales.length === 0 && !widgets?.length && (
              <div className={estilos.bloque}>
                <EstadoVacio
                  compacto conMarca className={estilos.vacio} titulo="Todavía no hay canales"
                  descripcion="Empieza por WhatsApp: es donde te escriben tus clientes. La puesta en marcha te va guiando paso a paso."
                  accion={{ etiqueta: 'Ir a la puesta en marcha', href: '/' }}
                  pideleAIAxTi="Quiero conectar mi WhatsApp, ¿qué necesito?"
                />
              </div>
            )}
          </section>
          <div className={estilos.columna}>
            <section className={estilos.panel} aria-labelledby="canales-meta">
              <h2 id="canales-meta" className={`${estilos.titulo} ${estilos.rotuloColumna}`}>
                <Link2 aria-hidden /> Instagram y Messenger
              </h2>
              <ul className={estilos.bloque} aria-label="Canales próximos">
                {TIPOS.filter((tipo) => tipo.pronto).map((tipo) => (
                  <ResumenCanal key={tipo.tipo} tipo={tipo} estado={estadoDelTipo(canales, widgets ?? [], tipo.tipo)} />
                ))}
              </ul>
            </section>
            {widgets ? (
              <DetalleDelWebchat
                widgets={widgets} onCambio={cargar} onAviso={setAviso}
                cabecera={(
                  <>
                    <header className={estilos.cabeceraPanel}>
                      <h2 className={estilos.titulo}><PanelsTopLeft aria-hidden /> Webchat</h2>
                      <p className={estilos.apoyo}>Recibe los mensajes de tu sitio en la misma bandeja.</p>
                    </header>
                    <ul aria-label="Conexión del chat web">
                      <ResumenCanal tipo={TIPOS[3]} estado={estadoDelTipo(canales, widgets, 'webchat')}
                        abrir={(evento) => abrirDetalle('webchat', evento.currentTarget)} integrado />
                    </ul>
                  </>
                )}
              />
            ) : (
              <section className={`${estilos.panel} ${estilos.bloque}`} aria-label="Webchat">
                <h2 className={estilos.titulo}><PanelsTopLeft aria-hidden /> Webchat</h2>
                <p className={estilos.metadato}>No pudimos consultar el chat del sitio. Revisa los permisos de acceso.</p>
                <Button size="chico" variant="secundario" className={estilos.abrirCanal} onClick={() => void cargar()}>
                  Volver a comprobar
                </Button>
              </section>
            )}
            {simulados.length > 0 && (
              <section className={estilos.panel} aria-label="Simulador">
                <ProbarSinNumero />
                <Button size="chico" variant="fantasma" className={estilos.abrirCanal}
                  onClick={(evento) => abrirDetalle('simulador', evento.currentTarget)}>
                  Abrir el simulador
                </Button>
              </section>
            )}
          </div>
        </div>
      )}

      <Dialog open={abierto !== null} onOpenChange={(visible) => {
        if (visible) return;
        setAbierto(null);
        setAviso(null);
      }}>
        <DialogContent
          className="max-h-[88vh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-xl"
          overlayClassName="pulso-dialog-velo"
          onCloseAutoFocus={(evento) => {
            const disparadorOriginal = retornoDetalle.current;
            const disparador = disparadorOriginal ?? accesoWhatsApp.current;
            retornoDetalle.current = null;
            if (!disparador?.getClientRects().length) return;
            evento.preventDefault();
            disparador.focus({ preventScroll: Boolean(disparadorOriginal) });
          }}
        >
          {abierto === 'simulador' ? (
            <>
              <DialogHeader>
                <DialogTitle>Canales de demostración</DialogTitle>
                <DialogDescription>Para ver el producto funcionando antes de conectar un número.</DialogDescription>
              </DialogHeader>
              {avisoDeDetalle}
              <DetalleDeCanales canales={simulados} historiales={historiales} onCambio={cargar} onAviso={setAviso} />
              <ProbarSinNumero />
            </>
          ) : tipoAbierto && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <Logo tipo={tipoAbierto} />
                  <span>
                    <DialogTitle>{tipoAbierto.nombre}</DialogTitle>
                    <DialogDescription>{tipoAbierto.queEs}</DialogDescription>
                  </span>
                </div>
              </DialogHeader>
              {avisoDeDetalle}
              {tipoAbierto.tipo === 'webchat' ? (
                <DetalleDelWebchat widgets={widgets ?? []} onCambio={cargar} onAviso={setAviso} />
              ) : (
                <>
                  <DetalleDeCanales canales={(canales ?? []).filter((c) => c.kind === tipoAbierto.tipo && c.state !== 'disconnected')}
                    historiales={historiales} onCambio={cargar} onAviso={setAviso} />
                  <ConectarWhatsApp
                    yaHay={(canales ?? []).some((c) => c.kind === 'whatsapp' && (c.state === 'active' || c.state === 'degraded'))}
                    onConectado={cargar}
                    onAviso={setAviso}
                  />
                </>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Un WhatsApp del perfil del negocio en Zernio, listo para conectar (#1393). */
interface NumeroParaConectarDto {
  /** El id de la cuenta en Zernio: es la `cuenta` que se manda al conectar. */
  cuenta: string;
  nombre: string;
  pideReconectar: boolean;
  yaConectado: boolean;
}

/** Solo si parece un teléfono: el nombre visible de la cuenta no siempre lo es. */
function pareceTelefono(valor: string): boolean {
  return /^\+?\d[\d\s-]{6,}$/.test(valor);
}

/**
 * Conectar WhatsApp desde la app (#1393, ADR-0038).
 *
 * Antes este panel no fingía un flujo: el alta corría por
 * `scripts/conectar-zernio.mjs`, con la llave del negocio en el entorno del
 * despliegue, y lo que quedaba era un «pedir la conexión» por correo. Ahora
 * el alta sale de acá, contra la API: el enlace de Meta, los números que el
 * negocio ya autorizó en su perfil y el alta del elegido. La llave del
 * negocio queda cifrada en la custodia del servidor y nunca pasa por el
 * navegador.
 */
/** El correo de soporte de IAxTi (decisión de Lino, 26-11). */
const CORREO_DE_SOPORTE = 'services@voxtilabs.cl';
const CORREO_AYUDA_CONECTAR = `mailto:${CORREO_DE_SOPORTE}?subject=${encodeURIComponent('Conectar mi WhatsApp a IAxTi')}`;
const CORREO_OTRO_NUMERO = `mailto:${CORREO_DE_SOPORTE}?subject=${encodeURIComponent('Contratar otro número de WhatsApp en IAxTi')}`;

/**
 * Dónde sobrevive la elección de la dueña entre el pase por Meta y la vuelta
 * (#1405). Va en `sessionStorage` y envuelto en try/catch: sin almacenamiento
 * (modo privado, cuota llena) la conexión sigue —solo que el alta no sabrá el
 * modo y no se escribe en la cuenta.
 */
const CLAVE_MODO_WHATSAPP = 'iaxti-modo-whatsapp';

function guardarModoDeWhatsApp(modo: 'coexistencia' | 'api'): void {
  try {
    sessionStorage.setItem(CLAVE_MODO_WHATSAPP, modo);
  } catch {
    // No hay dónde guardarla: se elige de nuevo al conectar.
  }
}

function modoGuardadoDeWhatsApp(): 'coexistencia' | 'api' | null {
  try {
    const guardado = sessionStorage.getItem(CLAVE_MODO_WHATSAPP);
    return guardado === 'coexistencia' || guardado === 'api' ? guardado : null;
  } catch {
    return null;
  }
}

function ConectarWhatsApp({
  yaHay = false,
  onConectado,
  onAviso,
}: {
  /** El negocio ya tiene un número funcionando: esto pasa a ser «otro número». */
  yaHay?: boolean;
  onConectado: () => Promise<void>;
  onAviso: (texto: string | null) => void;
}) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [numeros, setNumeros] = useState<NumeroParaConectarDto[] | null>(null);
  const [conectando, setConectando] = useState<string | null>(null);
  const [abriendoMeta, setAbriendoMeta] = useState(false);
  // Cómo usa hoy ese número (#1405). Sin valor por defecto a propósito: es
  // decisión de la dueña, y «Conectar con Meta» no se aprieta sin ella.
  const [modo, setModo] = useState<'coexistencia' | 'api' | null>(null);

  // Los números que el negocio ya autorizó en su perfil de Meta. Si no
  // salen, se avisa y se sigue ofreciendo el paso 1: no son requisito para
  // conectar, son el atajo para quien ya los dejó listos.
  const cargarNumeros = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      const r = await apiFetch<NumeroParaConectarDto[]>(config, session, tenant, '/channels/whatsapp/numeros');
      // Una respuesta que no es lista no puede tumbar el diálogo entero.
      setNumeros(Array.isArray(r) ? r : []);
    } catch (err) {
      onAviso(mensajeDeError(err));
      setNumeros([]);
    }
  }, [config, session, tenant, onAviso]);
  useEffect(() => void cargarNumeros(), [cargarNumeros]);

  const porConectar = (numeros ?? []).filter((n) => !n.yaConectado);

  async function conectarCuenta(cuenta: string) {
    if (!session || !tenant || conectando) return;
    onAviso(null);
    setConectando(cuenta);
    const modoGuardado = modoGuardadoDeWhatsApp();
    try {
      await apiFetch(config, session, tenant, '/channels/whatsapp/conectar', {
        method: 'POST',
        // Una llave nueva por intento: el alta es idempotente en la API.
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        // El modo que la dueña eligió antes de ir a Meta, si quedó guardado:
        // con él la cuenta sabe si convive con la app del teléfono (#1405).
        // Sin él no se manda y la API no escribe el campo.
        body: JSON.stringify({ cuenta, ...(modoGuardado ? { modo: modoGuardado } : {}) }),
      });
      await onConectado();
    } catch (err) {
      onAviso(mensajeDeError(err));
    } finally {
      setConectando(null);
    }
  }

  async function abrirMeta() {
    if (!session || !tenant || abriendoMeta || !modo) return;
    onAviso(null);
    setAbriendoMeta(true);
    try {
      const { url } = await apiFetch<{ url: string }>(config, session, tenant, '/channels/whatsapp/enlace', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        // El modo va en el cuerpo (#1405): Zernio asume coexistencia cuando
        // el enlace no lo dice, y un número que no vive en la app entraría al
        // flujo equivocado de Meta.
        body: JSON.stringify({ modo }),
      });
      // La elección tiene que sobrevivir el pase por Meta: al volver
      // (?whatsapp=volvio), el alta la usa para marcar la cuenta.
      guardarModoDeWhatsApp(modo);
      // Misma pestaña: al terminar, Meta vuelve con ?whatsapp=volvio y el
      // diálogo se reabre solo para elegir el número.
      window.location.assign(url);
    } catch (err) {
      onAviso(mensajeDeError(err));
      setAbriendoMeta(false);
    }
  }

  if (numeros === null) return <Skeleton className="h-24" />;

  return (
    <div className="mt-6 flex flex-col gap-4">
      {porConectar.length > 0 && (
        <ul className="flex flex-col gap-3">
          {porConectar.map((n, i) => (
            <li
              key={n.cuenta}
              className="flex flex-wrap items-center justify-between gap-3 rounded-tarjeta border border-line bg-raised p-5"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                {pareceTelefono(n.nombre) ? (
                  <span className="dato text-ink">{n.nombre}</span>
                ) : (
                  <span className="text-sm font-medium text-ink">{n.nombre}</span>
                )}
                {n.pideReconectar && <Badge role="warn">Pide reconectar en Meta</Badge>}
              </span>
              <Button
                // Un solo primario por vista (ADR-0034): el primero de la
                // lista; el resto acompaña con secundario.
                variant={i === 0 ? 'primario' : 'secundario'}
                size="chico"
                disabled={conectando !== null}
                onClick={() => void conectarCuenta(n.cuenta)}
              >
                {conectando === n.cuenta ? 'Conectando…' : 'Conectar este número'}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {yaHay ? (
        // Más de un número se contrata con soporte (decisión de Lino, 26-11):
        // cada número suma costo de Meta y cupo del plan, y eso se conversa.
        <div className="flex flex-col gap-2 rounded-tarjeta border border-line bg-raised p-5">
          <p className="font-display font-semibold text-ink">¿Necesitas más de un número?</p>
          <p className="text-sm text-body">
            Se contrata con soporte. Escríbenos a{' '}
            <a href={CORREO_OTRO_NUMERO} className="text-action-text underline">
              {CORREO_DE_SOPORTE}
            </a>{' '}
            y lo dejamos conectado contigo.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4 rounded-tarjeta border border-line bg-raised p-5">
          <p className="font-display font-semibold text-ink">Conecta tu número de WhatsApp Business</p>
          <p className="text-sm text-body">Te llevamos a Meta para autorizarlo.</p>
          {/* La pregunta va ANTES de ir a Meta (#1405): lo que la dueña
              contesta acá es lo que Zernio abre en el Embedded Signup, y
              sin contestarlo no se sigue adelante. Elección de dos, como las
              otras del producto: grupo de Button con aria-pressed. */}
          <fieldset className="flex flex-col gap-3">
            <legend className="text-sm font-medium text-ink">¿Cómo usas hoy ese número?</legend>
            {(
              [
                {
                  valor: 'coexistencia',
                  titulo: 'Lo uso en la app WhatsApp Business del teléfono',
                  detalle:
                    'Sigues contestando desde tu teléfono y IAxTi trabaja al lado. Podemos traer tus chats anteriores.',
                },
                {
                  valor: 'api',
                  titulo: 'Es un número nuevo o solo para IAxTi',
                  detalle: 'El número no queda en la app del teléfono: se atiende desde IAxTi.',
                },
              ] as const
            ).map((opcion) => (
              // Dos tarjetas iguales y la elegida en el azul de acción: con un
              // botón con borde al lado de uno fantasma, la otra opción se leía
              // como texto suelto y no como una alternativa del mismo rango.
              <button
                key={opcion.valor}
                type="button"
                aria-pressed={modo === opcion.valor}
                aria-label={opcion.titulo}
                aria-describedby={`modo-${opcion.valor}`}
                onClick={() => setModo(opcion.valor)}
                className={`flex w-full flex-col items-start gap-1 rounded-campo border p-3 text-left transition-colors ${
                  modo === opcion.valor ? 'border-action bg-action-soft' : 'border-line bg-bg hover:bg-rest'
                }`}
              >
                <span className="text-sm font-medium text-ink">{opcion.titulo}</span>
                <span id={`modo-${opcion.valor}`} className="text-xs text-muted">{opcion.detalle}</span>
              </button>
            ))}
          </fieldset>
          <span className="flex flex-wrap gap-2">
            <Button
              variant={porConectar.length > 0 ? 'secundario' : 'primario'}
              onClick={() => void abrirMeta()}
              disabled={abriendoMeta || modo === null}
            >
              {abriendoMeta ? 'Abriendo Meta…' : porConectar.length > 0 ? 'Conectar otro número' : 'Conectar con Meta'}
            </Button>
          </span>
        </div>
      )}

      <p className="text-xs text-muted">
        ¿Algo no funciona?{' '}
        <a href={CORREO_AYUDA_CONECTAR} className="text-action-text underline">
          Escríbenos a {CORREO_DE_SOPORTE}
        </a>
      </p>
    </div>
  );
}

/**
 * «Aprender de tus chats» (#1406, ADR-0039): la tarjeta de la autorización.
 *
 * Cada estado de la lectura del historial con su texto y su acción. Lo que
 * NO hace nunca: ofrecer el botón a un número que no está en coexistencia —
 * no hay chats que leer y ofrecérselo sería prometer algo imposible.
 */
function AprenderDeLosChats({
  accountId,
  historiales,
}: {
  accountId: string;
  historiales: ReturnType<typeof useHistorialesDeChats>;
}) {
  const { porCuenta, cargar, cambiar, posponer } = historiales;
  const { dato: estado, accion, pospuesto } = porCuenta.get(accountId) ?? {};
  useEffect(() => void cargar(accountId), [accountId, cargar]);

  if (!estado) return null;
  const actual = estado.historial?.estado ?? null;
  if (pospuesto && actual === null) return null;

  /** La oferta de siempre: para quien aún no autorizó, o su espera venció. */
  const oferta = (conAhoraNo: boolean) => (
    <div className="mt-3 flex flex-wrap gap-2">
      <Button variant="secundario" size="chico" disabled={Boolean(accion)} onClick={() => void cambiar(accountId, 'autorizar')}>
        {accion === 'autorizar' ? 'Autorizando…' : 'Sí, léelos'}
      </Button>
      {conAhoraNo && (
        <Button
          variant="fantasma"
          size="chico"
          onClick={() => posponer(accountId)}
        >
          Ahora no
        </Button>
      )}
    </div>
  );

  return (
    <div className="mt-4 rounded-tarjeta border border-line bg-bg p-4">
      <p className="font-display font-semibold text-ink">Aprender de tus chats</p>
      {!estado.coexistencia ? (
        <p className="mt-1 text-sm text-body">
          Este número se conectó como número solo para IAxTi: no hay chats anteriores que leer.
        </p>
      ) : actual === null ? (
        <>
          <p className="mt-1 text-sm text-body">
            ¿Quieres que lea tus últimos 50 chats para aprender cómo atiendes? Solo lo usa tu
            asistente, borramos los datos de tus clientes antes y tú revisas lo aprendido antes de
            que lo use.
          </p>
          {oferta(true)}
        </>
      ) : actual === 'esperando' || actual === 'requested' ? (
        <>
          <p className="mt-1 text-sm text-body">
            Meta está compartiendo tu historial; puede tardar. Te avisamos.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="quitar" size="chico" disabled={Boolean(accion)} onClick={() => void cambiar(accountId, 'retirar')}>
              {accion === 'retirar' ? 'Retirando…' : 'Retirar autorización'}
            </Button>
          </div>
        </>
      ) : actual === 'listo' ? (
        <p className="mt-1 text-sm text-body">
          Lo aprendido ya está cargado:{' '}
          <a href="/ajustes/conocimiento" className="text-action-text underline">
            revisa lo aprendido
          </a>{' '}
          antes de que tu asistente lo use.
        </p>
      ) : actual === 'sin_resultados' ? (
        <p className="mt-1 text-sm text-body">No encontré preguntas que se repitan en tus chats.</p>
      ) : actual === 'already_synced' ? (
        <p className="mt-1 text-sm text-body">
          Meta ya compartió el historial de este número una vez. Para hacerlo de nuevo: en la app
          WhatsApp Business, Ajustes → Cuenta → Business Platform, desconecta y vuelve a conectar.
        </p>
      ) : actual === 'declined' ? (
        <p className="mt-1 text-sm text-body">
          Al conectar el número, en Meta no se compartió el historial. Si cambias de idea,
          desconecta y vuelve a conectar el número desde la app WhatsApp Business, y autoriza de
          nuevo.
        </p>
      ) : actual === 'refused' ? (
        <p className="mt-1 text-sm text-body">
          Meta no compartió el historial de este número. Si quieres intentarlo otra vez,
          desconecta y vuelve a conectar el número desde la app WhatsApp Business, y autoriza de
          nuevo.
        </p>
      ) : actual === 'vencido' ? (
        <>
          <p className="mt-1 text-sm text-body">
            Meta tardó más de dos días en compartir el historial y dejamos de esperar. Si quieres
            intentarlo otra vez, autoriza la lectura de nuevo.
          </p>
          {oferta(false)}
        </>
      ) : (
        <p className="mt-1 text-sm text-body">La lectura quedó en «{actual}».</p>
      )}
    </div>
  );
}


/** Cuentas de atención con diagnóstico, prueba y estado del número. */
function DetalleDeCanales({
  canales,
  historiales,
  onCambio,
  onAviso,
}: {
  canales: CanalDto[];
  historiales: ReturnType<typeof useHistorialesDeChats>;
  onCambio: () => Promise<void>;
  onAviso: (texto: string | null) => void;
}) {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const [desconectando, setDesconectando] = useState<string | null>(null);

  async function reactivar(numberId: string) {
    if (!session || !tenant) return;
    onAviso(null);
    try {
      await apiFetch(config, session, tenant, `/whatsapp/numbers/${numberId}/resume`, { method: 'POST' });
      await onCambio();
    } catch (err) {
      onAviso(mensajeDeError(err));
    }
  }

  // Desconectar ARCHIVA (#600): libera el cupo del plan y el historial se
  // queda. Apaga los envíos del negocio, y eso se nota en la cara del cliente.
  async function desconectar(accountId: string) {
    if (!session || !tenant) return;
    onAviso(null);
    setDesconectando(accountId);
    try {
      await apiFetch(config, session, tenant, `/channels/${accountId}/desconectar`, { method: 'POST' });
      await onCambio();
    } catch (err) {
      onAviso(mensajeDeError(err));
    } finally {
      setDesconectando(null);
    }
  }

  if (canales.length === 0) return null;

  return (
    <ul className={estilos.lista} aria-label="Cuentas conectadas">
      {canales.map((canal) => {
        const estado = ESTADO_CANAL[canal.state];
        return (
          <li key={canal.id} className={`${estilos.bloque} ${estilos.panel}`}>
            <div className={estilos.fila}>
              <div className={estilos.identidad}>
                {canal.kind === 'whatsapp' ? (
                  <img src="/marca/whatsapp-icon.svg" alt="" className={estilos.iconoCanal} />
                ) : canal.kind === 'webchat' ? (
                  <PanelsTopLeft className={estilos.iconoCanal} aria-hidden />
                ) : (
                  <FlaskConical className={estilos.iconoCanal} aria-hidden />
                )}
                <div className="min-w-0">
                  <h3 className={estilos.subtitulo}>{canal.name}</h3>
                  <p className={estilos.metadato}>{estado.ayuda}</p>
                </div>
              </div>
              <Badge role={estado.role} className={estilos.estado}>{estado.label}</Badge>
            </div>
            {canal.numbers.map((n) => {
              const calidad = n.quality ? CALIDAD[n.quality] : null;
              return (
                <div key={n.id} className="mt-4 rounded-campo border border-line bg-bg p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="dato text-ink">{n.displayPhone ?? n.phoneNumberId}</span>
                    {calidad && <Badge role={calidad.role}>{calidad.label}</Badge>}
                    {n.messagingLimit && <span className="dato text-muted">{n.messagingLimit}</span>}
                  </div>
                  {calidad && <p className="mt-2 text-sm text-body">{calidad.ayuda}</p>}
                  {n.businessPausedAt && (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <Badge role="warn">Envíos del negocio pausados</Badge>
                      <Button variant="secundario" size="chico" onClick={() => void reactivar(n.id)}>
                        Reactivar envíos
                      </Button>
                      <span className="text-xs text-muted">No se reactivan solos: tú decides cuándo.</span>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Aprender de los chats (#1406): solo WhatsApp, y solo si el
                número está para algo — la tarjeta consulta el estado y se
                calla sola si no aplica. */}
            {canal.kind === 'whatsapp' && canal.state === 'active' && (
              <AprenderDeLosChats accountId={canal.id} historiales={historiales} />
            )}

            <Diagnostico accountId={canal.id} />
            {canal.kind !== 'webchat' && <ProbarEnvio key={`${tenant}:${session?.access_token}:${canal.id}`} accountId={canal.id} kind={canal.kind} />}

            {/* Desconectar (#600): solo WhatsApp tiene cupo de plan. */}
            {canal.kind === 'whatsapp' && canal.state !== 'disconnected' && (
              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
                <Button variant="fantasma" size="chico" className={estilos.accionDesconexion} disabled={desconectando === canal.id} onClick={() => void desconectar(canal.id)}>
                  <Unplug size={14} aria-hidden />
                  {desconectando === canal.id ? 'Desconectando…' : 'Desconectar canal'}
                </Button>
                <span className="text-xs text-muted">Libera el cupo de tu plan. Las conversaciones se quedan.</span>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** El webchat (#46): crear el widget, encenderlo o apagarlo, y su snippet. */
function DetalleDelWebchat({
  widgets,
  onCambio,
  onAviso,
  cabecera,
}: {
  widgets: WidgetDto[];
  onCambio: () => Promise<void>;
  onAviso: (texto: string | null) => void;
  cabecera?: ReactNode;
}) {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const [dominio, setDominio] = useState('');
  const campoDominio = useRef<HTMLInputElement>(null);

  return (
    <section className={estilos.panel} aria-label="Webchat">
      <div className={estilos.bloque}>
        {cabecera ?? (
          <header className={estilos.cabeceraPanel}>
            <h2 className={estilos.titulo}><PanelsTopLeft aria-hidden /> Webchat</h2>
            <p className={estilos.apoyo}>Recibe los mensajes de tu sitio en la misma bandeja.</p>
          </header>
        )}
        <Formulario
          className={estilos.formulario}
          onSubmit={(e) => {
            e.preventDefault();
            if (!session || !tenant || !dominio.trim()) return;
            void apiFetch(config, session, tenant, '/webchat/widgets', {
              method: 'POST',
              body: JSON.stringify({ allowedDomain: dominio.trim() }),
            })
              .then(() => {
                setDominio('');
                return onCambio();
              })
              .catch((err) => onAviso(mensajeDeError(err)));
          }}
        >
          <label className={estilos.campo}>
            Dominio del sitio
            <Input ref={campoDominio} placeholder="tunegocio.cl" value={dominio}
              onChange={(e) => setDominio(e.target.value)} />
          </label>
          <Button type="submit" variant="secundario" size="chico" className={estilos.accionFormulario} disabled={!dominio.trim()}>
            Crear widget
          </Button>
        </Formulario>
        {widgets.length === 0 && (
          <EstadoVacio
            compacto
            className={estilos.vacio}
            titulo="Todavía no tienes el chat en tu sitio"
            descripcion="Lo creas con el dominio de tu sitio y pegas el código que te damos."
            pideleAIAxTi="Créame un widget de chat para el dominio de mi sitio web"
            accion={{
              etiqueta: 'Escribir el dominio',
              onClick: () => campoDominio.current?.focus(),
            }}
          />
        )}
      </div>
      {!!widgets.length && <ul className={estilos.lista} aria-label="Widgets del sitio">
        {widgets.map((w) => (
          <li key={w.id} className={estilos.bloque}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{w.name}</span>
                <span className="dato text-muted">{w.allowedDomain}</span>
              </span>
              <Badge role={w.active ? 'good' : 'neutral'}>{w.active ? 'Activo' : 'Apagado'}</Badge>
              <Button
                variant="fantasma"
                size="chico"
                onClick={() => {
                  if (!session || !tenant) return;
                  // El `catch` hace que un rechazo se vea (#588, punto 4).
                  void apiFetch(config, session, tenant, `/webchat/widgets/${w.id}/toggle`, {
                    method: 'POST',
                    body: JSON.stringify({ active: !w.active }),
                  })
                    .then(onCambio)
                    .catch((err) => onAviso(mensajeDeError(err)));
                }}
              >
                {w.active ? 'Apagar' : 'Encender'}
              </Button>
            </div>
            <div className={estilos.instalacion}>
              <p className={`${estilos.metadato} ${estilos.ayudaInstalacion}`}>
                <Code size={15} aria-hidden />
                <span>Pega este código antes de {'</body>'} en tu sitio. El historial se conserva aunque apagues el widget.</span>
              </p>
              <pre
                className={`dato ${estilos.codigo} ${estilos.codigoInstalacion}`}
                aria-label="Código de instalación del chat"
                tabIndex={0}
                onKeyDown={(evento) => {
                  if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'a') {
                    evento.preventDefault();
                    window.getSelection()?.selectAllChildren(evento.currentTarget);
                  }
                }}
              ><code>{`<script src="${typeof window !== 'undefined' ? window.location.origin : ''}/webchat.js" data-widget="${w.id}" async></script>`}</code></pre>
            </div>
          </li>
        ))}
      </ul>}
    </section>
  );
}
