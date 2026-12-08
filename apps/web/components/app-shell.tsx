'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type Ref } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  MarcaJelly,
  ModeToggle,
  RequireSession,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
  SessionProvider,
  useSession,
  type PublicConfig,
} from '@iaxti/ui/react';
import {
  Home,
  Bot,
  BookOpen,
  Braces,
  Building2,
  CalendarDays,
  ChartColumnIncreasing,
  Columns3,
  ContactRound,
  CreditCard,
  FileText,
  Inbox,
  KeyRound,
  ListChecks,
  Lock,
  Megaphone,
  MessageSquare,
  Plug,
  Puzzle,
  ScrollText,
  Settings,
  SlidersHorizontal,
  Tag,
  Users,
  Webhook,
  Workflow,
  type LucideIcon,
  ChevronDown,
} from 'lucide-react';
import { AvisoResultado } from '@iaxti/ui/react';
import { ProveedorDeArranque, useArranque, usePieza } from './arranque';
import { SoporteAviso } from './soporte-aviso';
import { PaletaComandos } from './paleta-comandos';
import { AgenteGeneral, ProveedorAgenteGeneral } from './agente-general';
import { useNegocios, useSelectedTenant, type EstadoNegocios } from './tenant-switcher';
import { MenuPerfil } from './menu-perfil';
import { Campana } from './campana';
import { PestanasAjustes } from './pestanas-ajustes';
import { destinosQuePuedeAbrir, puedeAbrirLaRuta, queBarraMostrar, type NavItem } from '../lib/nav';
import { rutasConCandado } from '../lib/candados';
import { SinPermiso } from './sin-permiso';
import { ConfiguracionNegocio } from './configuracion-negocio';
import { ContenidoConfiguracion, esRutaDeConfiguracion } from './contenido-configuracion';
import { ContextoConfiguracion, useConfiguracion } from './configuracion-contexto';

// El tipo vive en `lib/nav` para no cerrar un ciclo con las pestañas de
// ajustes, que el propio shell renderiza. Se re-exporta porque las páginas
// ya lo importan desde acá.
export type { NavItem } from '../lib/nav';

interface ShellProps {
  config: PublicConfig;
  /**
   * El menú que trajo el servidor, o `null` si no pudo preguntarle a la API
   * (#679).
   *
   * `null` no es lo mismo que `[]`. Antes eran el mismo valor y la pantalla los
   * dibujaba igual: sin barra y sin una palabra. Con `null` el navegador lo pide
   * por su cuenta —ahí hay sesión— y si tampoco se puede, se dice.
   */
  nav: NavItem[] | null;
  children: ReactNode;
}

/**
 * El orden de los grupos.
 *
 * El `grupo` lo declara cada `module.yaml` —con 23 destinos, una tabla
 * paralela acá se desincroniza y el destino nuevo aparece suelto abajo sin
 * que nadie lo note— pero el ORDEN sí es decisión de la interfaz: primero
 * lo que se hace todos los días, después los datos, y la configuración al
 * final y plegada.
 *
 * Un grupo que llegue sin estar en esta lista se dibuja igual, al final:
 * quedarse fuera del menú por no haber tocado este archivo sería
 * exactamente el problema que el `grupo` en el manifiesto viene a evitar.
 */
const ORDEN = ['Trabajo', 'Clientes', 'Configuración'];

/**
 * Qué grupos se PUEDEN plegar. Ojo: se pueden, no arrancan plegados (#635).
 *
 * Configuración arrancaba plegada desde #387, y el motivo era bueno: «dieciséis
 * destinos sueltos en el menú, dieciséis decisiones para alguien que solo quería
 * cambiar una cosa». Pero ese problema ya lo resolvió el agrupado por sección —
 * de 16 entradas quedaron 5— y el plegado se quedó encima de un arreglo que ya
 * funcionaba. Con el grupo abierto la barra tiene 13 entradas, que es una barra
 * lateral normal.
 *
 * Lo que costaba tenerlo plegado: las 17 pantallas de configuración quedaban
 * detrás de un rótulo idéntico a «TRABAJO» y «CLIENTES», que no se pueden tocar.
 * Ahí viven conectar WhatsApp y prender la IA, o sea lo primero que alguien
 * necesita hacer. Reportado tal cual: «no veo los botones en la izquierda».
 */
const PLEGABLES = new Set(['Configuración']);

/**
 * Las secciones de ajustes, en orden (#387).
 *
 * Dieciséis destinos sueltos en el menú eran dieciséis decisiones para
 * alguien que solo quería cambiar una cosa. Se agrupan en cinco, y cada
 * pantalla lleva arriba las pestañas de su sección.
 *
 * El orden es de acá; la pertenencia la declara cada `module.yaml`. Una
 * sección que llegue sin estar en esta lista se dibuja igual, al final.
 */
const ORDEN_SECCIONES = ['Inteligencia', 'Canales', 'Tu negocio', 'Integraciones', 'Cuenta'];
const RUTA_INTEGRACIONES = '/ajustes/integraciones';
type DestinoPaleta = Pick<NavItem, 'path' | 'label'>;
const RUTAS_DE_TRABAJO = new Set(['/pendientes', '/oportunidades', '/empresas', '/campanas']);
const RUTAS_DE_ATAJOS = new Set(['/bandeja', '/agenda']);

const ICONO_SECCION: Record<string, LucideIcon> = {
  Inteligencia: Bot,
  Canales: Plug,
  'Tu negocio': SlidersHorizontal,
  Integraciones: Puzzle,
  Cuenta: CreditCard,
};

/** Las entradas agrupadas por sección, en el orden de arriba. */
function porSeccion(items: NavItem[]): Array<[string, NavItem[]]> {
  const por = new Map<string, NavItem[]>();
  for (const item of items) {
    const s = item.seccion ?? 'Cuenta';
    por.set(s, [...(por.get(s) ?? []), item]);
  }
  const conocidas = ORDEN_SECCIONES.filter((s) => por.has(s));
  const resto = [...por.keys()].filter((s) => !ORDEN_SECCIONES.includes(s)).sort();
  return [...conocidas, ...resto].map((s) => [s, por.get(s)!] as const);
}

/**
 * Un icono por destino.
 *
 * Esto sí es una tabla en el frontend, y a propósito: un icono que falta
 * no rompe nada —cae en el genérico— mientras que una ruta que falta manda
 * a un 404. No merece la misma ceremonia.
 */
const ICONOS: Record<string, LucideIcon> = {
  '/': Home,
  '/bandeja': Inbox,
  '/pendientes': ListChecks,
  '/agenda': CalendarDays,
  '/campanas': Megaphone,
  '/reportes': ChartColumnIncreasing,
  '/contactos': ContactRound,
  '/empresas': Building2,
  '/oportunidades': Columns3,
  '/ajustes/bandeja': SlidersHorizontal,
  '/ajustes/canales': Plug,
  [RUTA_INTEGRACIONES]: Puzzle,
  '/ajustes/plantillas': FileText,
  '/ajustes/automatizaciones': Workflow,
  '/ajustes/ia': Bot,
  '/ajustes/conocimiento': BookOpen,
  '/ajustes/equipo': Users,
  '/ajustes/roles': KeyRound,
  '/ajustes/api': Braces,
  '/ajustes/webhooks': Webhook,
  '/ajustes/campos': SlidersHorizontal,
  '/ajustes/etiquetas': Tag,
  '/ajustes/notificaciones': MessageSquare,
  '/ajustes/facturacion': CreditCard,
  '/ajustes/pagos': CreditCard,
  '/ajustes/auditoria': ScrollText,
};

/**
 * El menú dice la verdad sobre el plan (issue 215).
 *
 * `GET /modules/catalogo` lo pide la página desde el SERVIDOR, sin sesión y sin
 * tenant: dibuja la navegación antes de saber quién mira, y es el catálogo del
 * despliegue para todos (#629). Acá ya hay sesión, así que se pregunta
 * `modules/acceso` —la única que depende del negocio— y lo que el plan no
 * incluye queda con candado, en vez de dejar que alguien escriba media regla y
 * se entere al guardar.
 *
 * No se esconde: bajar de plan nunca borra (SPEC §6), y mostrar lo que se
 * estaría comprando vale más que ocultarlo.
 */
function useModulosConCandado(): Set<string> {
  /**
   * Dos llamadas menos (#761): el catálogo de módulos y el acceso por plan
   * vienen los dos en el arranque.
   *
   * El catálogo seguía pidiéndose por `fetch` directo a `/v1/modules/catalogo`
   * —pública, sin sesión— y el acceso por `apiFetch`. Las dos cosas están ahora
   * en `/arranque`, y lo que se gana no es solo el viaje: el acceso por plan
   * abría su propia transacción con su `BEGIN`, su `set_config` y su `COMMIT`.
   *
   * Si el arranque falló, esto devuelve el conjunto vacío: el menú queda como lo
   * dibujó el servidor, sin candados, que es exactamente lo de antes. El tope
   * igual lo aplica la API.
   */
  const { arranque } = useArranque();
  const acceso = usePieza('acceso');
  return useMemo(() => {
    if (!arranque || !acceso.puedeVerla || !acceso.dato) return new Set<string>();
    return rutasConCandado(arranque.modulos, acceso.dato);
  }, [arranque, acceso.puedeVerla, acceso.dato]);
}

/** Dónde se recuerda si esta persona plegó un grupo. Por navegador, nada más. */
const recuerdo = (titulo: string) => `iaxti-menu-${titulo.toLowerCase()}`;

function Grupo({
  titulo,
  items,
  candados,
  activa,
  alNavegar,
}: {
  titulo: string;
  items: NavItem[];
  candados: Set<string>;
  activa: string | null;
  alNavegar: () => void;
}) {
  // Un grupo plegado que contiene la página actual se abre solo: si no, el
  // menú no sabría decir dónde estás.
  const contieneActiva = items.some((i) => i.path === activa);
  const plegable = PLEGABLES.has(titulo);
  // Abierto salvo que ESTA persona lo haya plegado. Antes era `useState` a
  // secas, así que volvía a plegarse en cada navegación: abrirlo no servía de
  // nada dos clics después. Se lee en un efecto y no en el inicializador porque
  // esto se renderiza primero en el servidor, donde no hay `localStorage`, y
  // leerlo ahí sería un desajuste de hidratación.
  const [abierto, setAbierto] = useState(true);
  useEffect(() => {
    if (!plegable) return;
    try {
      if (window.localStorage.getItem(recuerdo(titulo)) === 'plegado') setAbierto(false);
    } catch {
      // Navegador con el almacenamiento bloqueado: se queda abierto, que es el
      // estado que no esconde nada.
    }
  }, [plegable, titulo]);
  useEffect(() => {
    if (contieneActiva) setAbierto(true);
  }, [contieneActiva]);

  const alternar = () => {
    setAbierto((v) => {
      try {
        window.localStorage.setItem(recuerdo(titulo), v ? 'plegado' : 'abierto');
      } catch {
        // Igual que arriba: no recordarlo es peor que fallar, pero no es fallar.
      }
      return !v;
    });
  };
  return (
    <SidebarGroup>
      {plegable ? (
        <SidebarGroupLabel asChild>
          <button
            type="button"
            aria-expanded={abierto}
            onClick={alternar}
            className="flex w-full items-center gap-1.5 text-left hover:text-ink"
          >
            <ChevronDown
              className={`size-3.5 shrink-0 transition-transform ${abierto ? '' : '-rotate-90'}`}
              aria-hidden
            />
            {titulo}
          </button>
        </SidebarGroupLabel>
      ) : (
        <SidebarGroupLabel>{titulo}</SidebarGroupLabel>
      )}
      {abierto && (
        <SidebarGroupContent>
          <SidebarMenu>
            {/* Configuración se muestra por SECCIÓN y no por pantalla: eran
                dieciséis entradas para alguien que solo quería cambiar una
                cosa. Cada sección lleva a su primera pantalla, y ahí arriba
                están las pestañas del resto (#387). */}
            {titulo === 'Configuración'
              ? porSeccion(items).map(([seccion, dentro]) => {
                  const Icono = ICONO_SECCION[seccion] ?? Settings;
                  const aqui = dentro.some((i) => i.path === activa);
                  const entrada = dentro.find((i) => i.path === RUTA_INTEGRACIONES) ?? dentro[0];
                  // Con candado solo si TODAS las de la sección lo tienen:
                  // una sección con algo usable no se marca como cerrada.
                  const cerrada = dentro.every((i) => candados.has(i.path));
                  return (
                    <SidebarMenuItem key={seccion}>
                      <SidebarMenuButton asChild isActive={aqui} tooltip={seccion}>
                        <Link href={entrada.path} prefetch={false} onClick={alNavegar} aria-current={aqui ? 'location' : undefined}>
                          <Icono />
                          <span>{seccion}</span>
                          {cerrada && (
                            <Lock
                              className="ml-auto size-3.5 shrink-0 text-muted"
                              aria-label="incluido en un plan superior"
                            />
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })
              : items.map((item) => {
              const conCandado = candados.has(item.path);
              const Icono = ICONOS[item.path] ?? Settings;
              return (
                <SidebarMenuItem key={item.path}>
                  <SidebarMenuButton
                    asChild
                    isActive={item.path === activa}
                    tooltip={
                      conCandado
                        ? `${item.label} · tu plan no lo incluye: puedes mirar, no cambiar`
                        : item.label
                    }
                  >
                    <Link href={item.path} prefetch={false} onClick={alNavegar}>
                      <Icono aria-hidden="true" />
                      <span>{item.label}</span>
                      {conCandado && (
                        // El candado NO esconde: bajar de plan nunca borra
                        // (SPEC §6). Va a la derecha del item, con su
                        // explicación en el tooltip.
                        <Lock
                          className="ml-auto size-3.5 shrink-0 text-muted"
                          aria-label="incluido en un plan superior"
                        />
                      )}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroupContent>
      )}
    </SidebarGroup>
  );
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
      <ModeToggle />
    </div>
  );
}

function CabeceraMovil({ titulo, nav, disparador }: {
  titulo?: string;
  nav: DestinoPaleta[];
  disparador: Ref<HTMLButtonElement>;
}) {
  const { isMobile, openMobile } = useSidebar();
  const configuracion = useConfiguracion();
  return (
    <header className="pulso-topbar iaxti-cabecera-movil flex shrink-0 items-center gap-2 px-3">
      <SidebarTrigger ref={disparador} aria-expanded={openMobile} />
      {isMobile && !openMobile && (
        <div className="iaxti-marca-movil">
          <MarcaDeNavegacion />
          <AccionesDeMarca />
        </div>
      )}
      <span className="iaxti-titulo-movil min-w-0 flex-1 truncate text-sm font-medium text-ink">{titulo}</span>
      {isMobile && !openMobile && (
        <div className="iaxti-acciones-moviles flex items-center gap-1">
          <AgenteGeneral />
          <PaletaComandos nav={nav} />
          {configuracion && (
            <button
              type="button"
              className="pulso-topbar-pill flex size-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-rest hover:text-ink"
              aria-label="Abrir configuración"
              title="Configuración"
              aria-haspopup="dialog"
              aria-expanded={configuracion.destino !== null}
              data-acceso-configuracion="movil"
              onClick={(e) => configuracion.abrir('perfil', e.currentTarget)}
            >
              <Settings className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </header>
  );
}

function Barra({ nav, navPaleta, candados, negocios, tenant, puedeVerEquipo, alCerrarMenuMovil }: {
  nav: NavItem[];
  navPaleta: DestinoPaleta[];
  candados: Set<string>;
  negocios: EstadoNegocios;
  tenant: string | null;
  puedeVerEquipo: boolean;
  alCerrarMenuMovil: (evento: Event) => void;
}) {
  const activa = usePathname();
  const { isMobile, open, openMobile, setOpenMobile } = useSidebar();
  const [contenido, setContenido] = useState<HTMLDivElement | null>(null);
  const plegada = !isMobile && !open;
  const mostrarAcciones = !isMobile || openMobile;
  const cerrarMenuMovil = () => { if (isMobile) setOpenMobile(false); };
  void ORDEN;

  useEffect(() => setOpenMobile(false), [activa, setOpenMobile]);

  const { principales, configuracion } = useMemo(() => {
    const ordenRutas: Record<string, number> = {
      '/bandeja': 1,
      '/pendientes': 2,
      '/agenda': 3,
      '/oportunidades': 4,
      '/contactos': 5,
      '/empresas': 6,
      '/reportes': 7,
      '/campanas': 8,
    };
    const princ: NavItem[] = [];
    const config: NavItem[] = [];
    for (const item of nav) {
      if (item.grupo === 'Configuración' || item.path.startsWith('/ajustes')) {
        config.push(item);
      } else {
        princ.push(item);
      }
    }
    princ.sort((a, b) => (ordenRutas[a.path] ?? 99) - (ordenRutas[b.path] ?? 99));
    return { principales: princ, configuracion: config };
  }, [nav]);

  const enAjustes = activa?.startsWith('/ajustes');
  const mostrarIntegraciones = !enAjustes && configuracion.some((item) => item.path === RUTA_INTEGRACIONES);
  const accesosDeTrabajo = principales.filter(({ path }) => RUTAS_DE_TRABAJO.has(path));
  const destinosPrincipales = principales.filter(({ path }) => !RUTAS_DE_TRABAJO.has(path));
  const atajos = destinosPrincipales.filter(({ path }) => RUTAS_DE_ATAJOS.has(path));
  const mostrarAtajos = !plegada && atajos.length > 0;
  const destinosEnLista = destinosPrincipales.filter(({ path }) => !RUTAS_DE_ATAJOS.has(path));

  useEffect(() => {
    const lista = contenido;
    if (!lista || (isMobile && !openMobile)) return;
    const mostrarActivo = () => {
      const enlace = lista.querySelector<HTMLElement>('a[data-active="true"]');
      if (!enlace) return;
      const rango = lista.getBoundingClientRect();
      const destino = enlace.getBoundingClientRect();
      if (destino.top < rango.top) lista.scrollTop += destino.top - rango.top;
      if (destino.bottom > rango.bottom) lista.scrollTop += destino.bottom - rango.bottom;
    };
    mostrarActivo();
    const cambiosDeAlto = new ResizeObserver(mostrarActivo);
    cambiosDeAlto.observe(lista);
    return () => cambiosDeAlto.disconnect();
  }, [activa, configuracion, contenido, isMobile, open, openMobile]);

  const enlaceDeDestino = ({ path, label }: NavItem) => {
    const Icono = ICONOS[path] ?? Settings;
    const tooltip = candados.has(path) ? `${label} · tu plan no lo incluye: puedes mirar, no cambiar` : label;
    return (
      <SidebarMenuItem key={path}>
        <SidebarMenuButton asChild isActive={path === activa} tooltip={tooltip}>
          <Link href={path} prefetch={false} aria-current={path === activa ? 'page' : undefined} onClick={cerrarMenuMovil}>
            <Icono className="size-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };

  return (
    <Sidebar collapsible="icon" variant="sidebar" className="iaxti-rail" onMobileCloseAutoFocus={alCerrarMenuMovil}>
      <SidebarHeader className="iaxti-nav-cabecera">
        <div className="iaxti-nav-marca">
          {!plegada && <MarcaDeNavegacion alNavegar={cerrarMenuMovil} />}
          {!plegada && mostrarAcciones && <AccionesDeMarca />}
          <SidebarTrigger aria-expanded={isMobile ? openMobile : open} />
        </div>
        {mostrarAcciones && (
          <div className="iaxti-nav-acciones">
            <PaletaComandos nav={navPaleta} alNavegar={cerrarMenuMovil} />
            {plegada && (
              <>
                <Campana />
                <SidebarSeparator className="iaxti-nav-separador" />
              </>
            )}
            <AgenteGeneral />
          </div>
        )}
      </SidebarHeader>

      <SidebarContent ref={setContenido} className="iaxti-nav-contenido">
        <SidebarGroup className="iaxti-nav-accesos" aria-label="Accesos de trabajo">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={activa === '/'}
                tooltip="Inicio"
              >
                <Link href="/" prefetch={false} aria-current={activa === '/' ? 'page' : undefined} onClick={cerrarMenuMovil}>
                  <Home className="shrink-0" aria-hidden="true" />
                  <span>Inicio</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>

            {accesosDeTrabajo.map(enlaceDeDestino)}
          </SidebarMenu>
        </SidebarGroup>
        {(destinosPrincipales.length > 0 || mostrarIntegraciones) && (
          <SidebarGroup className="iaxti-nav-destinos" data-atajos={mostrarAtajos || undefined}>
            {atajos.length > 0 && (
              <>
                {mostrarAtajos && (
                  <SidebarGroupLabel className="iaxti-nav-atajos-titulo">Trabajo diario</SidebarGroupLabel>
                )}
                <SidebarMenu className={mostrarAtajos ? 'iaxti-nav-atajos' : undefined} aria-label="Trabajo diario">
                  {atajos.map(enlaceDeDestino)}
                </SidebarMenu>
              </>
            )}
            {(destinosEnLista.length > 0 || mostrarIntegraciones) && (
              <>
                {!plegada && (
                  <SidebarGroupLabel className="iaxti-nav-gestion-titulo">Gestión</SidebarGroupLabel>
                )}
                <SidebarMenu aria-label="Gestión">
                  {destinosEnLista.map(enlaceDeDestino)}
                  {mostrarIntegraciones && (
                    <SidebarMenuItem>
                      <SidebarMenuButton asChild tooltip="Integraciones">
                        <Link href={RUTA_INTEGRACIONES} prefetch={false} onClick={cerrarMenuMovil}>
                          <Puzzle className="shrink-0" aria-hidden="true" />
                          <span>Integraciones</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )}
                </SidebarMenu>
              </>
            )}
          </SidebarGroup>
        )}

        {enAjustes && configuracion.length > 0 && (
          <Grupo
            titulo="Configuración"
            items={configuracion}
            candados={candados}
            activa={activa}
            alNavegar={cerrarMenuMovil}
          />
        )}
      </SidebarContent>

      <SidebarFooter className="iaxti-nav-pie">
        <SidebarSeparator />
        <SidebarMenu>
          <SidebarMenuItem>
            <MenuPerfil
              negocios={negocios}
              tenant={tenant}
              plegada={plegada}
              movil={isMobile}
              puedeVerEquipo={puedeVerEquipo}
              alAbrirAjuste={cerrarMenuMovil}
            />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail aria-label="Plegar o desplegar el menú lateral" title="Plegar o desplegar el menú lateral" />
    </Sidebar>
  );
}

/**
 * Shell de la app (SPEC §29, #295).
 *
 * Antes era una fila de enlaces de texto que a 1280 px ya se doblaba en dos
 * líneas: la marca, siete destinos, el selector de negocio, la campana, el
 * modo y "Cerrar sesión", todo al mismo peso. La barra lateral agrupa los
 * destinos y sitúa Avisos y el modo junto a la marca.
 *
 * Lo que NO cambió, porque es la regla: la navegación sale del catálogo de
 * módulos y uno apagado en el despliegue desaparece sin desplegar (SPEC §26).
 * El `grupo` de cada destino también viene de ahí.
 */
export function AppShell(props: ShellProps) {
  /**
   * El proveedor del arranque va DENTRO de `RequireSession` (#761).
   *
   * Afuera pediría `/arranque` sin sesión y comería un 401 en cada carga; y
   * tiene que envolver todo el contenido porque las piezas las leen componentes
   * de cualquier profundidad —la campana de avisos, el aviso de soporte, los
   * atajos de la bandeja—, que es exactamente por qué estaban pidiendo cada uno
   * lo suyo.
   */
  return <SessionProvider config={props.config}><RequireSession>
    <ProveedorDeArranque>
      <ContenidoShell {...props} />
    </ProveedorDeArranque>
  </RequireSession></SessionProvider>;
}

const VIGENCIA_CATALOGO_MS = 60_000;

/** El catálogo del servidor inicia el menú. El navegador permite recuperarlo
 * tras un fallo y actualizar módulos al navegar con el layout ya montado. */
function useNavActualizada(faltaCatalogo: boolean, ruta: string | null): {
  nav: NavItem[] | null;
  fallo: boolean;
  reintentar: () => void;
} {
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
    if (fallo || Date.now() - ultimaLectura.current >= VIGENCIA_CATALOGO_MS) reintentar();
  }, [ruta, fallo, reintentar]);

  useEffect(() => {
    if (!faltaCatalogo && intento === 0) return;
    ultimaLectura.current = Date.now();
    const controller = new AbortController();
    setFallo(false);
    fetch(`${config.apiUrl}/v1/modules/catalogo`, { cache: 'no-store', signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`contestó ${r.status}`);
        return r.json() as Promise<Array<{ nav: NavItem[] }>>;
      })
      .then((modulos) => {
        if (!controller.signal.aborted) setNav(modulos.flatMap((m) => m.nav));
      })
      .catch(() => {
        // `abort` también pasa por acá y no es un fallo: si se abortó, esta
        // pantalla ya no está mirando.
        if (!controller.signal.aborted) setFallo(true);
      });
    return () => controller.abort();
  }, [faltaCatalogo, config.apiUrl, intento]);
  return { nav, fallo, reintentar };
}

function ContenidoShell({ nav: navDelServidor, children }: ShellProps) {
  const disparadorMenuMovil = useRef<HTMLButtonElement>(null);
  const espacio = useRef<HTMLDivElement>(null);
  const retornoDeConfiguracion = useRef<HTMLElement | null>(null);
  const configuracionAbierta = useRef(false);
  const focoDelegadoAlAsistente = useRef(false);
  const tenant = useSelectedTenant();
  const negocios = useNegocios();
  const router = useRouter();
  const ruta = usePathname();
  const sinMargen = ruta === '/bandeja';
  const modoBarra = sinMargen ? 'bandeja' : 'general';
  const [preferenciasBarra, setPreferenciasBarra] = useState<Partial<Record<typeof modoBarra, boolean>>>({});
  const [eleccionConfiguracion, setEleccionConfiguracion] = useState<{
    destino: string;
    origen: string | null;
    tenant: string | null;
  } | null>(null);
  const [configuracionDirectaCerrada, setConfiguracionDirectaCerrada] = useState<string | null>(null);
  const estaAbiertaConfiguracion = useCallback(() => configuracionAbierta.current, []);
  useEffect(() => {
    setEleccionConfiguracion((eleccion) => eleccion?.origen === ruta && eleccion.tenant === tenant ? eleccion : null);
    setConfiguracionDirectaCerrada((cerrada) => cerrada === ruta ? cerrada : null);
  }, [ruta, tenant]);
  function devolverFocoAlMenuMovil(evento: Event) {
    if (configuracionAbierta.current || document.querySelector('[data-ventana-flotante="asistente"][data-state="open"]')) {
      evento.preventDefault();
      return;
    }
    const boton = disparadorMenuMovil.current;
    if (!boton?.getClientRects().length) return;
    evento.preventDefault();
    boton.focus();
  }

  // Menú y pestañas comparten la misma lectura; no duplicar módulos/acceso.
  const candados = useModulosConCandado();
  const catalogo = useNavActualizada(navDelServidor === null, ruta);
  // La decisión de qué mostrar y cuándo avisar vive en `lib/nav.ts` y está
  // probada ahí (#679): las pruebas del web corren sin DOM, y una regla de tres
  // ramas escondida en este archivo no se probaría nunca.
  const { items: todosLosDestinos, avisar: sinPoderPreguntar } = queBarraMostrar({
    delServidor: navDelServidor,
    delNavegador: catalogo.nav,
    falloElNavegador: catalogo.fallo,
  });
  /**
   * Y de esos, los que esta persona puede abrir (#814).
   *
   * El `permission` de cada entrada estaba declarado en los 19 manifiestos,
   * tipado, servido por el catálogo y redeclarado en `NavItem` — y no lo leía
   * nadie. Un USER veía las 25 entradas y quince le devolvían 403 al entrar.
   *
   * `arranque.permisos` es `null` mientras el arranque no llega y cuando el
   * conjunto no se pudo resolver: en los dos casos se muestra todo, que es
   * exactamente lo de antes. La regla de las tres ramas vive en `lib/nav.ts`
   * y está probada ahí.
   */
  const { arranque: arranqueDelShell, error: errorDeArranque, recargar: recargarArranque } = useArranque();
  const rutaDelArranque = useRef(ruta);
  useEffect(() => {
    if (rutaDelArranque.current === ruta) return;
    rutaDelArranque.current = ruta;
    if (errorDeArranque) recargarArranque();
  }, [ruta, errorDeArranque, recargarArranque]);

  const nav = useMemo(
    () => destinosQuePuedeAbrir(todosLosDestinos, arranqueDelShell?.permisos ?? null),
    [todosLosDestinos, arranqueDelShell],
  );
  const navPaleta = useMemo(() => {
    if (!arranqueDelShell?.permisos) return [];
    const permisos = new Set(arranqueDelShell.permisos);
    const destinos = catalogo.nav ?? arranqueDelShell.modulos.flatMap((modulo) => modulo.nav);
    return destinos.filter(({ permission }) => permission && permisos.has(permission));
  }, [arranqueDelShell, catalogo.nav]);
  const ajusteDeRuta = ruta && esRutaDeConfiguracion(ruta) ? ruta : null;
  const directamenteAbierto = ajusteDeRuta !== null && ajusteDeRuta !== configuracionDirectaCerrada;
  const destinoConfiguracion = (eleccionConfiguracion?.origen === ruta && eleccionConfiguracion.tenant === tenant
    ? eleccionConfiguracion.destino : null)
    ?? (directamenteAbierto ? ajusteDeRuta : null);
  configuracionAbierta.current = destinoConfiguracion !== null;
  const permisosPendientes = Boolean(tenant && !arranqueDelShell && !errorDeArranque);
  const ajustesDisponibles = nav.filter(({ path }) => esRutaDeConfiguracion(path));
  const pagina = nav.find((item) => item.path === ruta || ruta?.startsWith(`${item.path}/`));
  const tituloMovil = sinMargen ? undefined
    : ruta === '/' ? 'Inicio' : (pagina?.label ?? 'IAxTi');
  /**
   * Y esta ruta, ¿se puede abrir? (#815)
   *
   * #814 sacó del menú los destinos sin permiso y con eso creímos haber
   * cerrado algo: no. Entrar por URL —un enlace pasado entre compañeros de
   * distinto rol, un favorito— montaba la pantalla igual, y ninguna `page.tsx`
   * comprueba nada, así que terminaba mostrando el 403 de su primera petición
   * como si el producto se hubiera roto.
   *
   * Va acá, una vez, y no en un `<ConPermiso>` por pantalla: la variante por
   * pantalla se puede olvidar en la siguiente, y de hecho se olvidó en las 31
   * que ya existen.
   *
   * `todosLosDestinos` y NO `nav`, que es el filtrado. Es el punto entero: con
   * el filtrado, «no tengo el permiso» y «ninguna entrada cubre esta ruta»
   * serían el mismo caso y la guarda no cerraría nada. La regla vive en
   * `lib/nav.ts` —las pruebas del web corren sin DOM— junto con la lista de
   * las cuatro rutas que a propósito no tienen regla.
   */
  const puerta = puedeAbrirLaRuta({
    destinos: todosLosDestinos,
    ruta,
    permisos: arranqueDelShell?.permisos ?? null,
  });
  const puertaDeAjustes = puedeAbrirLaRuta({
    destinos: todosLosDestinos,
    ruta: destinoConfiguracion,
    permisos: arranqueDelShell?.permisos ?? null,
  });

  function abrirConfiguracion(destino = 'perfil', desde?: HTMLElement | null) {
    if (destino !== 'perfil' && (!esRutaDeConfiguracion(destino) || !ajustesDisponibles.some(({ path }) => path === destino))) return false;
    if (!configuracionAbierta.current) retornoDeConfiguracion.current = desde ?? null;
    configuracionAbierta.current = true;
    setEleccionConfiguracion({ destino, origen: ruta, tenant });
    return true;
  }

  function cerrarConfiguracion(volverAInicio = true) {
    configuracionAbierta.current = false;
    setEleccionConfiguracion(null);
    if (!ajusteDeRuta) return;
    setConfiguracionDirectaCerrada(ajusteDeRuta);
    if (volverAInicio) router.replace('/');
  }

  function devolverFocoDeConfiguracion(evento: Event) {
    evento.preventDefault();
    if (focoDelegadoAlAsistente.current) {
      focoDelegadoAlAsistente.current = false;
      return;
    }
    const accesoVisible = Array.from(espacio.current?.querySelectorAll<HTMLElement>('[data-acceso-configuracion]') ?? [])
      .find((elemento) => elemento.getClientRects().length);
    const origen = retornoDeConfiguracion.current;
    retornoDeConfiguracion.current = null;
    const origenVisible = origen?.getClientRects().length && !origen.closest('[data-mobile="true"][data-state="closed"]');
    const expansorDesdePerfil = !origenVisible && origen?.dataset.accesoConfiguracion === 'perfil'
      && disparadorMenuMovil.current?.getClientRects().length ? disparadorMenuMovil.current : null;
    const foco = origenVisible ? origen : expansorDesdePerfil ?? accesoVisible ?? disparadorMenuMovil.current;
    foco?.focus({ preventScroll: true });
  }

  function abrirEnlacesDeAjustes(evento: MouseEvent<HTMLDivElement>) {
    if (evento.defaultPrevented || evento.button !== 0 || evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
    const boton = evento.target instanceof Element ? evento.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!boton || boton.hasAttribute('download') || (boton.target && boton.target !== '_self') || boton.dataset.noLeido === 'true') return;
    const href = boton.getAttribute('href');
    if (href?.startsWith('#') && destinoConfiguracion && boton.closest('[data-configuracion-negocio]')) {
      const seccion = document.getElementById(href.slice(1));
      if (seccion?.closest('[data-configuracion-negocio]')) {
        evento.preventDefault();
        seccion.scrollIntoView({ block: 'start' });
        seccion.focus({ preventScroll: true });
      }
      return;
    }
    const destino = new URL(boton.href);
    if (destino.origin !== window.location.origin || destino.search || destino.hash) return;
    if (abrirConfiguracion(destino.pathname, boton)) evento.preventDefault();
  }

  const contenidoActual = puerta.puede ? children : <SinPermiso que={puerta.destino.label} />;
  const contenidoConfiguracion = !destinoConfiguracion || destinoConfiguracion === 'perfil' ? null
    : permisosPendientes ? <p role="status" className="text-sm text-muted">Cargando la configuración…</p>
    : !puertaDeAjustes.puede ? <SinPermiso que={puertaDeAjustes.destino.label} />
    : destinoConfiguracion === ajusteDeRuta ? <Fragment key={tenant}>{contenidoActual}</Fragment>
    : <ContenidoConfiguracion key={tenant} ruta={destinoConfiguracion} />;

  return (
    <ContextoConfiguracion.Provider value={{
      destino: destinoConfiguracion,
      abrir: abrirConfiguracion,
      estaAbierta: estaAbiertaConfiguracion,
      cederAlAsistente: () => {
        focoDelegadoAlAsistente.current = true;
        cerrarConfiguracion(false);
      },
    }}>
      {/* La bandeja parte con la barra plegada para dar espacio a sus paneles.
          Cada modo conserva la elección de la persona durante la navegación. */}
      <SidebarProvider
        ref={espacio}
        open={preferenciasBarra[modoBarra] ?? !sinMargen}
        onOpenChange={(abierta) => setPreferenciasBarra((antes) => ({ ...antes, [modoBarra]: abierta }))}
        className={sinMargen ? 'pulso-workspace iaxti-espacio pulso-workspace-inbox' : 'pulso-workspace iaxti-espacio'}
        onClickCapture={abrirEnlacesDeAjustes}
        style={{ '--sidebar-width': '15rem', '--sidebar-width-icon': '3.25rem' } as CSSProperties}
      >
        <ProveedorAgenteGeneral>
          <Barra
            nav={nav}
            navPaleta={navPaleta}
            candados={candados}
            negocios={negocios}
            tenant={tenant}
            puedeVerEquipo={Boolean(arranqueDelShell?.permisos?.includes('users.read') && ajustesDisponibles.some(({ path }) => path === '/ajustes/equipo'))}
            alCerrarMenuMovil={devolverFocoAlMenuMovil}
          />
          <SidebarInset className="iaxti-cuerpo min-w-0">
            <SoporteAviso />
            <CabeceraMovil titulo={tituloMovil} nav={navPaleta} disparador={disparadorMenuMovil} />
            {/* Un menú vacío no puede ser el mensaje de error (#679). Antes
                la barra desaparecía y la pantalla no decía nada: quien la miraba
                concluía que el producto se rompió, que es lo que pasó el 27/09.
                Va acá, debajo de la cabecera y dentro del alto completo, para
                que también se vea en la bandeja —que va a ancho completo y sin
                contenedor—. */}
            {sinPoderPreguntar ? (
              <div className={sinMargen ? 'shrink-0 px-6 pt-3' : 'pulso-content mx-auto w-full max-w-[1400px] pt-3'}>
                <AvisoResultado persistente tono="warning">
                  No pudimos cargar el menú: ni desde el servidor ni desde este navegador. Lo que
                  estás viendo funciona igual, pero la barra va a estar vacía hasta que la API
                  vuelva a contestar.{' '}
                  <button type="button" className="underline" onClick={catalogo.reintentar}>
                    Reintentar
                  </button>
                </AvisoResultado>
              </div>
            ) : null}
            <div className={sinMargen
              ? 'iaxti-contenido-bandeja min-h-0 min-w-0 flex-1'
              : `pulso-content iaxti-contenido-web mx-auto w-full max-w-[1400px] ${ruta === '/' ? 'iaxti-contenido-inicio' : 'iaxti-contenido-vista'}`}>
              {/* El shell conserva las pestañas antes del contenido que
                  corresponda a la ruta activa (#387). */}
              {(directamenteAbierto || (ajusteDeRuta && destinoConfiguracion)) ? null : puerta.puede ? (
                <>
                  <PestanasAjustes items={nav} candados={candados} iconos={ICONOS} />
                  {children}
                </>
              ) : (
                /* En lugar de la página, no encima: montarla y taparla la
                   dejaría pedir sus datos igual —un 403 por petición en los
                   registros, y un parpadeo de contenido antes del aviso—. El
                   `p-6` es para la bandeja, que va a ancho completo y sin
                   contenedor: sin eso el panel quedaría pegado al borde. */
                <div className={sinMargen ? 'p-6' : ''}>
                  <SinPermiso que={puerta.destino.label} />
                </div>
              )}
            </div>
          </SidebarInset>
          <ConfiguracionNegocio
            destino={destinoConfiguracion}
            cambiar={abrirConfiguracion}
            cerrar={cerrarConfiguracion}
            negocios={negocios}
            items={permisosPendientes ? [] : ajustesDisponibles}
            candados={candados}
            iconos={ICONOS}
            onCloseAutoFocus={devolverFocoDeConfiguracion}
          >
            {contenidoConfiguracion}
          </ConfiguracionNegocio>
        </ProveedorAgenteGeneral>
      </SidebarProvider>
    </ContextoConfiguracion.Provider>
  );
}
