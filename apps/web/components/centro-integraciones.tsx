'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight, Braces, CalendarDays, CheckCircle2, Circle, CircleAlert, CircleMinus, CreditCard,
  LayoutGrid, LockKeyhole, MessageSquare, PanelsTopLeft, Plug2, RotateCw, Search, SearchX, Webhook, type LucideIcon,
} from 'lucide-react';
import { googleCalendarClient, GoogleCalendarSdkError, type GoogleCalendarState } from '@iaxti/sdk';
import { Badge, Button, EncabezadoDePagina, EstadoVacio, Input, Skeleton, useSession } from '@iaxti/ui/react';
import { ApiError, apiFetch } from '../lib/api';
import { rutasConCandado } from '../lib/candados';
import { useArranque } from './arranque';
import { FilaDeIntegracion } from './fila-de-integracion';
import { IconoDeMarca, type ServicioDeMarca } from './icono-de-marca';
import { useSelectedTenant } from './tenant-switcher';
import { SinPermiso } from './sin-permiso';
import estilos from './centro-integraciones.module.css';

const GRUPOS = [
  { id: 'canales', nombre: 'Canales', Icono: MessageSquare },
  { id: 'operacion', nombre: 'Agenda y pagos', Icono: CalendarDays },
  { id: 'desarrollo', nombre: 'Desarrollo', Icono: Braces },
] as const;
type Grupo = typeof GRUPOS[number]['id'];
type Canal = {
  kind: string;
  state: 'active' | 'connecting' | 'degraded' | 'disconnected';
  numbers?: Array<{ quality?: string | null; businessPausedAt?: string | null; disconnectedAt?: string | null }>;
};

type Datos = {
  canales: Canal[];
  webchat: Array<{ active: boolean }>;
  calendario: Pick<GoogleCalendarState, 'configured' | 'status' | 'pushActive'>;
  pagos: Array<{ active: boolean; mode?: 'test' | 'live' }>;
  api: { tieneLlaves: boolean; tieneVigentes: boolean };
};
type Resultado<T> = { estado: 'ok'; dato: T } | { estado: 'error' | 'sin-permiso' | 'deshabilitada' };
type Lecturas = { [K in keyof Datos]?: Resultado<Datos[K]> };

type Ficha = {
  id: string;
  grupo: Grupo;
  titulo: string;
  descripcion: string;
  ruta: string;
  destino: string;
  fuente?: keyof Datos;
  modulo?: string;
  permiso?: string;
} & ({ marca: ServicioDeMarca; Icono?: never } | { Icono: LucideIcon; marca?: never });

const FICHAS: Ficha[] = [
  {
    id: 'whatsapp', grupo: 'canales', titulo: 'WhatsApp', marca: 'whatsapp',
    descripcion: 'Atiende a tus clientes desde el número del negocio.',
    ruta: '/ajustes/canales', destino: 'Canales', fuente: 'canales', modulo: 'channels',
  },
  {
    id: 'instagram', grupo: 'canales', titulo: 'Instagram', marca: 'instagram',
    descripcion: 'Reúne los mensajes directos de Instagram en tu bandeja.',
    ruta: '/ajustes/canales', destino: 'Canales', fuente: 'canales', modulo: 'channels',
  },
  {
    id: 'messenger', grupo: 'canales', titulo: 'Messenger', marca: 'messenger',
    descripcion: 'Atiende los mensajes de Facebook desde IAxTi.',
    ruta: '/ajustes/canales', destino: 'Canales', fuente: 'canales', modulo: 'channels',
  },
  {
    id: 'webchat', grupo: 'canales', titulo: 'Chat web', Icono: PanelsTopLeft,
    descripcion: 'Recibe en IAxTi las conversaciones que empiezan en tu sitio.',
    ruta: '/ajustes/canales', destino: 'Canales', fuente: 'webchat', modulo: 'webchat', permiso: 'webchat.manage',
  },
  {
    id: 'calendario', grupo: 'operacion', titulo: 'Google Calendar', marca: 'google-calendar',
    descripcion: 'Cruza tu disponibilidad con tus compromisos para ofrecer horas.',
    ruta: '/agenda', destino: 'Agenda', fuente: 'calendario',
  },
  {
    id: 'pagos', grupo: 'operacion', titulo: 'Proveedores de pago', Icono: CreditCard,
    descripcion: 'Revisa las conexiones que permiten cobrar desde el chat.',
    ruta: '/ajustes/pagos', destino: 'Pagos', fuente: 'pagos',
  },
  {
    id: 'webhooks', grupo: 'desarrollo', titulo: 'Webhooks salientes', Icono: Webhook,
    descripcion: 'Administra los avisos que tus sistemas reciben cuando cambian los datos en IAxTi.',
    ruta: '/ajustes/webhooks', destino: 'Webhooks',
  },
  {
    id: 'api', grupo: 'desarrollo', titulo: 'API de IAxTi', Icono: Braces,
    descripcion: 'Administra el acceso de tus propios sistemas a IAxTi.',
    ruta: '/ajustes/api', destino: 'API', fuente: 'api',
  },
];

const ETIQUETAS = {
  conectada: { texto: 'Conectada', tono: 'good', Icono: CheckCircle2 },
  atencion: { texto: 'Requiere atención', tono: 'warn', Icono: CircleAlert },
  disponible: { texto: 'Disponible', tono: 'neutral', Icono: Circle },
  conectando: { texto: 'Conectando', tono: 'neutral', Icono: RotateCw },
  verificando: { texto: 'Verificando', tono: 'neutral', Icono: RotateCw },
  error: { texto: 'Por verificar', tono: 'warn', Icono: CircleAlert },
  'sin-permiso': { texto: 'Sin permiso', tono: 'neutral', Icono: LockKeyhole },
  deshabilitada: { texto: 'No disponible', tono: 'neutral', Icono: CircleMinus },
  pruebas: { texto: 'Modo de prueba', tono: 'neutral', Icono: CircleAlert },
  configurada: { texto: 'Configurada', tono: 'good', Icono: CheckCircle2 },
  ajustes: { texto: 'Configuración', tono: 'neutral', Icono: Braces },
} as const;
type Estado = { id: keyof typeof ETIQUETAS; detalle: string };

function leer<T>(resultado: Resultado<T> | undefined, estado: (dato: T) => Estado): Estado {
  if (!resultado) return { id: 'verificando', detalle: 'Estamos consultando el estado de la conexión.' };
  switch (resultado.estado) {
    case 'ok': return estado(resultado.dato);
    case 'sin-permiso': return { id: 'sin-permiso', detalle: 'Tu rol no puede consultar esta conexión.' };
    case 'deshabilitada': return { id: 'deshabilitada', detalle: 'Esta conexión no está habilitada para tu negocio.' };
    case 'error': return { id: 'error', detalle: 'No pudimos consultar el estado. Puedes reintentar.' };
  }
}

function estadoCanal(cuentas: Canal[]): Estado {
  if (cuentas.length === 0) return { id: 'disponible', detalle: 'Todavía no tienes cuentas de este canal.' };
  const requiereAtencion = cuentas.some((cuenta) => cuenta.state === 'degraded' || cuenta.state === 'disconnected' ||
    cuenta.numbers?.some((numero) => !numero.disconnectedAt && (numero.quality === 'red' || numero.businessPausedAt)));
  if (requiereAtencion) return { id: 'atencion', detalle: 'Hay cuentas desconectadas o con restricciones. Revisa su estado en Canales.' };
  if (cuentas.some((cuenta) => cuenta.state === 'connecting')) return { id: 'conectando', detalle: 'Hay una conexión en curso. Revisa su avance en Canales.' };
  return { id: 'conectada', detalle: 'Hay cuentas activas en este canal.' };
}

function estadoDe(ficha: Ficha, lecturas: Lecturas, puedeLeerCanales: boolean): Estado {
  switch (ficha.fuente) {
    case 'canales':
      return leer(puedeLeerCanales ? lecturas.canales : { estado: 'sin-permiso' }, (cuentas) => {
        const cuentasDelCanal = cuentas.filter((cuenta) => cuenta.kind === ficha.id);
        if (ficha.id !== 'whatsapp' && cuentasDelCanal.length === 0) {
          return { id: 'deshabilitada', detalle: 'Esta conexión todavía no se puede configurar desde IAxTi.' };
        }
        return estadoCanal(cuentasDelCanal);
      });
    case 'webchat':
      return leer(lecturas.webchat, (widgets) => {
        if (widgets.some((widget) => widget.active)) return { id: 'conectada', detalle: 'Tienes un widget activo. Revisa su instalación en Canales.' };
        if (widgets.length) return { id: 'atencion', detalle: 'Hay widgets guardados, pero ninguno está activo.' };
        return { id: 'disponible', detalle: 'Puedes crear el chat de tu sitio desde Canales.' };
      });
    case 'calendario':
      return leer(lecturas.calendario, (calendario) => {
        if (!calendario.configured) return { id: 'deshabilitada', detalle: 'Google Calendar no está habilitado en este entorno.' };
        if (calendario.status === 'active') {
          return calendario.pushActive
            ? { id: 'conectada', detalle: 'Tu calendario está conectado y puede avisar cambios a IAxTi.' }
            : { id: 'atencion', detalle: 'El calendario está autorizado. Los avisos de cambios siguen pendientes.' };
        }
        if (calendario.status === 'reauth_required') return { id: 'atencion', detalle: 'Google pide que vuelvas a autorizar el acceso.' };
        if (calendario.status === 'revoking') return { id: 'atencion', detalle: 'Google todavía debe confirmar la revocación.' };
        return { id: 'disponible', detalle: 'Todavía no has conectado tu calendario.' };
      });
    case 'pagos':
      return leer(lecturas.pagos, (proveedores) => {
        if (proveedores.some((proveedor) => proveedor.active && proveedor.mode === 'live')) return { id: 'conectada', detalle: 'Hay al menos un proveedor de pago activo en producción.' };
        if (proveedores.some((proveedor) => proveedor.active)) return { id: 'pruebas', detalle: 'Hay un proveedor activo fuera del modo de producción.' };
        if (proveedores.length) return { id: 'atencion', detalle: 'Hay proveedores guardados, pero ninguno está activo.' };
        return { id: 'disponible', detalle: 'Todavía no tienes proveedores de pago configurados.' };
      });
    case 'api':
      return leer(lecturas.api, ({ tieneLlaves, tieneVigentes }) => {
        if (tieneVigentes) return { id: 'configurada', detalle: 'Hay llaves vigentes para tus sistemas.' };
        if (tieneLlaves) return { id: 'atencion', detalle: 'Las llaves registradas vencieron o se revocaron.' };
        return { id: 'disponible', detalle: 'Todavía no se han creado llaves de integración.' };
      });
    default:
      // Webhooks puede devolver secretos en su propia pantalla. El centro
      // enlaza su configuración sin pedir los listados técnicos.
      return { id: 'ajustes', detalle: 'Abre sus ajustes para revisar esta integración.' };
  }
}

function falloDeLectura(error: unknown): Resultado<never> {
  if (!(error instanceof ApiError || error instanceof GoogleCalendarSdkError)) return { estado: 'error' };
  if (error.code === 'MODULE_DISABLED' || error.code === 'MODULE_NOT_IN_PLAN') return { estado: 'deshabilitada' };
  return { estado: error.status === 403 ? 'sin-permiso' : 'error' };
}

function Catalogo({ fichas, candados, puedeLeerCanales }: {
  fichas: Ficha[];
  candados: Set<string>;
  puedeLeerCanales: boolean;
}) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [grupo, setGrupo] = useState<Grupo | 'todas'>('todas');
  const [busqueda, setBusqueda] = useState('');
  const token = session?.access_token;
  const alcance = useMemo(() => token ? Symbol() : null, [token]);
  const [respuesta, setRespuesta] = useState<{ alcance: symbol | null; lecturas: Lecturas } | null>(null);
  const lecturas = respuesta?.alcance === alcance ? respuesta.lecturas : {};
  const [intento, setIntento] = useState(0);
  const canales = puedeLeerCanales && fichas.some((f) => f.fuente === 'canales');
  const webchat = fichas.some((f) => f.fuente === 'webchat');
  const calendario = fichas.some((f) => f.fuente === 'calendario');
  const pagos = fichas.some((f) => f.fuente === 'pagos');
  const api = fichas.some((f) => f.fuente === 'api');

  useEffect(() => {
    if (!session || !tenant) return;
    const controller = new AbortController();
    const opcion = { signal: controller.signal };
    function completar<K extends keyof Datos>(fuente: K, lectura: Promise<Datos[K]>) {
      void lectura.then(
        (dato) => guardar({ estado: 'ok', dato }),
        (error: unknown) => guardar(falloDeLectura(error)),
      );
      function guardar(resultado: Resultado<Datos[K]>) {
        if (!controller.signal.aborted) setRespuesta((anterior) => ({
          alcance, lecturas: { ...(anterior?.alcance === alcance ? anterior.lecturas : {}), [fuente]: resultado },
        }));
      }
    }
    if (canales) completar('canales', apiFetch<Datos['canales']>(config, session, tenant, '/channels', opcion)
      .then((cuentas) => cuentas.map(({ kind, state, numbers }) => ({
        kind, state, numbers: numbers?.map(({ quality, businessPausedAt, disconnectedAt }) => ({ quality, businessPausedAt, disconnectedAt })),
      }))));
    if (webchat) completar('webchat', apiFetch<Datos['webchat']>(config, session, tenant, '/webchat/widgets', opcion)
      .then((widgets) => widgets.map(({ active }) => ({ active }))));
    if (calendario) completar('calendario', googleCalendarClient({ apiUrl: config.apiUrl, token: session.access_token, tenantId: tenant }).state()
      .then(({ configured, status, pushActive }) => ({ configured, status, pushActive })));
    if (pagos) completar('pagos', apiFetch<Datos['pagos']>(config, session, tenant, '/payments/providers', opcion)
      .then((proveedores) => proveedores.map(({ active, mode }) => ({ active, mode }))));
    if (api) completar('api', apiFetch<Array<{ expiresAt: string | null; revokedAt: string | null }>>(config, session, tenant, '/apikeys', opcion)
      .then((llaves) => ({
        tieneLlaves: llaves.length > 0,
        tieneVigentes: llaves.some(({ expiresAt, revokedAt }) => !revokedAt && (!expiresAt || Date.parse(expiresAt) > Date.now())),
      })));
    return () => controller.abort();
  }, [config, session, tenant, alcance, canales, webchat, calendario, pagos, api, intento]);

  const conEstado = fichas.map((ficha) => ({ ficha, estado: estadoDe(ficha, lecturas, puedeLeerCanales) }));
  const grupos = GRUPOS.filter(({ id }) => fichas.some((ficha) => ficha.grupo === id));
  const grupoVisible = grupos.some(({ id }) => id === grupo) ? grupo : 'todas';
  const normalizar = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const consulta = normalizar(busqueda.trim());
  const visibles = conEstado.filter(({ ficha }) =>
    (grupoVisible === 'todas' || ficha.grupo === grupoVisible) &&
    normalizar(`${ficha.titulo} ${ficha.descripcion}`).includes(consulta));
  const huboError = conEstado.some(({ estado }) => estado.id === 'error');
  const verificando = conEstado.some(({ estado }) => estado.id === 'verificando');
  return (
    <>
      <div className={estilos.herramientas}>
        <div className={estilos.buscador}>
          <Search size={15} aria-hidden="true" />
          <Input type="search" aria-label="Buscar integraciones y herramientas" placeholder="Buscar integraciones y herramientas"
            value={busqueda} onChange={(evento) => setBusqueda(evento.target.value)} />
        </div>
        {grupos.length > 1 && (
          <fieldset className={estilos.filtros}>
            <legend className="sr-only">Filtrar por categoría</legend>
            <Button variant="fantasma" size="chico" className={estilos.filtro} aria-pressed={grupoVisible === 'todas'} onClick={() => setGrupo('todas')}>
              <LayoutGrid size={15} strokeWidth={1.65} aria-hidden="true" /> Todas
            </Button>
            {grupos.map(({ id, nombre, Icono }) => (
              <Button key={id} variant="fantasma" size="chico" className={estilos.filtro} aria-pressed={grupoVisible === id} onClick={() => setGrupo(id)}>
                <Icono size={15} strokeWidth={1.65} aria-hidden="true" /> {nombre}
              </Button>
            ))}
          </fieldset>
        )}
      </div>
      {(huboError || intento > 0) && (
        <div className={estilos.aviso}>
          <p role="status">
            {verificando ? <RotateCw aria-hidden="true" /> : huboError ? <CircleAlert aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
            {verificando ? 'Estamos verificando las conexiones.' : huboError ? 'Algunos estados siguen sin verificar.' : 'Terminamos de consultar las conexiones.'}
          </p>
          <Button variant="fantasma" size="chico" className={estilos.reintentar} aria-disabled={verificando} onClick={() => {
            if (verificando) return;
            setRespuesta(null);
            setIntento((anterior) => anterior + 1);
          }}><RotateCw size={15} strokeWidth={1.65} aria-hidden="true" /> Reintentar estados</Button>
        </div>
      )}
      {visibles.length === 0 && <p className={estilos.sinResultados} role="status">
        <SearchX size={16} aria-hidden="true" /> No hay integraciones que coincidan con la búsqueda.
      </p>}
      {grupos.filter(({ id }) => visibles.some(({ ficha }) => ficha.grupo === id)).map(({ id, nombre, Icono: IconoGrupo }) => (
        <section key={id} aria-labelledby={`integraciones-${id}`} className={estilos.grupo}>
          <h2 id={`integraciones-${id}`} className={estilos.grupoTitulo}>
            <IconoGrupo size={15} strokeWidth={1.65} aria-hidden="true" /> {nombre}
          </h2>
          <ul className={estilos.lista}>
            {visibles.filter(({ ficha }) => ficha.grupo === id).map(({ ficha, estado }) => {
              const { Icono } = ficha;
              const etiqueta = ETIQUETAS[estado.id];
              const IconoEstado = etiqueta.Icono;
              return (
                <FilaDeIntegracion
                  key={ficha.id}
                  icono={ficha.marca ? <IconoDeMarca servicio={ficha.marca} />
                    : Icono && <Icono width={20} height={20} strokeWidth={1.65} aria-hidden="true" />}
                  titulo={ficha.titulo}
                  estados={<>
                    <Badge role={etiqueta.tono} className={estilos.estado}>
                      <IconoEstado size={12} strokeWidth={1.7} aria-hidden="true" /> {etiqueta.texto}
                    </Badge>
                    {candados.has(ficha.ruta) && <Badge role="neutral" className={estilos.estado}>
                      <LockKeyhole size={12} strokeWidth={1.7} aria-hidden="true" /> Solo lectura
                    </Badge>}
                  </>}
                  descripcion={<>
                    <p>{ficha.descripcion}</p>
                    <p>{estado.detalle}</p>
                  </>}
                  accion={estado.id !== 'sin-permiso' && (
                    <Link prefetch={false} href={ficha.ruta} aria-label={`Abrir ${ficha.destino}: ${ficha.titulo}`} className={estilos.abrir}>
                      Abrir <ArrowRight size={14} strokeWidth={1.65} aria-hidden="true" />
                    </Link>
                  )}
                />
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

export function CentroIntegraciones() {
  const { arranque, error, recargar } = useArranque();
  const { session } = useSession();
  const tenant = useSelectedTenant();
  const permisos = arranque?.permisos;
  const modulos = arranque?.modulos ?? [];
  const rutas = new Set(modulos.flatMap((modulo) => modulo.nav.filter((destino) =>
    destino.permission && permisos?.includes(destino.permission)).map((destino) => destino.path)));
  const habilitados = new Set(modulos.map((modulo) => modulo.id));
  const fichas = FICHAS.filter((ficha) => rutas.has(ficha.ruta)
    && (!ficha.modulo || habilitados.has(ficha.modulo))
    && (!ficha.permiso || permisos?.includes(ficha.permiso)));
  const plan = arranque?.acceso;
  const candados = rutasConCandado(modulos, plan?.estado === 'ok' ? plan.dato : []);
  const puedeLeerCanales = Boolean(permisos?.includes('channels.read'));

  return (
    <div className={estilos.panel}>
      <div className={estilos.titulo}>
        <Plug2 size={19} strokeWidth={1.65} aria-hidden="true" />
        <EncabezadoDePagina titulo="Integraciones" apoyo="Revisa tus conexiones por canal, agenda, pagos o herramientas de desarrollo." className={estilos.cabecera} />
      </div>
      {!tenant || !session ? (
        <EstadoVacio compacto className={estilos.vacio} titulo="Elige un negocio" descripcion="Selecciona un negocio en la barra lateral para ver sus conexiones."
          accion={{ etiqueta: 'Ir al inicio', href: '/' }} />
      ) : error || (arranque && !permisos) ? (
        <EstadoVacio compacto className={estilos.vacio} titulo="No pudimos verificar tus accesos" descripcion="Vuelve a cargar los permisos del negocio para ver las conexiones que puedes revisar."
          accion={{ etiqueta: 'Reintentar', onClick: recargar }} />
      ) : !arranque ? (
        <div role="status" aria-label="Cargando integraciones" className={estilos.lista}>
          <Skeleton className="h-16" /><Skeleton className="h-16" />
        </div>
      ) : !permisos?.includes('tenant.read') ? (
        <SinPermiso que="El centro de integraciones" />
      ) : fichas.length === 0 ? (
        <EstadoVacio compacto className={estilos.vacio} titulo="No hay integraciones disponibles para tu rol" descripcion="Si necesitas revisar una conexión, pídele acceso a quien administra el negocio."
          accion={{ etiqueta: 'Ir al inicio', href: '/' }} />
      ) : (
        <Catalogo key={JSON.stringify([tenant, fichas.map((ficha) => ficha.id), puedeLeerCanales])}
          fichas={fichas} candados={candados} puedeLeerCanales={puedeLeerCanales} />
      )}
    </div>
  );
}
