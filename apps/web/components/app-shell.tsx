'use client';

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type Ref } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AvisoResultado, MarcaJelly, ModeToggle, RequireSession, SessionProvider, Sidebar, SidebarContent,
  SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarRail, SidebarSeparator, SidebarTrigger,
  useSession, useSidebar, type PublicConfig,
} from '@iaxti/ui/react';
import {
  BookOpen, Bot, Braces, Building2, CalendarDays, ChartColumnIncreasing, Columns3, ContactRound, CreditCard,
  FileText, Home, IdCard, Inbox, KeyRound, ListChecks, Lock, Megaphone, MessageSquare, Plug, Puzzle,
  ScrollText, Settings, SlidersHorizontal, Tag, Users, Webhook, Workflow, type LucideIcon,
} from 'lucide-react';
import { AgenteGeneral } from './agente-general';
import { ProveedorAgente } from './agente/estado';
import { ProveedorDeArranque, useArranque, usePieza } from './arranque';
import { Campana } from './campana';
import { ConfiguracionNegocio } from './configuracion-negocio';
import { ContextoConfiguracion, useConfiguracion } from './configuracion-contexto';
import { ContenidoConfiguracion, esRutaDeConfiguracion } from './contenido-configuracion';
import { MenuPerfil } from './menu-perfil';
import { PaletaComandos } from './paleta-comandos';
import { PestanasAjustes } from './pestanas-ajustes';
import { SinPermiso } from './sin-permiso';
import { SoporteAviso } from './soporte-aviso';
import {
  ProveedorDeNegocios, TenantSwitcher, useNegocios, useSelectedTenant, type EstadoNegocios,
} from './tenant-switcher';
import { rutasConCandado } from '../lib/candados';
import { destinosQuePuedeAbrir, destinoQueCubre, INTEGRACIONES_NAV, puedeAbrirLaRuta, queBarraMostrar, type NavItem } from '../lib/nav';

export type { NavItem } from '../lib/nav';

interface ShellProps {
  config: PublicConfig;
  nav: NavItem[] | null;
  demoLocal: boolean;
  children: ReactNode;
}

const ICONOS: Record<string, LucideIcon> = {
  '/': Home,
  '/bandeja': Inbox,
  '/agenda': CalendarDays,
  '/campanas': Megaphone,
  '/reportes': ChartColumnIncreasing,
  '/contactos': ContactRound,
  '/empresas': Building2,
  '/oportunidades': Columns3,
  '/pendientes': ListChecks,
  '/ajustes/bandeja': SlidersHorizontal,
  '/ajustes/canales': Plug,
  '/ajustes/plantillas': FileText,
  '/ajustes/automatizaciones': Workflow,
  '/ajustes/ia': Bot,
  '/ajustes/ia/detalle': Bot,
  '/ajustes/asistentes': IdCard,
  '/ajustes/conocimiento': BookOpen,
  '/ajustes/equipo': Users,
  '/ajustes/roles': KeyRound,
  '/ajustes/api': Braces,
  '/ajustes/webhooks': Webhook,
  '/ajustes/integraciones': Puzzle,
  '/ajustes/campos': SlidersHorizontal,
  '/ajustes/embudos': Workflow,
  '/ajustes/etiquetas': Tag,
  '/ajustes/notificaciones': MessageSquare,
  '/ajustes/facturacion': CreditCard,
  '/ajustes/pagos': CreditCard,
  '/ajustes/auditoria': ScrollText,
};

const ICONOS_SECCION: Record<string, LucideIcon> = {
  Canales: Plug,
  'Tu negocio': SlidersHorizontal,
  Integraciones: Puzzle,
  Cuenta: CreditCard,
};
const RUTA_CAMPANAS = '/campanas';
const RUTA_AUTOMATIZACIONES = '/ajustes/automatizaciones';
const ORDEN_GESTION = ['/contactos', '/reportes', '/ajustes/integraciones'];
const ORDEN_AJUSTES = ['Canales', 'Tu negocio', 'Integraciones', 'Cuenta'];
const RUTAS_DE_TRABAJO = ['/pendientes', '/oportunidades', '/empresas', RUTA_CAMPANAS];
const RUTAS_DIARIAS = ['/bandeja', '/agenda'];
const RUTA_DETALLE_IA = '/ajustes/ia/detalle';
const ANCLAS_DE_IA = new Set(['#estado-ia', '#configuracion-ia', '#resultados-ia']);
const RUTA_ASISTENTES = '/ajustes/asistentes';
const PERFIL = 'perfil';
const SIN_DESTINOS: NavItem[] = [];

function esAjuste(item: NavItem) {
  return item.grupo !== 'Asistente'
    && (item.grupo === 'Ajustes' || item.grupo === 'Configuración' || item.path.startsWith('/ajustes/'));
}

function porSeccion(items: NavItem[], orden: string[]) {
  const grupos = new Map<string, NavItem[]>();
  for (const item of items) {
    const seccion = item.seccion ?? item.label;
    const grupo = grupos.get(seccion);
    if (grupo) grupo.push(item);
    else grupos.set(seccion, [item]);
  }
  return [...grupos].sort(([a], [b]) => prioridad(orden, a) - prioridad(orden, b));
}

function prioridad(orden: string[], clave: string) {
  const indice = orden.indexOf(clave);
  return indice === -1 ? orden.length : indice;
}

function useModulosConCandado() {
  const { arranque } = useArranque();
  const acceso = usePieza('acceso');
  return useMemo(() => {
    if (!arranque || !acceso.puedeVerla || !acceso.dato) return new Set<string>();
    const rutas = rutasConCandado(arranque.modulos, acceso.dato);
    if (rutas.has(RUTA_AUTOMATIZACIONES)) rutas.add(RUTA_CAMPANAS);
    return rutas;
  }, [arranque, acceso.puedeVerla, acceso.dato]);
}

function MarcaDeNavegacion({ alNavegar }: { alNavegar?: () => void }) {
  return (
    <Link href="/" prefetch={false} className="pulso-brand iaxti-marca-menu iaxti-marca-contrastada" aria-label="IAxTi, inicio" onClick={alNavegar}>
      <MarcaJelly />
      <span className="pulso-brand-name group-data-[collapsible=icon]:hidden">IAxTi</span>
    </Link>
  );
}

function AccionesDeMarca() {
  return (
    <div className="iaxti-acciones-marca" role="group" aria-label="Avisos y tema">
      <Campana />
      <ModeToggle compacto className="pulso-topbar-icon-btn" />
    </div>
  );
}

function CabeceraMovil({ nav, disparador }: { nav: NavItem[]; disparador: Ref<HTMLButtonElement> }) {
  const { isMobile, openMobile } = useSidebar();
  const configuracion = useConfiguracion();

  return (
    <header className="pulso-topbar iaxti-cabecera-movil flex shrink-0 items-center md:hidden">
      <SidebarTrigger ref={disparador} aria-expanded={openMobile} />
      {isMobile && !openMobile && (
        <>
          <div className="iaxti-marca-movil">
            <div className="hidden min-[360px]:block"><MarcaDeNavegacion /></div>
            <AccionesDeMarca />
          </div>
          <div className="min-w-0 flex-1">
            <TenantSwitcher compacto />
          </div>
          <div className="iaxti-acciones-moviles flex shrink-0 items-center gap-0.5">
            <AgenteGeneral soloDisparador />
            <PaletaComandos nav={nav} />
            {configuracion && (
              <button
                type="button"
                className="pulso-topbar-pill hidden size-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-rest hover:text-ink min-[390px]:flex"
                aria-label="Abrir configuración"
                title="Configuración"
                aria-haspopup="dialog"
                aria-expanded={configuracion.destino !== null}
                data-acceso-configuracion="movil"
                onClick={(evento) => configuracion.abrir(PERFIL, evento.currentTarget)}
              >
                <Settings className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </>
      )}
    </header>
  );
}

function EnlaceLateral({ path, label, Icono, activa, bloqueada, alNavegar }: {
  path: string;
  label: string;
  Icono: LucideIcon;
  activa: boolean;
  bloqueada?: boolean;
  alNavegar: () => void;
}) {
  const ruta = usePathname();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={activa} tooltip={bloqueada ? `${label} · incluido en un plan superior` : label}>
        <Link href={path} prefetch={false} aria-label={label}
          aria-current={activa ? (ruta === path ? 'page' : 'location') : undefined}
          aria-description={bloqueada ? 'Solo lectura por ahora' : undefined}
          onClick={alNavegar}
        >
          <Icono className="size-4 shrink-0" aria-hidden="true" />
          <span>{label}</span>
          {bloqueada && <Lock className="ml-auto size-3.5 shrink-0 text-muted group-data-[collapsible=icon]:hidden" aria-hidden="true" />}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function Barra({ nav, navPaleta, candados, negocios, tenant, puedeVerEquipo, alCerrarMenuMovil }: {
  nav: NavItem[];
  navPaleta: NavItem[];
  candados: Set<string>;
  negocios: EstadoNegocios;
  tenant: string | null;
  puedeVerEquipo: boolean;
  alCerrarMenuMovil: (evento: Event) => void;
}) {
  const ruta = usePathname();
  const { isMobile, open, openMobile, setOpenMobile } = useSidebar();
  const [contenido, setContenido] = useState<HTMLDivElement | null>(null);
  const plegada = !isMobile && !open;
  const cerrarMenuMovil = () => { if (isMobile) setOpenMobile(false); };

  useEffect(() => setOpenMobile(false), [ruta, isMobile, setOpenMobile]);

  const { trabajo, diarios, gestion, gruposAjustes } = useMemo(() => {
    const ajustes = nav.filter(esAjuste);
    const principales = nav.filter((item) => !esAjuste(item) && item.grupo !== 'Asistente');
    const ordenar = (orden: string[]) => principales.filter(({ path }) => orden.includes(path))
      .sort((a, b) => prioridad(orden, a.path) - prioridad(orden, b.path));
    const portada = ajustes.find(({ path }) => path === INTEGRACIONES_NAV.path);
    const gestion = [
      ...principales.filter(({ path }) => !RUTAS_DE_TRABAJO.includes(path) && !RUTAS_DIARIAS.includes(path)),
      ...(portada ? [portada] : []),
    ].sort((a, b) => prioridad(ORDEN_GESTION, a.path) - prioridad(ORDEN_GESTION, b.path));
    return {
      trabajo: ordenar(RUTAS_DE_TRABAJO),
      diarios: ordenar(RUTAS_DIARIAS),
      gestion,
      gruposAjustes: porSeccion(ajustes, ORDEN_AJUSTES),
    };
  }, [nav]);

  useEffect(() => {
    if (!contenido || (isMobile && !openMobile)) return;
    const revisar = () => {
      contenido.dataset.desborda = String(contenido.scrollHeight > contenido.clientHeight + 1);
      const enlace = contenido.querySelector<HTMLElement>('a[data-active="true"]');
      if (!enlace) return;
      const rango = contenido.getBoundingClientRect();
      const destino = enlace.getBoundingClientRect();
      if (destino.top < rango.top) contenido.scrollTop += destino.top - rango.top;
      else if (destino.bottom > rango.bottom) contenido.scrollTop += destino.bottom - rango.bottom;
    };
    revisar();
    if (typeof ResizeObserver === 'undefined') return;
    const cambios = new ResizeObserver(revisar);
    cambios.observe(contenido);
    for (const grupo of contenido.children) cambios.observe(grupo);
    return () => cambios.disconnect();
  }, [contenido, ruta, nav, open, isMobile, openMobile]);

  const activa = destinoQueCubre(nav, ruta)?.path;
  const enAjustes = activa !== INTEGRACIONES_NAV.path && gruposAjustes.some(([, rutas]) => rutas.some(({ path }) => path === activa));
  const gestionVisible = enAjustes ? gestion.filter(({ path }) => path !== INTEGRACIONES_NAV.path) : gestion;
  const enlace = (entrada: NavItem) => (
    <EnlaceLateral key={entrada.path} path={entrada.path} label={entrada.label}
      Icono={ICONOS[entrada.path] ?? Settings}
      activa={entrada.path === activa}
      bloqueada={candados.has(entrada.path)}
      alNavegar={cerrarMenuMovil}
    />
  );

  return (
    <Sidebar collapsible="icon" variant="sidebar" className="iaxti-rail" onMobileCloseAutoFocus={alCerrarMenuMovil}>
      <SidebarHeader className="iaxti-nav-cabecera">
        <div className="iaxti-nav-marca">
          {!plegada && <MarcaDeNavegacion alNavegar={cerrarMenuMovil} />}
          {!plegada && <AccionesDeMarca />}
          <SidebarTrigger aria-expanded={isMobile ? openMobile : open} />
        </div>
        {(!isMobile || openMobile) && (
          <div className="iaxti-nav-acciones">
            <PaletaComandos nav={navPaleta} alNavegar={cerrarMenuMovil} />
            {plegada && (
              <>
                <Campana />
                <SidebarSeparator className="iaxti-nav-separador" />
              </>
            )}
            <AgenteGeneral enBarra soloDisparador alAbrir={cerrarMenuMovil} />
          </div>
        )}
      </SidebarHeader>

      <SidebarContent ref={setContenido} className="iaxti-nav-contenido" role="navigation" aria-label="Navegación principal">
        <SidebarGroup className="iaxti-nav-accesos" aria-label="Accesos de trabajo">
          <SidebarMenu>
            <EnlaceLateral path="/" label="Inicio" Icono={ICONOS['/']} activa={ruta === '/'} alNavegar={cerrarMenuMovil} />
            {trabajo.map((item) => enlace(item))}
          </SidebarMenu>
        </SidebarGroup>
        {(diarios.length > 0 || gestionVisible.length > 0) && (
          <SidebarGroup className="iaxti-nav-destinos" data-atajos={(!plegada && diarios.length > 0) || undefined}>
            {diarios.length > 0 && (
              <>
                {!plegada && <SidebarGroupLabel className="iaxti-nav-atajos-titulo">Trabajo diario</SidebarGroupLabel>}
                <SidebarMenu className={plegada ? undefined : 'iaxti-nav-atajos'} aria-label="Trabajo diario">
                  {diarios.map((item) => enlace(item))}
                </SidebarMenu>
              </>
            )}
            {gestionVisible.length > 0 && (
              <>
                {!plegada && <SidebarGroupLabel className="iaxti-nav-gestion-titulo">Gestión</SidebarGroupLabel>}
                <SidebarMenu aria-label="Gestión">
                  {gestionVisible.map(enlace)}
                </SidebarMenu>
              </>
            )}
          </SidebarGroup>
        )}
        {enAjustes && (
          <SidebarGroup>
            <SidebarGroupLabel>Configuración</SidebarGroupLabel>
            <SidebarMenu aria-label="Configuración">
              {gruposAjustes.map(([seccion, rutas]) => {
                const entrada = rutas.find(({ path }) => path === INTEGRACIONES_NAV.path) ?? rutas[0];
                return (
                  <EnlaceLateral key={seccion} path={entrada.path} label={seccion}
                    Icono={ICONOS_SECCION[seccion] ?? Settings}
                    activa={rutas.some(({ path }) => path === activa)}
                    bloqueada={rutas.every(({ path }) => candados.has(path))}
                    alNavegar={cerrarMenuMovil}
                  />
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter className="iaxti-nav-pie">
        <SidebarSeparator />
        <SidebarMenu>
          <SidebarMenuItem>
            <MenuPerfil negocios={negocios} tenant={tenant} plegada={plegada} movil={isMobile}
              puedeVerEquipo={puedeVerEquipo}
              asistentes={navPaleta.find(({ path }) => path === RUTA_ASISTENTES)}
              alAbrirAjuste={cerrarMenuMovil}
            />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail aria-label="Plegar o desplegar el menú lateral" title="Plegar o desplegar el menú lateral" />
    </Sidebar>
  );
}

export function AppShell({ config, nav, demoLocal, children }: ShellProps) {
  return (
    <SessionProvider config={config}>
      <RequireSession>
        <ProveedorDeNegocios>
          <ProveedorDeArranque>
            <ProveedorAgente>
              <ContenidoShell nav={nav} demoLocal={demoLocal}>{children}</ContenidoShell>
            </ProveedorAgente>
          </ProveedorDeArranque>
        </ProveedorDeNegocios>
      </RequireSession>
    </SessionProvider>
  );
}

const VIGENCIA_CATALOGO_MS = 60_000;

function useNavActualizada(faltaCatalogo: boolean, ruta: string | null) {
  const { config } = useSession();
  const [nav, setNav] = useState<NavItem[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [intento, setIntento] = useState(0);
  const ultimaLectura = useRef(Date.now());
  const rutaAnterior = useRef(ruta);
  const reintentar = useCallback(() => setIntento((n) => n + 1), []);

  useEffect(() => {
    if (rutaAnterior.current === ruta) return;
    rutaAnterior.current = ruta;
    const transcurrido = Date.now() - ultimaLectura.current;
    if (fallo || transcurrido >= VIGENCIA_CATALOGO_MS) reintentar();
  }, [ruta, fallo, reintentar]);

  useEffect(() => {
    if (!faltaCatalogo && intento === 0) return;
    ultimaLectura.current = Date.now();
    const controller = new AbortController();
    setFallo(false);
    fetch(`${config.apiUrl}/v1/modules/catalogo`, { cache: 'no-store', signal: controller.signal })
      .then((respuesta) => {
        if (!respuesta.ok) throw new Error(`Catálogo: ${respuesta.status}`);
        return respuesta.json() as Promise<Array<{ nav: NavItem[] }>>;
      })
      .then((modulos) => {
        if (!controller.signal.aborted) setNav(modulos.flatMap((modulo) => modulo.nav));
      })
      .catch(() => {
        if (!controller.signal.aborted) setFallo(true);
      });
    return () => controller.abort();
  }, [faltaCatalogo, config.apiUrl, intento]);
  return { nav, fallo, reintentar };
}

function ContenidoShell({ nav: navDelServidor, demoLocal, children }: Omit<ShellProps, 'config'>) {
  const ruta = usePathname();
  const router = useRouter();
  const tenant = useSelectedTenant();
  const negocios = useNegocios();
  // Cuántas pantallas se recorrieron DENTRO de la app (#1458): con una sola,
  // no hay a dónde volver y cerrar Configuración lleva a Inicio.
  const pantallasVistas = useRef(0);
  useEffect(() => {
    pantallasVistas.current += 1;
  }, [ruta]);
  const { arranque, error: errorDeArranque, recargar: recargarArranque } = useArranque();
  const candados = useModulosConCandado();
  const catalogo = useNavActualizada(navDelServidor === null, ruta);

  const espacio = useRef<HTMLDivElement>(null);
  const disparadorMenuMovil = useRef<HTMLButtonElement>(null);
  const retornoDeConfiguracion = useRef<HTMLElement | null>(null);
  const configuracionAbierta = useRef(false);
  const [eleccion, setEleccion] = useState<{ destino: string; ruta: string | null; tenant: string | null } | null>(null);
  const [cierreDirecto, setCierreDirecto] = useState<{ ruta: string; tenant: string | null } | null>(null);
  const ajusteDeRuta = ruta && esRutaDeConfiguracion(ruta) ? ruta : null;
  const cierreActivo = cierreDirecto && cierreDirecto.ruta === ajusteDeRuta && cierreDirecto.tenant === tenant ? cierreDirecto : null;
  const destinoElegido = eleccion && eleccion.ruta === ruta && eleccion.tenant === tenant ? eleccion.destino : null;
  const destinoConfiguracion = destinoElegido ?? (cierreActivo ? null : ajusteDeRuta);
  useLayoutEffect(() => {
    configuracionAbierta.current = destinoConfiguracion !== null;
  }, [destinoConfiguracion]);
  const estaAbierta = useCallback(() => configuracionAbierta.current, []);
  const enBandeja = ruta === '/bandeja';
  const sinMargen = enBandeja || ruta === '/oportunidades';
  const altoCompleto = ruta === '/ajustes/ia';
  const modoBarra = enBandeja ? 'bandeja' : 'general';
  const [barraAbierta, setBarraAbierta] = useState<Partial<Record<typeof modoBarra, boolean>>>({});

  const rutaDelArranque = useRef(ruta);
  useEffect(() => {
    if (rutaDelArranque.current === ruta) return;
    rutaDelArranque.current = ruta;
    if (errorDeArranque) recargarArranque();
  }, [ruta, errorDeArranque, recargarArranque]);
  useEffect(() => {
    setEleccion((anterior) => anterior?.ruta === ruta && anterior.tenant === tenant ? anterior : null);
    setCierreDirecto((anterior) => anterior?.ruta === ruta && anterior.tenant === tenant ? anterior : null);
  }, [ruta, tenant]);
  useEffect(() => {
    if (ruta !== '/ajustes/ia') return;
    function abrirMarcadorDeIa() {
      const hash = window.location.hash;
      if (ANCLAS_DE_IA.has(hash)) router.replace(`${RUTA_DETALLE_IA}${hash}`);
    }
    abrirMarcadorDeIa();
    window.addEventListener('hashchange', abrirMarcadorDeIa);
    return () => window.removeEventListener('hashchange', abrirMarcadorDeIa);
  }, [ruta, router]);

  const permisos = arranque?.permisos ?? null;
  const modulosDelArranque = arranque?.modulos;
  const navegacion = useMemo(() => {
    const respaldo = modulosDelArranque?.flatMap(({ nav }) => nav.filter((item): item is NavItem => Boolean(item.permission))) ?? null;
    return queBarraMostrar({
      delServidor: navDelServidor ?? respaldo,
      delNavegador: catalogo.nav,
      falloElNavegador: catalogo.fallo,
    });
  }, [catalogo.nav, catalogo.fallo, modulosDelArranque, navDelServidor]);
  const todosLosDestinos = useMemo(() => {
    const destinos = navegacion.items.filter(({ path }) => path !== INTEGRACIONES_NAV.path);
    // La demo local conserva el acceso que tenía antes de traer staging.
    // El catálogo sigue indicando si Automatizaciones está habilitado.
    if (demoLocal
      && destinos.some(({ path }) => path === RUTA_AUTOMATIZACIONES)
      && !destinos.some(({ path }) => path === RUTA_CAMPANAS)) {
      destinos.push({ path: RUTA_CAMPANAS, label: 'Campañas', permission: 'automations.manage', grupo: 'Trabajo' });
    }
    return [...destinos, INTEGRACIONES_NAV];
  }, [demoLocal, navegacion.items]);
  const nav = useMemo(() => destinosQuePuedeAbrir(todosLosDestinos, permisos).filter(
    ({ path, permission }) => (path !== INTEGRACIONES_NAV.path && path !== RUTA_CAMPANAS) || permisos?.includes(permission),
  ), [permisos, todosLosDestinos]);
  const navPaleta = useMemo(() => {
    if (permisos === null) return SIN_DESTINOS;
    const asistente = nav.find(({ path }) => path === '/ajustes/ia');
    return asistente ? [...nav, { ...asistente, path: RUTA_DETALLE_IA, label: 'Configuración de IA' }] : nav;
  }, [nav, permisos]);
  const ajustesDisponibles = useMemo(() => navPaleta.filter(({ path }) => esRutaDeConfiguracion(path)), [navPaleta]);

  // La guarda compara la ruta con el catálogo completo, antes de filtrar el menú.
  const puerta = puedeAbrirLaRuta({ destinos: todosLosDestinos, ruta, permisos });
  const puertaDeAjustes = puedeAbrirLaRuta({ destinos: todosLosDestinos, ruta: destinoConfiguracion, permisos });
  // La portada local y la ficha de asistentes esperan una autorización confirmada.
  const gestionDeAsistentes = ruta === RUTA_ASISTENTES || ruta?.startsWith(`${RUTA_ASISTENTES}/`);
  const accesoProtegido = gestionDeAsistentes ? { label: 'Tus asistentes', permission: 'agents.configure' }
    : ruta === INTEGRACIONES_NAV.path ? INTEGRACIONES_NAV : null;
  const negocioConfirmado = negocios.estado === 'listo' && negocios.negocios.some(({ tenantId }) => tenantId === tenant);

  function abrirConfiguracion(destino = PERFIL, desde?: HTMLElement | null) {
    if (destino !== PERFIL && !ajustesDisponibles.some(({ path }) => path === destino)) return false;
    if (!configuracionAbierta.current) retornoDeConfiguracion.current = desde ?? null;
    configuracionAbierta.current = true;
    setEleccion({ destino, ruta, tenant });
    return true;
  }

  function cerrarConfiguracion(motivo: 'cerrar' | 'navegar' = 'cerrar') {
    configuracionAbierta.current = false;
    setEleccion(null);
    if (ajusteDeRuta) {
      setCierreDirecto({ ruta: ajusteDeRuta, tenant });
      if (motivo === 'cerrar') {
        if (pantallasVistas.current > 1) router.back();
        else router.replace('/');
      }
    }
  }

  function devolverFocoDeConfiguracion(evento: Event) {
    evento.preventDefault();
    const origen = retornoDeConfiguracion.current;
    retornoDeConfiguracion.current = null;
    if (origen?.getClientRects().length && !origen.closest('[data-mobile="true"][data-state="closed"]')) {
      origen.focus({ preventScroll: true });
      return;
    }
    const accesoVisible = Array.from(espacio.current?.querySelectorAll<HTMLElement>('[data-acceso-configuracion]') ?? [])
      .find((elemento) => elemento.getClientRects().length);
    const expansor = disparadorMenuMovil.current;
    (expansor?.getClientRects().length ? expansor : accesoVisible)?.focus({ preventScroll: true });
  }

  function devolverFocoAlMenuMovil(evento: Event) {
    if (configuracionAbierta.current || document.querySelector('[data-ventana-flotante="asistente"][data-state="open"]')) {
      evento.preventDefault();
      return;
    }
    const boton = disparadorMenuMovil.current;
    if (!boton?.getClientRects().length) return;
    evento.preventDefault();
    boton.focus({ preventScroll: true });
  }

  function abrirEnlacesDeConfiguracion(evento: MouseEvent<HTMLDivElement>) {
    if (evento.defaultPrevented || evento.button !== 0 || evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
    const enlace = evento.target instanceof Element ? evento.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!enlace || enlace.hasAttribute('download') || (enlace.target && enlace.target !== '_self')) return;
    // Los avisos sin leer y la ventana del asistente tienen su propia salida.
    if (enlace.dataset.noLeido === 'true' || enlace.closest('[data-ventana-flotante="asistente"]')) return;
    const dialogo = enlace.closest('[data-configuracion-negocio]');
    const href = enlace.getAttribute('href');
    if (href?.startsWith('#')) {
      const seccion = dialogo && Array.from(dialogo.querySelectorAll<HTMLElement>('[id]')).find(({ id }) => id === href.slice(1));
      if (seccion) {
        evento.preventDefault();
        seccion.scrollIntoView({ block: 'start' });
        seccion.focus({ preventScroll: true });
      }
      return;
    }
    const destino = new URL(enlace.href);
    if (destino.origin !== window.location.origin) return;
    const idDisparador = enlace.closest('[role="menu"]')?.getAttribute('aria-labelledby');
    const origen = idDisparador ? document.getElementById(idDisparador) ?? enlace : enlace;
    if (!destino.search && !destino.hash && abrirConfiguracion(destino.pathname, origen)) {
      evento.preventDefault();
    } else if (dialogo && (destino.pathname !== ruta || !esRutaDeConfiguracion(destino.pathname))) {
      if (destino.href === window.location.href) evento.preventDefault();
      cerrarConfiguracion('navegar');
    }
  }

  function mostrarEsperaDeAcceso() {
    if (negocios.estado === 'error' || errorDeArranque || (arranque && permisos === null)) {
      return (
        <div role="status" className="text-sm text-muted">
          No pudimos comprobar el acceso a esta pantalla.{' '}
          <button type="button" className="underline" onClick={negocios.estado === 'error' ? negocios.reintentar : recargarArranque}>
            Reintentar
          </button>
        </div>
      );
    }
    if (negocios.estado === 'cargando' || (tenant && !arranque)) {
      return <p role="status" className="text-sm text-muted">Comprobando el acceso…</p>;
    }
    return <p className="text-sm text-muted">Elige un negocio para continuar.</p>;
  }

  const contenidoConfiguracion = !destinoConfiguracion || destinoConfiguracion === PERFIL ? null
    : !puertaDeAjustes.puede ? <SinPermiso que={puertaDeAjustes.destino.label} />
    : !negocioConfirmado || permisos === null ? mostrarEsperaDeAcceso()
    : destinoConfiguracion === ajusteDeRuta ? <Fragment key={tenant}>{children}</Fragment>
    : <ContenidoConfiguracion key={tenant} ruta={destinoConfiguracion} />;
  const mostrarPagina = !ajusteDeRuta;
  const pantallaDelAsistente = nav.find(({ path }) => path === ruta)
    ?? nav.find(({ path }) => path !== '/' && ruta?.startsWith(`${path}/`));

  const claseContenido = sinMargen ? 'iaxti-contenido-bandeja min-h-0 min-w-0 flex-1'
    : altoCompleto ? 'pulso-content iaxti-contenido-web iaxti-contenido-vista mx-auto flex min-h-0 w-full max-w-contenido flex-1 flex-col'
    : `pulso-content iaxti-contenido-web mx-auto w-full max-w-[1400px] ${ruta === '/' ? 'iaxti-contenido-inicio' : 'iaxti-contenido-vista'}`;
  const contenido = accesoProtegido && (!negocioConfirmado || permisos === null) ? mostrarEsperaDeAcceso()
    : accesoProtegido && !permisos?.includes(accesoProtegido.permission) ? <SinPermiso que={accesoProtegido.label} />
    : (
      <>
        <PestanasAjustes items={nav} candados={candados} />
        {children}
      </>
    );

  return (
    <ContextoConfiguracion.Provider value={{ destino: destinoConfiguracion, abrir: abrirConfiguracion, estaAbierta }}>
      <SidebarProvider
        ref={espacio}
        open={barraAbierta[modoBarra] ?? !enBandeja}
        onOpenChange={(abierta) => setBarraAbierta((previa) => ({ ...previa, [modoBarra]: abierta }))}
        className={`pulso-workspace iaxti-espacio ${sinMargen ? 'pulso-workspace-inbox' : altoCompleto ? 'pulso-workspace-alto' : ''}`}
        onClickCapture={abrirEnlacesDeConfiguracion}
        style={{ '--sidebar-width': '15rem', '--sidebar-width-icon': '3.25rem' } as CSSProperties}
      >
        <Barra nav={nav} navPaleta={navPaleta} candados={candados}
          negocios={negocios} tenant={tenant}
          puedeVerEquipo={ajustesDisponibles.some(({ path }) => path === '/ajustes/equipo')}
          alCerrarMenuMovil={devolverFocoAlMenuMovil}
        />
        <SidebarInset className="iaxti-cuerpo min-w-0">
          <SoporteAviso />
          <CabeceraMovil nav={navPaleta} disparador={disparadorMenuMovil} />
          {navegacion.avisar && (
            <div className={sinMargen ? 'shrink-0 px-6 pt-3' : 'pulso-content mx-auto w-full max-w-[1400px] pt-3'}>
              <AvisoResultado persistente tono="warning">
                No pudimos cargar la navegación.{' '}
                <button type="button" className="underline" onClick={catalogo.reintentar}>Reintentar</button>
              </AvisoResultado>
            </div>
          )}
          <div className={claseContenido}>
            {mostrarPagina && (puerta.puede ? contenido : (
              <div className={sinMargen ? 'p-6' : undefined}><SinPermiso que={puerta.destino.label} /></div>
            ))}
          </div>
        </SidebarInset>
        <ConfiguracionNegocio destino={destinoConfiguracion} cambiar={abrirConfiguracion}
          cerrar={cerrarConfiguracion} negocios={negocios} items={ajustesDisponibles}
          candados={candados} iconos={ICONOS} onCloseAutoFocus={devolverFocoDeConfiguracion}
        >
          {contenidoConfiguracion}
        </ConfiguracionNegocio>
        <AgenteGeneral soloDialogo nombrePantalla={pantallaDelAsistente?.label ?? 'Inicio'} />
      </SidebarProvider>
    </ContextoConfiguracion.Provider>
  );
}
