'use client';

import { AtSign, Bell, CheckCheck, Clock3, CreditCard, ListTodo, MessageSquare, Settings2, ShieldAlert, Sparkles, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AvisoResultado, Button, DropdownMenu, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
  EstadoVacio, Skeleton, toast, useSession,
} from '@iaxti/ui/react';
import { useArranque } from './arranque';
import { useSelectedTenant } from './tenant-switcher';
import { ApiError, apiFetch, avisoDe, type Aviso } from '../lib/api';
import { AvisoDeCarga } from './aviso-de-carga';
import type { Carga } from './use-carga';
import { useConfiguracion } from './configuracion-contexto';
import estilos from './campana.module.css';

export interface AvisoDto {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  groupCount: number;
  readAt: string | null;
  createdAt: string;
}
export interface AvisosDto { items: AvisoDto[]; unread: number }
type CargaDeAvisos = Carga<AvisosDto> | { estado: 'modulo-apagado' };
const ICONO_DE_AVISO: Record<string, LucideIcon> = {
  conversacion_sin_dueno: MessageSquare,
  sla_vencido: Clock3,
  mencion: AtSign,
  tarea_vencida: ListTodo,
  cuota_ia: Sparkles,
  calidad_numero: ShieldAlert,
  pago_recibido: CreditCard,
  estado_cuenta: ShieldAlert,
};

export function Campana() {
  const { session } = useSession();
  const tenant = useSelectedTenant();
  // Un cambio de negocio O de sesión descarta datos y peticiones anteriores.
  return session && tenant
    ? <CampanaDelNegocio key={`${tenant}|${session.access_token}`} tenant={tenant} />
    : null;
}

function CampanaDelNegocio({ tenant }: { tenant: string }) {
  const configuracion = useConfiguracion();
  const [abierta, setAbierta] = useState(false);
  const [separacionLateral, setSeparacionLateral] = useState<number | null>(null);
  const disparador = useRef<HTMLButtonElement>(null);
  const destinoConfiguracion = configuracion?.destino;
  useEffect(() => {
    if (destinoConfiguracion) setAbierta(false);
  }, [destinoConfiguracion]);
  useLayoutEffect(() => {
    if (!abierta) return;
    const boton = disparador.current;
    const barra = boton?.closest('.iaxti-rail');
    if (!boton || !barra) {
      setSeparacionLateral(null);
      return;
    }

    const medir = () => {
      const espacio = barra.getBoundingClientRect().right - boton.getBoundingClientRect().right;
      setSeparacionLateral(Math.max(0, espacio) + 8);
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(barra);
    observador.observe(boton);
    return () => observador.disconnect();
  }, [abierta]);
  const { session, config } = useSession();
  const { arranque, error: errorDeArranque } = useArranque();
  const pieza = arranque?.avisos;
  const [carga, setCarga] = useState<CargaDeAvisos>({ estado: 'cargando' });
  const [ultimoDato, setUltimoDato] = useState<AvisosDto | null>(null);
  const [recargando, setRecargando] = useState(false);
  const [marcando, setMarcando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const pedido = useRef(0);
  const pendiente = useRef<AbortController | null>(null);
  const vigente = useRef(true);

  useEffect(() => {
    vigente.current = true;
    return () => {
      vigente.current = false;
      pendiente.current?.abort();
    };
  }, []);

  const cargar = useCallback(async () => {
    if (!session) return false;
    const turno = ++pedido.current;
    pendiente.current?.abort();
    const controller = new AbortController();
    pendiente.current = controller;
    setRecargando(true);
    try {
      const dato = await apiFetch<AvisosDto>(config, session, tenant, '/notifications', { signal: controller.signal });
      if (!vigente.current || turno !== pedido.current || controller.signal.aborted) return false;
      setUltimoDato(dato);
      setCarga({ estado: 'ok', dato });
      return true;
    } catch (e) {
      if (!vigente.current || turno !== pedido.current || controller.signal.aborted) return false;
      if (e instanceof ApiError && (e.status === 403 || e.code === 'MODULE_DISABLED')) {
        // Si se revocó el acceso, tampoco se conserva la última lista privada.
        setUltimoDato(null);
        setAviso(null);
        setCarga({ estado: e.code === 'MODULE_DISABLED' ? 'modulo-apagado' : 'sin-permiso' });
      } else {
        // El fallo del refresco se ve SIN borrar los avisos ya recibidos.
        setCarga({ estado: 'falla', aviso: avisoDe(e) });
      }
      return false;
    } finally {
      if (vigente.current && turno === pedido.current) setRecargando(false);
    }
  }, [config, session, tenant]);

  useEffect(() => {
    // El arranque evita duplicar la llamada inicial (#761). Si falló, la ruta
    // propia recupera esta pieza y conserva el error estructurado de la API.
    if (!pieza && errorDeArranque === null) return;
    if (!pieza || pieza.estado === 'falla') {
      void cargar();
      return;
    }
    pedido.current++;
    pendiente.current?.abort();
    setRecargando(false);
    if (pieza.estado === 'ok') {
      const dato = pieza.dato as AvisosDto;
      setUltimoDato(dato);
      setCarga({ estado: 'ok', dato });
    } else {
      setUltimoDato(null);
      setAviso(null);
      setCarga({ estado: pieza.estado });
    }
  }, [pieza, errorDeArranque, cargar]);

  const sinAcceso = carga.estado === 'sin-permiso' || carga.estado === 'modulo-apagado';
  useEffect(() => {
    if (sinAcceso) return;
    const timer = setInterval(() => void cargar(), 60_000);
    return () => clearInterval(timer);
  }, [cargar, sinAcceso]);

  const marcar = async (ids?: string[]): Promise<boolean> => {
    if (!session || marcando || sinAcceso) return false;
    setMarcando(true);
    setAviso(null);
    try {
      await apiFetch(config, session, tenant, '/notifications/read', {
        method: 'POST', body: JSON.stringify(ids ? { ids } : {}),
      });
      if (!vigente.current) return false;
      const actualizado = await cargar();
      return actualizado && vigente.current;
    } catch (e) {
      if (!vigente.current) return false;
      if (e instanceof ApiError && e.status === 403) {
        pendiente.current?.abort();
        pedido.current++;
        setUltimoDato(null);
        setRecargando(false);
        setCarga({ estado: e.code === 'MODULE_DISABLED' ? 'modulo-apagado' : 'sin-permiso' });
        return false;
      }
      const fallo = avisoDe(e);
      setAviso(fallo);
      // Sigue siendo visible si el enlace del aviso cierra el desplegable.
      toast.error(fallo.texto, { description: fallo.rastro ?? undefined });
      return false;
    } finally {
      if (vigente.current) setMarcando(false);
    }
  };

  const dato = carga.estado === 'ok' ? carga.dato : ultimoDato;
  const unread = dato?.unread ?? 0;
  const items = dato?.items ?? [];

  return (
    <DropdownMenu open={abierta} onOpenChange={setAbierta}>
      <DropdownMenuTrigger asChild>
        <Button ref={disparador} variant="fantasma" size="icono" aria-label={`Avisos${unread ? `, ${unread} sin leer` : ''}`} className="relative pulso-topbar-icon-btn rounded-full border border-line bg-raised hover:bg-rest">
          <Bell className="size-4 text-ink" aria-hidden />
          {unread > 0 && <span className={estilos.contador} aria-hidden="true">{unread.toLocaleString('es-CL')}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={separacionLateral === null ? 'bottom' : 'right'}
        align={separacionLateral === null ? 'end' : 'start'}
        sideOffset={separacionLateral ?? 6}
        collisionPadding={8}
        className={estilos.panel}
        onCloseAutoFocus={(e) => {
          if (configuracion?.estaAbierta()) e.preventDefault();
        }}
        onKeyDownCapture={(e) => {
          // El menú de Radix recorre sus ítems con flechas. Tab también
          // debe alcanzar las acciones nativas del panel.
          if (e.key !== 'Tab') return;
          const controles = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)'))
            .filter((el) => el.getAttribute('aria-disabled') !== 'true');
          if (!controles.length) return;
          e.preventDefault();
          e.stopPropagation();
          const actual = controles.indexOf(document.activeElement as HTMLElement);
          const siguiente = actual < 0 ? (e.shiftKey ? controles.length - 1 : 0)
            : (actual + (e.shiftKey ? -1 : 1) + controles.length) % controles.length;
          controles[siguiente].focus();
        }}
      >
        <div className={estilos.cabecera}>
          <DropdownMenuLabel className={estilos.titulo}><Bell aria-hidden="true" /> Avisos</DropdownMenuLabel>
          {unread > 0 && (
            <DropdownMenuItem asChild disabled={marcando || recargando} onSelect={(e) => { e.preventDefault(); void marcar(); }}>
              <Button variant="fantasma" size="chico" className={estilos.marcar} disabled={marcando || recargando}>
                <CheckCheck aria-hidden="true" /> {marcando ? 'Marcando…' : 'Marcar todo leído'}
              </Button>
            </DropdownMenuItem>
          )}
        </div>
        <section aria-label="Lista de avisos" aria-busy={carga.estado === 'cargando' || recargando} className={estilos.lista}>
          {carga.estado === 'cargando' && <div role="status" aria-label="Cargando avisos" className="flex flex-col gap-3 p-3">
            {[0, 1, 2].map((fila) => <div key={fila} className="flex flex-col gap-2"><Skeleton className="h-5 w-3/4" /><Skeleton className="h-4 w-full" /></div>)}
          </div>}
          {carga.estado === 'modulo-apagado' && <p className="p-3 text-sm text-muted">Los avisos están desactivados en la plataforma.</p>}
          {carga.estado !== 'modulo-apagado' && <AvisoDeCarga carga={carga} onReintentar={() => void cargar()} sinPermiso="No tienes permiso para ver los avisos. Pide acceso a quien administra tu negocio." />}
          {aviso && <AvisoResultado tono="error" persistente>{aviso.texto}{aviso.rastro && <span className="dato mt-1 block text-rotulo">{aviso.rastro}</span>}</AvisoResultado>}
          {dato && items.length === 0 && (
            <EstadoVacio
              compacto
              className={estilos.vacio}
              titulo="Nada nuevo por ahora"
              descripcion="Aquí aparecerán las menciones, tareas y novedades de tu negocio."
              accion={{ etiqueta: 'Configurar avisos', href: '/ajustes/notificaciones', icono: <Settings2 /> }}
            />
          )}
          {dato && items.length > 0 && (
            <ul>
              {items.map((n) => {
                const Icono = ICONO_DE_AVISO[n.type] ?? Bell;
                return (
                  <li key={n.id}>
                    <DropdownMenuItem asChild onSelect={(e) => e.preventDefault()}>
                      <a
                        href={n.link ?? '#'}
                        className={estilos.aviso}
                        data-no-leido={!n.readAt || undefined}
                        onClick={(e) => {
                          if (n.readAt) return;
                          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
                            // Conserva la apertura nueva y deja visible un fallo acá.
                            void marcar([n.id]);
                            return;
                          }
                          // Si falla el guardado, el enlace queda disponible para reintentar.
                          e.preventDefault();
                          void marcar([n.id]).then((ok) => {
                            if (!ok) return;
                            if (n.link && configuracion?.abrir(n.link, disparador.current)) return;
                            window.location.assign(n.link ?? '#');
                          });
                        }}
                      >
                        <Icono className={estilos.iconoAviso} aria-hidden="true" />
                        <span className={estilos.contenidoAviso}>
                          <span className={estilos.asunto}>
                            <span>{n.title}</span>
                            {n.groupCount > 1 && <span className={estilos.cantidad}>×{n.groupCount}</span>}
                          </span>
                          {n.body && <span className={estilos.mensaje}>{n.body}</span>}
                        </span>
                      </a>
                    </DropdownMenuItem>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
