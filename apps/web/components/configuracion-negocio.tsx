'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Building2, ChevronRight, Lock, Search, Settings2, SunMoon, UserRound, X, type LucideIcon } from 'lucide-react';
import { getMode, setMode } from '@iaxti/ui';
import { Avatar, AvisosEnDialogo, Dialog, DialogContent, DialogDescription, DialogTitle, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, useSession } from '@iaxti/ui/react';
import { etiquetaDeConfiguracion, type NavItem } from '../lib/nav';
import { useSelectedTenant, type EstadoNegocios } from './tenant-switcher';
import styles from './configuracion-negocio.module.css';

const GRUPOS = ['Cuenta', 'Organización', 'Negocio', 'Conexiones'] as const;
type Grupo = typeof GRUPOS[number];

const GRUPO_POR_RUTA: Readonly<Record<string, Grupo>> = {
  '/ajustes/notificaciones': 'Cuenta',
  '/ajustes/equipo': 'Organización',
  '/ajustes/roles': 'Organización',
  '/ajustes/facturacion': 'Organización',
  '/ajustes/auditoria': 'Organización',
  '/ajustes/canales': 'Conexiones',
  '/ajustes/pagos': 'Conexiones',
};

const ETIQUETA_POR_RUTA: Readonly<Record<string, string>> = {
  '/ajustes/integraciones': 'Centro de integraciones',
  '/ajustes/ia/detalle': 'IA',
};

const PRIMEROS_POR_GRUPO: Readonly<Record<string, number>> = {
  '/ajustes/bandeja': -2,
  '/ajustes/ia/detalle': -1,
  '/ajustes/integraciones': -1,
};

const TERMINOS_POR_RUTA: Readonly<Record<string, string>> = {
  '/ajustes/auditoria': 'actividad registros historial exportar cadena',
  '/ajustes/automatizaciones': 'reglas secuencias seguimiento rubro',
  '/ajustes/bandeja': 'asignación horario SLA atajos respuestas retención archivo',
  '/ajustes/campos': 'personalizados propios datos',
  '/ajustes/equipo': 'miembros usuarios invitar invitaciones',
  '/ajustes/facturacion': 'plan facturas ciclo suscripción',
  '/ajustes/ia/detalle': 'asistentes proveedor consumo modelo autonomía evaluaciones resultados',
  '/ajustes/notificaciones': 'avisos dispositivo correo',
  '/ajustes/roles': 'permisos acceso clonar',
};

interface Opcion {
  destino: string;
  etiqueta: string;
  busqueda: string;
  grupo: Grupo;
  Icono: LucideIcon;
}

function normalizar(texto: string) {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

function destinoDe(item: NavItem, iconos: ConfiguracionNegocioProps['iconos']): Opcion {
  const grupo = GRUPO_POR_RUTA[item.path] ?? (item.seccion === 'Integraciones' ? 'Conexiones' : 'Negocio');
  const etiqueta = ETIQUETA_POR_RUTA[item.path] ?? etiquetaDeConfiguracion(item);
  const palabrasRuta = item.path.replace(/^\/ajustes\//, '').replace(/[-/]/g, ' ');
  return {
    destino: item.path,
    etiqueta,
    busqueda: normalizar([etiqueta, item.label, item.seccion, grupo, palabrasRuta, TERMINOS_POR_RUTA[item.path]].join(' ')),
    grupo,
    Icono: iconos[item.path] ?? Settings2,
  };
}

function PerfilDeConfiguracion({ negocios }: { negocios: EstadoNegocios }) {
  const { session } = useSession();
  const tenant = useSelectedTenant();
  const correo = session?.user.email;
  const metadata = session?.user.user_metadata;
  const alias = [metadata?.full_name, metadata?.name, metadata?.display_name]
    .find((valor): valor is string => typeof valor === 'string' && Boolean(valor.trim()));
  const nombre = alias?.trim();
  const identificador = correo?.split('@')[0];
  const [tema, setTema] = useState<'dia' | 'noche'>('dia');
  const negocioActual = negocios.negocios.find(({ tenantId }) => tenantId === tenant);

  useEffect(() => setTema(getMode()), []);

  return (
    <div className={styles.perfil}>
      <header>
        <h2>Perfil</h2>
        <p>Tu cuenta y la apariencia de IAxTi.</p>
      </header>

      <section className={styles.bloquePerfil} aria-labelledby="configuracion-tu-cuenta">
        <h3 id="configuracion-tu-cuenta">Tu cuenta</h3>
        <div className={styles.tarjetaPerfil}>
          <Avatar nombre={nombre || identificador} size="chico" className={styles.avatarPerfil} />
          <div className={styles.datosPerfil}>
            <p>{nombre || correo || 'Cuenta IAxTi'}</p>
            {nombre && correo && <p className={styles.secundario}>{correo}</p>}
          </div>
        </div>
      </section>

      <section className={styles.bloquePerfil} aria-labelledby="configuracion-preferencias">
        <h3 id="configuracion-preferencias">Preferencias</h3>
        <div className={styles.tarjetaPerfil}>
          <SunMoon className={styles.iconoPerfil} aria-hidden="true" />
          <div className={styles.datosPerfil}>
            <label htmlFor="configuracion-tema">Tema</label>
            <p className={styles.secundario}>Se guarda en este navegador.</p>
          </div>
          <Select value={tema} onValueChange={(seleccion) => {
            const valor = seleccion === 'noche' ? 'noche' : 'dia';
            setMode(valor);
            setTema(valor);
          }}>
            <SelectTrigger id="configuracion-tema" className={styles.controlTema}><SelectValue /></SelectTrigger>
            <SelectContent className={styles.menuTema} align="end" sideOffset={4}>
              <SelectItem value="dia">Claro</SelectItem>
              <SelectItem value="noche">Oscuro</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>

      <section className={styles.bloquePerfil} aria-labelledby="configuracion-espacio">
        <h3 id="configuracion-espacio">Espacio de trabajo actual</h3>
        <div className={styles.tarjetaPerfil}>
          {negocioActual ? (
            <>
              <Building2 className={styles.iconoPerfil} aria-hidden="true" />
              <div className={styles.datosPerfil}>
                <p>{negocioActual.tenantName}</p>
                <p className={styles.secundario}>Tu negocio seleccionado</p>
              </div>
              <span className={styles.rol}>{negocioActual.roleName}</span>
            </>
          ) : negocios.estado === 'error' ? (
            <>
              <p className={styles.secundario}>No pudimos leer tu espacio de trabajo.</p>
              <button type="button" className={styles.reintentar} onClick={negocios.reintentar}>Reintentar</button>
            </>
          ) : negocios.estado === 'cargando' ? (
            <p role="status" className={styles.secundario}>Cargando espacio de trabajo…</p>
          ) : <p className={styles.secundario}>Elige un negocio en el menú de perfil.</p>}
        </div>
      </section>
    </div>
  );
}

export interface ConfiguracionNegocioProps {
  destino: string | null;
  cambiar: (destino: string) => void;
  cerrar: () => void;
  negocios: EstadoNegocios;
  items: NavItem[];
  candados: ReadonlySet<string>;
  iconos: Readonly<Record<string, LucideIcon>>;
  onCloseAutoFocus?: (evento: Event) => void;
  children?: ReactNode;
}

export function ConfiguracionNegocio({ destino, cerrar, onCloseAutoFocus, ...props }: ConfiguracionNegocioProps) {
  const ventana = useRef<HTMLDivElement>(null);

  return (
    <Dialog open={destino !== null} onOpenChange={(abierto) => { if (!abierto) cerrar(); }}>
      <DialogContent
        ref={ventana}
        data-configuracion-negocio="true"
        className={styles.ventana}
        overlayClassName={styles.velo}
        onOpenAutoFocus={(evento) => {
          const cerrarVentana = ventana.current?.querySelector<HTMLElement>(':scope > button[aria-label="Cerrar"]');
          if (cerrarVentana) {
            evento.preventDefault();
            cerrarVentana.focus({ preventScroll: true });
          }
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {destino !== null && (
          <AvisosEnDialogo>
            <ContenidoConfiguracion {...props} destino={destino} />
          </AvisosEnDialogo>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ContenidoConfiguracion({ destino, cambiar, negocios, items, candados, iconos, children }: Pick<
  ConfiguracionNegocioProps, 'cambiar' | 'negocios' | 'items' | 'candados' | 'iconos' | 'children'
> & { destino: string }) {
  const [consulta, setConsulta] = useState('');
  const [viendoContenido, setViendoContenido] = useState(destino !== 'perfil');
  const buscador = useRef<HTMLInputElement>(null);
  const navegacion = useRef<HTMLElement>(null);
  const contenido = useRef<HTMLElement>(null);
  const focoTrasEnlace = useRef<string | null>(null);
  const seccionInicialAplicada = useRef<string | null>(null);
  const liberarAncla = useRef<(() => void) | null>(null);
  const opciones: Opcion[] = [
    { destino: 'perfil', etiqueta: 'Perfil', busqueda: 'perfil cuenta preferencias tema negocio', grupo: 'Cuenta', Icono: UserRound },
    ...items.map((item) => destinoDe(item, iconos)).sort(
      (a, b) => (PRIMEROS_POR_GRUPO[a.destino] ?? 0) - (PRIMEROS_POR_GRUPO[b.destino] ?? 0),
    ),
  ];
  const activa = opciones.find((item) => item.destino === destino);
  const terminos = normalizar(consulta).split(/\s+/).filter(Boolean);
  const gruposVisibles = GRUPOS.flatMap((grupo) => {
    const agrupadas = opciones.filter((opcion) => opcion.grupo === grupo && terminos.every((termino) => opcion.busqueda.includes(termino)));
    return agrupadas.length > 0 ? [{ grupo, agrupadas }] : [];
  });

  useEffect(() => {
    contenido.current?.scrollTo({ top: 0, left: 0 });
    navegacion.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
    if (focoTrasEnlace.current === destino) {
      focoTrasEnlace.current = null;
      contenido.current?.focus({ preventScroll: true });
    }
    return () => liberarAncla.current?.();
  }, [destino]);

  useEffect(() => {
    const { pathname, hash } = window.location;
    const panel = contenido.current;
    if (pathname !== destino || !hash || seccionInicialAplicada.current === hash) return;
    const seccion = document.getElementById(hash.slice(1));
    if (!seccion || !panel?.contains(seccion)) return;
    seccionInicialAplicada.current = hash;
    seccion.scrollIntoView({ block: 'start' });
    seccion.focus({ preventScroll: true });

    // Las vistas anteriores al ancla pueden crecer cuando llegan sus datos.
    const recalibrar = new ResizeObserver(() => {
      if (document.activeElement === seccion) seccion.scrollIntoView({ block: 'start' });
      else liberar();
    });
    const acciones = ['pointerdown', 'wheel', 'keydown'] as const;
    function liberar() {
      recalibrar.disconnect();
      acciones.forEach((accion) => panel?.removeEventListener(accion, liberar));
      liberarAncla.current = null;
    }
    recalibrar.observe(seccion.parentElement ?? seccion);
    acciones.forEach((accion) => panel.addEventListener(accion, liberar, { passive: true }));
    liberarAncla.current = liberar;
  }, [destino, children]);

  function seleccionar(ruta: string) {
    cambiar(ruta);
    setViendoContenido(true);
    requestAnimationFrame(() => {
      if (!navegacion.current?.getClientRects().length) contenido.current?.focus({ preventScroll: true });
    });
  }

  function volver() {
    setViendoContenido(false);
    requestAnimationFrame(() => {
      const opcion = navegacion.current?.querySelector<HTMLButtonElement>('button[aria-current="page"]')
        ?? navegacion.current?.querySelector<HTMLButtonElement>('button');
      opcion?.scrollIntoView({ block: 'nearest' });
      opcion?.focus({ preventScroll: true });
    });
  }

  return (
    <>
      <header className={styles.cabecera} data-vista-movil={viendoContenido ? 'contenido' : 'secciones'}>
        {viendoContenido && (
          <button type="button" className={styles.volver} onClick={volver} aria-label="Volver a las secciones de configuración">
            <ArrowLeft size={17} aria-hidden="true" />
          </button>
        )}
        <Settings2 size={17} strokeWidth={1.7} className={styles.iconoCabecera} aria-hidden="true" />
        <DialogTitle className={styles.titulo}>Configuración</DialogTitle>
        <DialogDescription className="sr-only">Perfil y ajustes del negocio.</DialogDescription>
        {activa && <span className={styles.seccionActual} aria-hidden="true">
          <ChevronRight size={13} />
          <span>{activa.etiqueta}</span>
        </span>}
      </header>

      <div className={styles.cuerpo} data-vista-movil={viendoContenido ? 'contenido' : 'secciones'}>
        <aside className={styles.barra}>
          <div className={styles.busqueda} role="search" aria-label="Buscar en Configuración">
            <Search size={15} aria-hidden="true" />
            <Input
              ref={buscador}
              type="search"
              aria-label="Buscar en Configuración"
              placeholder="Buscar en Configuración"
              value={consulta}
              onChange={(evento) => setConsulta(evento.target.value)}
              onKeyDown={(evento) => {
                const primero = gruposVisibles[0]?.agrupadas[0];
                if (evento.key === 'Enter' && primero && !evento.nativeEvent.isComposing) {
                  evento.preventDefault();
                  seleccionar(primero.destino);
                }
              }}
            />
            {consulta && <button type="button" className={styles.limpiar}
              aria-label="Limpiar búsqueda de ajustes" onClick={() => {
                setConsulta('');
                buscador.current?.focus();
              }}>
              <X size={14} aria-hidden="true" />
            </button>}
          </div>

          <nav ref={navegacion} aria-label="Secciones de configuración" className={styles.navegacion}>
            {gruposVisibles.length === 0 && <p role="status" className={styles.sinResultados}>No hay ajustes con ese nombre.</p>}
            {gruposVisibles.map(({ grupo, agrupadas }) => (
                <div className={styles.grupo} key={grupo}>
                  <p>{grupo}</p>
                  <ul aria-label={grupo}>
                    {agrupadas.map(({ destino: ruta, etiqueta, Icono }) => (
                      <li key={ruta}>
                        <button
                          type="button"
                          className={styles.opcion}
                          aria-current={ruta === destino ? 'page' : undefined}
                          onClick={() => seleccionar(ruta)}
                        >
                          <Icono size={16} strokeWidth={1.65} aria-hidden="true" />
                          <span>{etiqueta}</span>
                          {candados.has(ruta) && <Lock size={12} className={styles.candado} aria-label="Incluido en un plan superior" />}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
            ))}
          </nav>
        </aside>

        <section ref={contenido} className={`${styles.contenido} pulso-content`} tabIndex={-1}
          aria-label={activa?.etiqueta ?? 'Ajustes'}
          onClickCapture={(evento) => {
            if (!evento.defaultPrevented || !(evento.target instanceof Element)) return;
            const href = evento.target.closest('a[href]')?.getAttribute('href');
            if (href?.startsWith('/ajustes/') && href !== destino) focoTrasEnlace.current = href;
          }}>
          {destino === 'perfil' ? <PerfilDeConfiguracion negocios={negocios} />
            : children ?? <p className={styles.sinResultados}>Selecciona un ajuste disponible.</p>}
        </section>
      </div>
    </>
  );
}
