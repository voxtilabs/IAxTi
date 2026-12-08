'use client';

import { useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import {
  CheckCircle2, CircleAlert, CircleHelp, CircleMinus, Code, FlaskConical, MessageSquare,
  PanelsTopLeft, Plug, Power, RotateCw, Send, Unplug, type LucideIcon,
} from 'lucide-react';
import { AvisoResultado, Badge, Button, EncabezadoDePagina, EstadoVacio, Formulario, Input, Skeleton, nombreCanal, useSession } from '@iaxti/ui/react';
import type { BadgeRole } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, avisoDe, type Aviso } from '../lib/api';
import { ConectarCanalesMeta } from './conectar-canales-meta';
import { IconoDeMarca } from './icono-de-marca';
import { AvisoDeCarga } from './aviso-de-carga';
import { useCarga } from './use-carga';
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

/** Un emisor del proyecto de la llave de este canal (#600). */
interface EmisorDto {
  id: string;
  name: string | null;
  channels: string[];
  /** Si tiene ESTE canal encendido. El que no, no se puede elegir. */
  sirve: boolean;
  /** El que la cuenta usa hoy. */
  actual: boolean;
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

function IconoCanal({ canal }: { canal: string }) {
  if (canal === 'whatsapp' || canal === 'instagram' || canal === 'messenger') {
    return <IconoDeMarca servicio={canal} className={estilos.iconoCanal} />;
  }

  const Icono = canal === 'webchat' ? PanelsTopLeft : canal === 'simulador' ? FlaskConical : Plug;
  return <Icono aria-hidden="true" className={estilos.iconoCanal} />;
}

function ErrorDeOperacion({ aviso }: { aviso: Aviso }) {
  return (
    <AvisoResultado tono="error" persistente>
      {aviso.texto}
      {aviso.rastro && <span className="dato mt-1 block">{aviso.rastro}</span>}
    </AvisoResultado>
  );
}

const ESTADO_CANAL: Record<CanalDto['state'], { label: string; role: BadgeRole; ayuda: string; Icono: LucideIcon }> = {
  connecting: { label: 'Conectando', role: 'neutral', ayuda: 'Terminando la conexión con el proveedor.', Icono: RotateCw },
  active: { label: 'Activo', role: 'good', ayuda: 'Recibiendo y enviando con normalidad.', Icono: CheckCircle2 },
  degraded: { label: 'Degradado', role: 'warn', ayuda: 'Funciona con restricciones: revisa la calidad del número.', Icono: CircleAlert },
  disconnected: { label: 'Desconectado', role: 'bad', ayuda: 'Sin conexión: los mensajes no entran ni salen.', Icono: CircleMinus },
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
  const titulo = useId();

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
      setDetalle((err as Error).message);
    }
  }

  return (
    <section className={`${estilos.panel} ${estilos.bloque}`} aria-labelledby={titulo} aria-busy={estado === 'enviando'}>
      <header className={estilos.cabeceraPanel}>
        <h2 id={titulo} className={estilos.titulo}><FlaskConical aria-hidden="true" /> Probar sin número real</h2>
        <p className={estilos.apoyo}>
          Simula un mensaje entrante. Entra por el mismo camino que un WhatsApp de verdad —la misma
          cola, el mismo copiloto— así que sirve para ver cómo responde el asistente antes de
          conectar un número.
        </p>
      </header>

      <Formulario onSubmit={enviar} className={`${estilos.formulario} ${estilos.simulador}`}>
        <label className={estilos.campo}>
          Desde qué teléfono
          <Input
            required
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            className="dato"
          />
        </label>
        <label className={estilos.campo}>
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
  const [error, setError] = useState<Aviso | null>(null);

  const mirar = async () => {
    if (!session || !tenant || mirando) return;
    setMirando(true);
    setError(null);
    try {
      setDatos(
        await apiFetch<DiagnosticoDto>(config, session, tenant, `/channels/${accountId}/diagnostico`),
      );
    } catch (e) {
      setDatos(null);
      setError(avisoDe(e));
    } finally {
      setMirando(false);
    }
  };

  return (
    <>
      <Button
        variant="fantasma"
        size="chico"
        className={estilos.diagnostico}
        aria-busy={mirando}
        onClick={() => void mirar()}
        disabled={mirando}
      >
        <CircleHelp size={15} aria-hidden="true" />
        {mirando ? 'Revisando…' : datos ? 'Revisar de nuevo' : '¿Por qué no llegan los mensajes?'}
      </Button>
      {error && <ErrorDeOperacion aviso={error} />}
      {datos && (
        <ul className={estilos.lista}>
          {datos.pasos.map((paso) => {
            const tono = TONO_DEL_PASO[paso.estado];
            return (
              <li key={paso.id} className={estilos.interior}>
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
    </>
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
  const titulo = useId();

  const probar = async () => {
    if (!session || !tenant || !telefono.trim() || probando) return;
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
    <div className={`${estilos.interior} ${estilos.prueba}`} role="group" aria-labelledby={titulo} aria-busy={probando}>
      <h4 id={titulo} className={estilos.subtitulo}><Send aria-hidden="true" /> Probar el envío</h4>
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
      {error && <ErrorDeOperacion aviso={error} />}
      {resultado && (
        <div className="mt-3" role="status">
          <p className="flex flex-wrap items-center gap-2">
            <Badge role={resultado.ok ? 'good' : 'bad'}>{resultado.ok ? 'Salió' : 'No salió'}</Badge>
            {resultado.motivo && <span className="dato text-muted">{resultado.motivo}</span>}
          </p>
          <p className="mt-2 text-sm text-body">{resultado.mensaje}</p>
          {resultado.detalle && (
            <details className="mt-2 text-sm">
              <summary className="w-fit cursor-pointer text-action-text">Ver el detalle técnico</summary>
              <pre className={`dato mt-2 ${estilos.codigo}`}>{resultado.detalle}</pre>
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

/**
 * Reapuntar el canal a otro emisor, y desconectarlo (#600).
 *
 * De dónde sale: cambiar la llave de Zavu de un canal conectado —de prueba a
 * producción— puede dejar el `senderId` guardado apuntando a un emisor que en
 * el proyecto de la llave nueva **no existe**. Desde #591 el diagnóstico lo
 * dice, pero decirlo no era arreglarlo: no había ninguna ruta para reapuntar ni
 * para desconectar, y el único camino era entrar a la base a mano. Para algo que
 * un ADMIN tiene que poder hacer en su pantalla.
 *
 * Los emisores se piden **a pedido** y no al cargar la pantalla: es una llamada
 * al proveedor, y la pregunta se hace cuando algo hay que cambiar, no en cada
 * visita.
 *
 * Los que no sirven se MUESTRAN, deshabilitados y con el motivo. Filtrarlos
 * dejaría una lista vacía sin explicación —«no hay emisores»— cuando lo que pasa
 * es que existen y les falta este canal encendido en Zavu, que se arregla allá y
 * no acá.
 */
function CambiarEmisor({
  accountId,
  kind,
  accionDesconexion,
  onListo,
  onError,
}: {
  accountId: string;
  kind: string;
  accionDesconexion?: ReactNode;
  onListo: () => void;
  onError: (aviso: Aviso | null) => void;
}) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [emisores, setEmisores] = useState<EmisorDto[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [cambiando, setCambiando] = useState<string | null>(null);
  const sinEmisores = emisores?.length === 0;

  const pedirEmisores = async () => {
    if (!session || !tenant || cargando || cambiando !== null) return;
    setCargando(true);
    onError(null);
    try {
      setEmisores(
        await apiFetch<EmisorDto[]>(config, session, tenant, `/channels/${accountId}/emisores`),
      );
    } catch (e) {
      onError(avisoDe(e));
    } finally {
      setCargando(false);
    }
  };

  const cambiar = async (senderId: string) => {
    if (!session || !tenant || cargando || cambiando !== null) return;
    setCambiando(senderId);
    onError(null);
    try {
      await apiFetch(config, session, tenant, `/channels/${accountId}/emisor`, {
        method: 'POST',
        body: JSON.stringify({ senderId }),
      });
      setEmisores(null);
      onListo();
    } catch (e) {
      onError(avisoDe(e));
    } finally {
      setCambiando(null);
    }
  };

  return (
    <div className={estilos.lista} aria-busy={cargando || cambiando !== null}>
      {/* Con cero emisores este botón decía lo MISMO que la acción del panel
          de abajo, y dos controles con el mismo nombre en una vista son
          ambiguos —para un lector de pantalla y para el e2e estricto—. Ahí la
          acción la ofrece el panel, que además explica qué es un emisor. */}
      {(!sinEmisores || accionDesconexion) && <div className={estilos.acciones}>
        {!sinEmisores && (
          <Button variant="secundario" size="chico" onClick={() => void pedirEmisores()} disabled={cargando || cambiando !== null}>
            {cargando ? 'Preguntando al proveedor…' : emisores ? 'Pedir la lista de nuevo' : 'Cambiar el emisor'}
          </Button>
        )}
        {accionDesconexion}
      </div>}
      {sinEmisores && (
        // Era un párrafo que decía dónde se conectan y dejaba a la persona
        // sin saber qué sigue acá (#588). El emisor es el número de WhatsApp:
        // sin él, el canal no existe.
        <EstadoVacio
          compacto
          className={estilos.vacio}
          titulo="Este proyecto no tiene ningún número conectado"
          descripcion="El emisor es el número de WhatsApp con el que tu negocio contesta. Se conecta en Zavu aceptando la invitación, y al volver acá aparece en esta lista para elegirlo."
          accion={{ etiqueta: 'Pedir la lista de nuevo', onClick: () => void pedirEmisores() }}
        />
      )}
      {emisores !== null && emisores.length > 0 && (
        <ul className={estilos.lista}>
          {emisores.map((e) => (
            <li key={e.id} className={`${estilos.fila} ${estilos.interior}`}>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{e.name ?? 'Sin nombre'}</span>
                <span className="dato text-muted">{e.id}</span>
              </span>
              {e.actual && <Badge role="good">El de ahora</Badge>}
              {!e.sirve && <Badge role="neutral">Sin {kind}</Badge>}
              {!e.actual && e.sirve && (
                <Button
                  variant="secundario"
                  size="chico"
                  disabled={cargando || cambiando !== null}
                  onClick={() => void cambiar(e.id)}
                >
                  {cambiando === e.id ? 'Cambiando…' : 'Apuntar acá'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {emisores?.some((e) => !e.sirve) && (
        <p className={estilos.metadato}>
          Los marcados «Sin {kind}» existen en el proyecto pero no tienen ese canal encendido. Eso se
          activa en Zavu; acá no se puede forzar, porque un emisor sin el canal no manda nada.
        </p>
      )}
    </div>
  );
}

function CanalConectado({ canal, recargar }: { canal: CanalDto; recargar: () => void }) {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const titulo = useId();
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [desconectando, setDesconectando] = useState(false);
  const [reactivando, setReactivando] = useState<string | null>(null);
  const estado = ESTADO_CANAL[canal.state];
  const IconoEstado = estado.Icono;

  async function reactivar(numberId: string) {
    if (!session || !tenant || reactivando !== null) return;
    setAviso(null);
    setReactivando(numberId);
    try {
      await apiFetch(config, session, tenant, `/whatsapp/numbers/${numberId}/resume`, { method: 'POST' });
      recargar();
    } catch (err) {
      setAviso(avisoDe(err));
    } finally {
      setReactivando(null);
    }
  }

  async function desconectar() {
    if (!session || !tenant || desconectando) return;
    setAviso(null);
    setDesconectando(true);
    try {
      await apiFetch(config, session, tenant, `/channels/${canal.id}/desconectar`, { method: 'POST' });
      recargar();
    } catch (err) {
      setAviso(avisoDe(err));
    } finally {
      setDesconectando(false);
    }
  }

  return (
    <li className={estilos.elementoCuenta}>
      <div className={`${estilos.bloque} ${estilos.cuenta}`} role="group" aria-labelledby={titulo}>
        <div className={estilos.cabeceraCuenta}>
          <IconoCanal canal={canal.kind} />
          <h3 id={titulo} className={estilos.subtitulo}>{canal.name}</h3>
          <Badge role={estado.role} className={estilos.estado}>
            <IconoEstado size={12} strokeWidth={1.7} aria-hidden="true" /> {estado.label}
          </Badge>
          <p className={estilos.metadato}>{nombreCanal(canal.kind)} <span aria-hidden="true">·</span> {estado.ayuda}</p>
        </div>

        <Diagnostico accountId={canal.id} />
        {canal.numbers.map((n) => {
          const calidad = n.quality ? CALIDAD[n.quality] : null;
          return (
            <div key={n.id} className={estilos.interior}>
              <div className={estilos.fila}>
                <span className="dato text-ink">{n.displayPhone ?? n.phoneNumberId}</span>
                {calidad && <Badge role={calidad.role}>{calidad.label}</Badge>}
                {n.messagingLimit && <span className="dato text-muted">{n.messagingLimit}</span>}
              </div>
              {calidad && <p className={`mt-1 ${estilos.textoPrueba}`}>{calidad.ayuda}</p>}
              {n.businessPausedAt && (
                <div className={`mt-2 ${estilos.acciones}`}>
                  <Badge role="warn">Envíos del negocio pausados</Badge>
                  <Button variant="secundario" size="chico" disabled={reactivando !== null} onClick={() => void reactivar(n.id)}>
                    {reactivando === n.id ? 'Reactivando…' : 'Reactivar envíos'}
                  </Button>
                  <span className={estilos.metadato}>No se reactivan solos: tú decides cuándo.</span>
                </div>
              )}
            </div>
          );
        })}

        {canal.kind !== 'webchat' && (canal.kind !== 'simulador' || config.env !== 'production') && (
          <ProbarEnvio accountId={canal.id} kind={canal.kind} />
        )}

        {canal.kind === 'whatsapp' && (
          <CambiarEmisor
            accountId={canal.id}
            kind={canal.kind}
            onListo={recargar}
            onError={setAviso}
            accionDesconexion={canal.state !== 'disconnected' ? <>
              <Button variant="fantasma" size="chico" className={estilos.accionDesconexion} disabled={desconectando} onClick={() => void desconectar()}>
                <Unplug size={14} aria-hidden="true" />
                {desconectando ? 'Desconectando…' : 'Desconectar canal'}
              </Button>
              <span className={estilos.metadato}>Libera el cupo de tu plan. Las conversaciones se quedan.</span>
            </> : undefined}
          />
        )}
        {aviso && <ErrorDeOperacion aviso={aviso} />}
      </div>
    </li>
  );
}

type Lectura<T> = ReturnType<typeof useCarga<T>>;

function ConfigurarWebchat({ lectura, onCreado }: { lectura: Lectura<WidgetDto[]>; onCreado: () => void }) {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const { carga, recargando, reintentar, reemplazar } = lectura;
  const [dominio, setDominio] = useState('');
  const [aviso, setAviso] = useState<{ widgetId: string | null; error: Aviso } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const enCurso = useRef(false);
  const campoDominio = useRef<HTMLInputElement>(null);
  const titulo = useId();
  const widgets = carga.estado === 'ok' ? carga.dato : null;
  const esperando = guardando || recargando;

  async function crear(e: FormEvent) {
    e.preventDefault();
    if (!session || !tenant || !widgets || !dominio.trim() || esperando || enCurso.current) return;
    enCurso.current = true;
    setAviso(null);
    setGuardando(true);
    try {
      const widget = await apiFetch<WidgetDto>(config, session, tenant, '/webchat/widgets', {
        method: 'POST',
        body: JSON.stringify({ allowedDomain: dominio.trim() }),
      });
      setDominio((actual) => actual === dominio ? '' : actual);
      reemplazar([...widgets, widget]);
      onCreado();
    } catch (err) {
      setAviso({ widgetId: null, error: avisoDe(err) });
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  }

  async function alternar(widget: WidgetDto) {
    if (!session || !tenant || !widgets || esperando || enCurso.current) return;
    enCurso.current = true;
    setAviso(null);
    setGuardando(true);
    try {
      const actualizado = await apiFetch<WidgetDto>(config, session, tenant, `/webchat/widgets/${widget.id}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ active: !widget.active }),
      });
      reemplazar(widgets.map((actual) => actual.id === widget.id ? actualizado : actual));
    } catch (err) {
      setAviso({ widgetId: widget.id, error: avisoDe(err) });
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  }

  return (
    <section className={`${estilos.panel} ${estilos.webchat}`} aria-labelledby={titulo} aria-busy={esperando}>
      <div className={estilos.bloque}>
        <header className={estilos.cabeceraPanel}>
          <h2 id={titulo} className={estilos.titulo}><PanelsTopLeft aria-hidden="true" /> Webchat</h2>
          <p className={estilos.apoyo}>Recibe los mensajes de tu sitio en la misma bandeja.</p>
        </header>
        <AvisoDeCarga carga={carga} onReintentar={reintentar} sinPermiso="Necesitas permiso para administrar el chat del sitio." />
        {(carga.estado === 'nada-que-pedir' || carga.estado === 'cargando') && (
          <Skeleton className="h-14 w-full" role="status" aria-label="Cargando chat del sitio" />
        )}
        {widgets && (
          <Formulario className={estilos.formulario} onSubmit={crear}>
            <label className={estilos.campo}>
              Dominio del sitio
              <Input
                ref={campoDominio}
                placeholder="tunegocio.cl"
                value={dominio}
                onChange={(e) => setDominio(e.target.value)}
              />
            </label>
            <Button type="submit" variant="secundario" className={estilos.accionFormulario} disabled={!dominio.trim() || esperando}>Crear widget</Button>
          </Formulario>
        )}
        {aviso?.widgetId === null && <ErrorDeOperacion aviso={aviso.error} />}
      </div>
      {widgets?.length === 0 && (
        <div className={estilos.bloque}>
          <EstadoVacio
            compacto
            className={estilos.vacio}
            titulo="Todavía no tienes el chat en tu sitio"
            descripcion="Un widget es el chat que vive en tu página web: el visitante escribe desde ahí y la conversación entra a tu bandeja como cualquier otra. Crea uno con el dominio de tu sitio y pega el código que te damos."
            pideleAIAxTi="Créame un widget de chat para el dominio de mi sitio web"
            accion={{ etiqueta: 'Crear el primero', onClick: () => campoDominio.current?.focus() }}
          />
        </div>
      )}
      {!!widgets?.length && (
        <ul className={estilos.lista} aria-label="Widgets del sitio">
          {widgets.map((widget) => {
            const origen = typeof window !== 'undefined' ? window.location.origin : '';
            const nombre = `${titulo}-${widget.id}`;
            return (
              <li key={widget.id}>
                <div className={estilos.bloque} role="group" aria-labelledby={`${nombre} ${nombre}-dominio`}>
                  <div className={`${estilos.fila} ${estilos.cabeceraWidget}`}>
                    <div className={estilos.identidad}>
                      <IconoCanal canal="webchat" />
                      <div className="min-w-0">
                        <h3 id={nombre} className={estilos.subtitulo}>{widget.name}</h3>
                        <span id={`${nombre}-dominio`} className={`dato ${estilos.metadato}`}>{widget.allowedDomain}</span>
                      </div>
                    </div>
                    <div className={`${estilos.acciones} ${estilos.accionesWidget}`}>
                      <Button variant="fantasma" size="chico" disabled={esperando} onClick={() => void alternar(widget)}>
                        <Power size={14} aria-hidden="true" />
                        {widget.active ? 'Apagar' : 'Encender'}
                      </Button>
                      <Badge role={widget.active ? 'good' : 'neutral'} className={estilos.estado}>
                        {widget.active ? <CheckCircle2 size={12} strokeWidth={1.7} aria-hidden="true" /> : <CircleMinus size={12} strokeWidth={1.7} aria-hidden="true" />}
                        {widget.active ? 'Activo' : 'Apagado'}
                      </Badge>
                    </div>
                  </div>
                  {aviso?.widgetId === widget.id && <ErrorDeOperacion aviso={aviso.error} />}
                  <div className={estilos.instalacion}>
                    <p className={`${estilos.metadato} ${estilos.ayudaInstalacion}`}>
                      <Code size={15} aria-hidden="true" />
                      <span>Pega este código antes de {'</body>'} en tu sitio. El historial se conserva aunque apagues el widget.</span>
                    </p>
                    <pre
                      tabIndex={0}
                      aria-label="Código de instalación del chat"
                      className={`dato ${estilos.codigo} ${estilos.codigoInstalacion}`}
                      onKeyDown={(evento) => {
                        if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'a') {
                          evento.preventDefault();
                          window.getSelection()?.selectAllChildren(evento.currentTarget);
                        }
                      }}
                    >
                      <code>{`<script src="${origen}/webchat.js" data-widget="${widget.id}" async></script>`}</code>
                    </pre>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function Canales() {
  const { session } = useSession();
  const tenant = useSelectedTenant();
  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;
  if (!session) return <p className="text-muted">Inicia sesión para revisar los canales.</p>;
  return <CanalesDelNegocio key={`${tenant}:${session.access_token}`} />;
}

function CanalesDelNegocio() {
  const { config } = useSession();
  const { carga, recargando, reintentar } = useCarga<CanalDto[]>('/channels');
  const lecturaWidget = useCarga<WidgetDto[]>('/webchat/widgets');
  const titulo = useId();
  const canales = carga.estado === 'ok' ? carga.dato : null;
  const puedeGestionarWidgets = lecturaWidget.carga.estado === 'ok';
  const filasDeLaDerecha = (config.env === 'production' ? 2 : 3) + Number(puedeGestionarWidgets);
  const filas = Math.max(canales?.length ?? 0, filasDeLaDerecha);

  return (
    <div className={estilos.vista}>
      <EncabezadoDePagina
        className={estilos.encabezado}
        titulo="Tus canales conectados"
        apoyo="Revisa el estado de tus canales y configura el chat que recibe mensajes de tu sitio."
      />

      <div className={estilos.columnas} data-gestiona-widgets={puedeGestionarWidgets} style={{ '--filas-canales': filas } as CSSProperties}>
        <div className={estilos.columna}>
          <section className={`${estilos.panel} ${estilos.cuentas}`} aria-labelledby={titulo} aria-busy={recargando}>
            <h2 id={titulo} className={`${estilos.titulo} ${estilos.rotuloColumna}`}><MessageSquare aria-hidden="true" /> Canales de atención</h2>
            {canales?.length ? (
              <ul className={estilos.listaCuentas} aria-label="Canales conectados">
                {canales.map((canal) => <CanalConectado key={canal.id} canal={canal} recargar={reintentar} />)}
              </ul>
            ) : (
              <div className={estilos.bloque}>
                <AvisoDeCarga carga={carga} onReintentar={reintentar} sinPermiso="Necesitas permiso para ver los canales del negocio." />
                {(carga.estado === 'nada-que-pedir' || carga.estado === 'cargando') && (
                  <div className={estilos.lista} role="status" aria-label="Cargando canales">
                    <Skeleton className="h-20 w-full" />
                    <Skeleton className="h-20 w-full" />
                  </div>
                )}
                {canales && (
                  <EstadoVacio
                    compacto
                    className={estilos.vacio}
                    titulo="Todavía no hay canales"
                    descripcion="Al conectar tu número de WhatsApp aparecerá aquí con su estado y la calidad que Meta le asigna. La puesta en marcha te va guiando paso a paso."
                    accion={{ etiqueta: 'Ir a la puesta en marcha', href: '/' }}
                    pideleAIAxTi="Quiero conectar mi WhatsApp, ¿qué necesito?"
                  />
                )}
              </div>
            )}
          </section>
        </div>

        <div className={estilos.columna}>
          <ConectarCanalesMeta onConectado={reintentar} />
          <ConfigurarWebchat lectura={lecturaWidget} onCreado={reintentar} />
          <ProbarSinNumero />
        </div>
      </div>
    </div>
  );
}
