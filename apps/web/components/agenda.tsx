'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type Ref } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AvisoResultado, Badge, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader,
  DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, EncabezadoDePagina,
  Input, Label, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger, useSession, type BadgeRole,
} from '@iaxti/ui/react';
import {
  ArrowLeft, Bell, CalendarClock, CalendarDays, CalendarX, Check, ChevronLeft, ChevronRight,
  Ellipsis, List, RefreshCw, UserCheck, UserX, X,
} from 'lucide-react';
import { useSelectedTenant } from './tenant-switcher';
import { useArranque } from './arranque';
import { GoogleCalendarConnection } from './google-calendar';
import { RecordatoriosDeCita } from './recordatorios-de-cita';
import { HorariosDeAtencion } from './horarios-de-atencion';
import { DiasCerrados } from './dias-cerrados';
import { DarUnaHora } from './dar-una-hora';
import { PorQueSeCancelan } from './por-que-se-cancelan';
import { SinPermiso } from './sin-permiso';
import { ApiError, apiFetch, avisoDe, type Aviso, type CitaDto } from '../lib/api';
import diseno from './encabezado-de-trabajo.module.css';
import estilos from './agenda-vista.module.css';

// La agenda (#58, SPEC §16): las citas de la semana y qué pasó con cada una.
//
// La API existía completa —disponibilidad, huecos, agendar, cambiar estado—
// y no había pantalla: el manifiesto ofrecía "Agenda" en el menú y llevaba a
// un 404.
//
// Lo que se puede hacer acá sale de la MÁQUINA DE ESTADOS del dominio, no de
// lo que a mí me parezca: una cita atendida no "se arregla" cambiándole el
// estado, se agenda otra. Si el dominio lo prohíbe, el botón no está.

const ETIQUETA: Record<CitaDto['status'], { texto: string; rol: BadgeRole }> = {
  proposed: { texto: 'Propuesta', rol: 'warn' },
  confirmed: { texto: 'Confirmada', rol: 'action' },
  reminded: { texto: 'Avisada', rol: 'action' },
  attended: { texto: 'Vino', rol: 'good' },
  no_show: { texto: 'No llegó', rol: 'bad' },
  cancelled: { texto: 'Cancelada', rol: 'neutral' },
  rescheduled: { texto: 'Reagendada', rol: 'neutral' },
};

/**
 * Las mismas transiciones que `domain/estado.ts` permite.
 *
 * Duplicarlas acá es una copia, y las copias se desincronizan. Pero la
 * alternativa —pedirle al servidor qué botones mostrar— es un viaje de ida y
 * vuelta por cada fila. El servidor sigue siendo quien manda: si esta lista
 * se equivoca, la API rechaza igual y el aviso lo dice.
 */
/**
 * Dónde aparece «Mover» (#836).
 *
 * Los mismos tres que el caso de uso acepta. Una cita cancelada o que ya
 * ocurrió no se mueve —mover una `attended` reescribiría cuándo pasó algo que
 * pasó—, y mostrar un botón que el servidor va a rechazar es peor que no
 * mostrarlo: enseña que el producto falla donde en realidad está cuidando algo.
 */
const SE_PUEDE_MOVER = new Set<CitaDto['status']>(['proposed', 'confirmed', 'reminded']);

const ACCIONES_ESTADO = {
  confirmed: { texto: 'Confirmar', Icono: Check },
  attended: { texto: 'Vino', Icono: UserCheck },
  no_show: { texto: 'No llegó', Icono: UserX },
  cancelled: { texto: 'Cancelar', Icono: X },
};

const SIGUIENTES: Record<CitaDto['status'], Array<keyof typeof ACCIONES_ESTADO>> = {
  proposed: ['confirmed', 'cancelled'],
  confirmed: ['attended', 'no_show', 'cancelled'],
  reminded: ['attended', 'no_show', 'cancelled'],
  attended: [],
  no_show: [],
  cancelled: [],
  rescheduled: [],
};

function dia(iso: string): string {
  return new Date(iso).toLocaleDateString('es-CL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

/**
 * El día local de la cita como clave `YYYY-MM-DD`, igual al de la celda
 * en que se muestra, incluso cuando la fecha en UTC ya es otra.
 */
function claveDia(iso: string): string {
  const d = new Date(iso);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/** Cómo se pinta la píldora de una cita dentro del día, por el rol de su
    estado: fondo soft y texto del rol, igual que las etiquetas (Mesón). */
const PILSITA: Record<BadgeRole, string> = {
  action: 'bg-action-soft text-action-text',
  info: 'bg-action-soft text-action-text',
  good: 'bg-good-soft text-good-text',
  warn: 'bg-warn-soft text-warn-text',
  bad: 'bg-bad-soft text-bad-text',
  neutral: 'bg-rest text-muted',
};

/**
 * La grilla del mes: desde la primera celda (el lunes de la semana que
 * contiene el día 1 — es-CL empieza la semana el lunes) hasta la última (el
 * domingo de la semana que contiene el fin de mes), en filas completas de 7.
 * Las dos puntas son a la vez lo que la grilla pinta y lo que la API pide:
 * pedido y mostrado no pueden descuar porque salen del mismo cálculo.
 */
function grillaDe(ancla: Date): { inicio: Date; fin: Date; celdas: Date[] } {
  const y = ancla.getFullYear();
  const m = ancla.getMonth();
  const offset = (new Date(y, m, 1).getDay() + 6) % 7; // lunes primero
  const diasMes = new Date(y, m + 1, 0).getDate();
  const filas = Math.ceil((offset + diasMes) / 7);
  const inicio = new Date(y, m, 1 - offset);
  const celdas = Array.from({ length: filas * 7 }, (_, i) => new Date(y, m, 1 - offset + i));
  // El fin EXCLUYENTE (la medianoche después de la última celda): la API
  // recibe desde/hasta y la celda final queda adentro, no en el borde.
  const fin = new Date(y, m, 1 - offset + filas * 7);
  return { inicio, fin, celdas };
}

function TablaCitas({
  citas, tabla, moviendo, puedeAgendar, origenDialogo, onCambiar, onCancelar, onMover,
}: {
  citas: CitaDto[];
  tabla: Ref<HTMLTableElement>;
  moviendo: string | null;
  puedeAgendar: boolean;
  origenDialogo: { current: string | null };
  onCambiar: (cita: CitaDto, a: CitaDto['status']) => void;
  onCancelar: (cita: CitaDto) => void;
  onMover: (cita: CitaDto) => void;
}) {
  return (
    // En móvil las filas cambian a CSS Grid. Los roles conservan la semántica
    // de tabla en los navegadores que la pierden al cambiar display.
    <table ref={tabla} className={estilos.tabla} aria-label="Citas" role="table">
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader" className={estilos.colFecha}>Fecha</th>
          <th scope="col" role="columnheader" className={estilos.colHora}>Hora</th>
          <th scope="col" role="columnheader">Cita</th>
          <th scope="col" role="columnheader" className={estilos.colEstado}>Estado</th>
          <th scope="col" role="columnheader" className={estilos.colAcciones}><span className="sr-only">Acciones</span></th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {citas.map((cita) => {
          const acciones = SIGUIENTES[cita.status];
          const puedeMover = SE_PUEDE_MOVER.has(cita.status);
          const titulo = cita.title ?? 'Sin título';
          return (
            <tr key={cita.id} data-cita-id={cita.id} role="row" className={estilos.fila}>
              <td role="cell" className={estilos.fecha}>
                <time dateTime={cita.startsAt}>
                  {new Date(cita.startsAt).toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' })}
                </time>
              </td>
              <td role="cell" className={estilos.hora}>
                <time dateTime={cita.startsAt}>{hora(cita.startsAt)}</time>
                {' – '}<time dateTime={cita.endsAt}>{hora(cita.endsAt)}</time>
              </td>
              <td role="cell" className={estilos.cita}>
                <a href={`/contactos/${cita.contactId}`}>{titulo}</a>
                {cita.status === 'cancelled' && cita.cancelReason && <p className={estilos.ayuda}>{cita.cancelReason}</p>}
                {cita.googleSyncError && <p className={estilos.aviso}>{cita.googleSyncError}</p>}
                {cita.avisoError && <p className={estilos.aviso}>{cita.avisoError}</p>}
              </td>
              <td role="cell" className={estilos.celdaEstado}>
                <Badge role={ETIQUETA[cita.status].rol} className={estilos.estado}>
                  <span aria-hidden="true" />{ETIQUETA[cita.status].texto}
                </Badge>
              </td>
              <td role="cell" className={estilos.acciones}>
                {puedeAgendar && (puedeMover || acciones.length > 0) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="fantasma" size="icono" className={estilos.disparador} aria-label={`Acciones de cita de ${titulo}`}>
                        <Ellipsis aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className={estilos.menu}
                      onCloseAutoFocus={(evento) => {
                        if (origenDialogo.current === cita.id) evento.preventDefault();
                      }}
                    >
                      {puedeMover && (
                        <DropdownMenuItem className={estilos.opcion} disabled={Boolean(moviendo)} onSelect={() => onMover(cita)}>
                          <CalendarClock aria-hidden="true" /> Mover
                        </DropdownMenuItem>
                      )}
                      {acciones.map((estado) => {
                        const { texto, Icono } = ACCIONES_ESTADO[estado];
                        return (
                          <DropdownMenuItem key={estado} className={estilos.opcion} disabled={Boolean(moviendo)}
                            onSelect={() => estado === 'cancelled' ? onCancelar(cita) : onCambiar(cita, estado)}>
                            <Icono aria-hidden="true" /> {texto}
                          </DropdownMenuItem>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

type ErrorDeCarga = { sinPermiso: true } | { sinPermiso: false; aviso: Aviso };

function errorDeCarga(err: unknown): ErrorDeCarga {
  return err instanceof ApiError && err.status === 403 ? { sinPermiso: true } : { sinPermiso: false, aviso: avisoDe(err) };
}

function AvisoDeCarga({ error, reintentar }: { error: ErrorDeCarga; reintentar: () => void }) {
  if (error.sinPermiso) return <SinPermiso que="La Agenda" />;
  return <div className={estilos.error}>
    <AvisoResultado tono="error" persistente>
      {error.aviso.texto}
      {error.aviso.rastro && <p className="dato text-rotulo text-muted">{error.aviso.rastro}</p>}
    </AvisoResultado>
    <Button variant="fantasma" size="chico" className={diseno.accion} onClick={reintentar}><RefreshCw aria-hidden="true" /> Reintentar</Button>
  </div>;
}

export function Agenda() {
  const tenant = useSelectedTenant();
  const { session } = useSession();
  return tenant ? <AgendaDelNegocio key={`${tenant}|${session?.user?.id ?? ''}`} tenant={tenant} /> : <section className={estilos.agenda}>
    <EncabezadoDePagina titulo="Agenda" className={estilos.encabezado} />
    <p className="text-sm text-muted">Elige un negocio en el selector.</p>
  </section>;
}

function AgendaDelNegocio({ tenant }: { tenant: string }) {
  const { config, session } = useSession();
  const { arranque } = useArranque();
  const puedeAgendar = Boolean(arranque?.permisos?.includes('calendar.book'));
  const puedeVerHorarios = Boolean(arranque?.permisos?.includes('calendar.manage_availability'));
  const puedeVerRecordatorios = Boolean(arranque?.permisos?.includes('tenant.settings'));
  const pedida = useSearchParams()?.get('vista');
  const seccion = pedida === 'disponibilidad' || (pedida === 'recordatorios' && puedeVerRecordatorios) ? pedida : 'citas';
  const [citas, setCitas] = useState<CitaDto[] | null>(null);
  const [errorLista, setErrorLista] = useState<ErrorDeCarga | null>(null);
  const [errorMes, setErrorMes] = useState<ErrorDeCarga | null>(null);
  const solicitudLista = useRef<AbortController | null>(null);
  const solicitudMes = useRef<AbortController | null>(null);
  /* El calendario (#1368): la vista, el mes que se mira, sus citas y el
     día elegido. La lista sigue siendo el default: es lo que ya existía. */
  const [vista, setVista] = useState<'lista' | 'calendario'>('lista');
  const [mesAncla, setMesAncla] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [citasMes, setCitasMes] = useState<CitaDto[] | null>(null);
  const mesActual = useRef(mesAncla);
  mesActual.current = mesAncla;
  const [diaElegido, setDiaElegido] = useState<string | null>(null);
  const [porCancelar, setPorCancelar] = useState<CitaDto | null>(null);
  const [porMover, setPorMover] = useState<CitaDto | null>(null);
  const [nuevaHora, setNuevaHora] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [moviendo, setMoviendo] = useState<string | null>(null);
  const tabla = useRef<HTMLTableElement>(null);
  const pestanaLista = useRef<HTMLButtonElement>(null);
  const pestanaCalendario = useRef<HTMLButtonElement>(null);
  const diaSeleccionado = useRef<HTMLButtonElement>(null);
  const origenDialogo = useRef<string | null>(null);
  const enfocarTrasCambio = useRef<string | null>(null);

  const enfocarCita = useCallback((id: string) => {
    const fila = Array.from(tabla.current?.rows ?? []).find((fila) => fila.dataset.citaId === id);
    const destino = fila?.querySelector<HTMLButtonElement>('button')
      ?? fila?.querySelector<HTMLAnchorElement>('a')
      ?? (vista === 'calendario' ? diaSeleccionado.current ?? pestanaCalendario.current : pestanaLista.current);
    destino?.focus({ preventScroll: true });
  }, [vista]);

  useEffect(() => {
    if (moviendo || !enfocarTrasCambio.current) return;
    const id = enfocarTrasCambio.current;
    enfocarTrasCambio.current = null;
    if (seccion === 'citas' && document.activeElement === document.body) enfocarCita(id);
  }, [enfocarCita, moviendo, seccion]);

  function devolverFoco(evento: Event) {
    const id = origenDialogo.current;
    if (!id) return;
    evento.preventDefault();
    origenDialogo.current = null;
    enfocarCita(id);
  }

  function cambiarSeccion(valor: string) {
    const url = new URL(window.location.href);
    if (valor === 'citas') url.searchParams.delete('vista');
    else url.searchParams.set('vista', valor);
    window.history.pushState(null, '', url);
  }

  function cambiarMes(mes: Date) {
    if (mes.getTime() === mesActual.current.getTime()) return;
    solicitudMes.current?.abort();
    setDiaElegido(null);
    setErrorMes(null);
    setCitasMes(null);
    setMesAncla(mes);
  }

  const cargar = useCallback(async () => {
    if (!session) return;
    solicitudLista.current?.abort();
    const solicitud = new AbortController();
    solicitudLista.current = solicitud;
    setErrorLista(null);
    try {
      const desde = new Date();
      desde.setHours(0, 0, 0, 0);
      const hasta = new Date(desde.getTime() + 14 * 24 * 3600_000);
      const r = await apiFetch<CitaDto[]>(
        config,
        session,
        tenant,
        `/agenda?desde=${desde.toISOString()}&hasta=${hasta.toISOString()}`,
        { signal: solicitud.signal },
      );
      if (!solicitud.signal.aborted) setCitas(r);
    } catch (e) {
      if (!solicitud.signal.aborted) {
        setErrorLista(errorDeCarga(e));
        if (e instanceof ApiError && e.status === 403) setCitas(null);
      }
    }
  }, [config, session, tenant]);

  useEffect(() => {
    void cargar();
    return () => solicitudLista.current?.abort();
  }, [cargar]);

  /**
   * Las citas del mes que se mira (#1368).
   *
   * La API ya servía por rango (`cargar` pide desde/hasta): pedir el mes
   * visible no es un endpoint nuevo. El rango va de la PRIMERA celda de la
   * grilla a la última —las semanas que se asoman del mes vecino también
   * tienen citas—, y la grilla calcula las dos puntas con la misma aritmética
   * que la pinta, así que lo pedido y lo mostrado no pueden descuar.
   */
  const cargarMes = useCallback(async () => {
    if (!session) return;
    solicitudMes.current?.abort();
    const solicitud = new AbortController();
    solicitudMes.current = solicitud;
    setErrorMes(null);
    try {
      const ancla = mesActual.current;
      const semanas = grillaDe(ancla);
      const r = await apiFetch<CitaDto[]>(
        config,
        session,
        tenant,
        `/agenda?desde=${semanas.inicio.toISOString()}&hasta=${semanas.fin.toISOString()}`,
        { signal: solicitud.signal },
      );
      if (!solicitud.signal.aborted) setCitasMes(r);
    } catch (e) {
      if (!solicitud.signal.aborted) {
        setErrorMes(errorDeCarga(e));
        if (e instanceof ApiError && e.status === 403) setCitasMes(null);
      }
    }
  }, [config, session, tenant]);

  useEffect(() => {
    if (seccion === 'citas' && vista === 'calendario') void cargarMes();
    return () => solicitudMes.current?.abort();
  }, [seccion, vista, mesAncla, cargarMes]);

  // Las citas del mes visible, agrupadas por su clave de día local: las
  // celdas de la grilla miran este mapa.
  const porDiaMes = useMemo(() => {
    const mapa = new Map<string, CitaDto[]>();
    for (const c of [...(citasMes ?? [])].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
      const clave = claveDia(c.startsAt);
      mapa.set(clave, [...(mapa.get(clave) ?? []), c]);
    }
    return mapa;
  }, [citasMes]);

  async function cambiar(cita: CitaDto, a: CitaDto['status'], motivo?: string) {
    if (!session || !puedeAgendar || moviendo) return false;
    setError(null);
    setMoviendo(cita.id);
    try {
      await apiFetch(config, session, tenant, `/agenda/${cita.id}/estado`, {
        method: 'POST',
        body: JSON.stringify(motivo ? { estado: a, motivo } : { estado: a }),
      });
      await cargar();
      // El calendario también tiene la cita: si no, el día elegido enseña
      // el estado viejo hasta que alguien navegue de mes y vuelva.
      if (vista === 'calendario') await cargarMes();
      return true;
    } catch (e) {
      setError(avisoDe(e).texto);
      return false;
    } finally {
      setMoviendo(null);
    }
  }

  /**
   * Mover la hora (#836).
   *
   * Se conserva el LARGO de la cita: quien la corre media hora no está
   * cambiando cuánto dura, y pedir las dos puntas sería pedir dos datos para
   * mover uno. Si algún día hace falta cambiar la duración, es otra cosa y
   * merece su propio control.
   */
  async function mover(cita: CitaDto, inicio: Date) {
    if (!session || !puedeAgendar || moviendo) return false;
    setError(null);
    const largoMs = new Date(cita.endsAt).getTime() - new Date(cita.startsAt).getTime();
    setMoviendo(cita.id);
    try {
      await apiFetch(config, session, tenant, `/agenda/${cita.id}/mover`, {
        method: 'POST',
        body: JSON.stringify({
          inicio: inicio.toISOString(),
          fin: new Date(inicio.getTime() + largoMs).toISOString(),
        }),
      });
      await cargar();
      if (vista === 'calendario') await cargarMes();
      return true;
    } catch (e) {
      // El mensaje del servidor: cuando rechaza dice qué pasó —la hora se
      // acaba de tomar, la cita está cancelada— y eso es lo accionable.
      setError(avisoDe(e).texto);
      return false;
    } finally {
      setMoviendo(null);
    }
  }

  /**
   * Cancelar pide el motivo (#700).
   *
   * `cancel_reason` existía desde el primer día y esta pantalla mandaba la
   * cancelación sin él: la columna solo se llenaba cuando cancelaba la IA. Así
   * que «¿por qué se nos cancelan las visitas?» no se podía contestar ni
   * leyendo la base — el dato no estaba.
   *
   * No es obligatorio: forzarlo haría que alguien escriba «x» para salir del
   * paso, y un motivo falso es peor que ninguno. Se ofrece, y lo que quede en
   * blanco se cuenta aparte como «sin motivo».
   */

  const lista = useMemo(() => [...(citas ?? [])].sort((a, b) => a.startsAt.localeCompare(b.startsAt)), [citas]);
  const citasDelDia = diaElegido ? porDiaMes.get(diaElegido) ?? [] : [];

  function prepararCancelar(cita: CitaDto) {
    origenDialogo.current = cita.id;
    setError(null);
    setMotivo('');
    setPorCancelar(cita);
  }

  /**
   * Preparar «Mover» desde cualquier fila (la lista o el calendario).
   *
   * Se conserva el LARGO de la cita y el campo arranca en la hora actual de
   * la cita, en local: mover es corregir, no escribir de cero (#836).
   */
  function prepararMover(cita: CitaDto) {
    origenDialogo.current = cita.id;
    setError(null);
    const d = new Date(cita.startsAt);
    const dos = (n: number) => String(n).padStart(2, '0');
    setNuevaHora(
      `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`,
    );
    setPorMover(cita);
  }

  const tablaDeCitas = (citas: CitaDto[]) => (
    <TablaCitas
      citas={citas}
      tabla={tabla}
      moviendo={moviendo}
      puedeAgendar={puedeAgendar}
      origenDialogo={origenDialogo}
      onCambiar={(cita, estado) => {
        enfocarTrasCambio.current = cita.id;
        void cambiar(cita, estado);
      }}
      onCancelar={prepararCancelar}
      onMover={prepararMover}
    />
  );

  return (
    <section className={estilos.agenda}>
      <EncabezadoDePagina titulo="Agenda" className={estilos.encabezado} accion={puedeAgendar && (
        <DarUnaHora onAgendada={() => {
          void cargar();
          if (vista === 'calendario') void cargarMes();
        }} />
      )} />
      <Tabs value={seccion} onValueChange={cambiarSeccion} activationMode="manual">
        <TabsList aria-label="Secciones de Agenda" className={`${diseno.pestanas} ${estilos.pestanas}`}>
          <TabsTrigger value="citas"><CalendarDays aria-hidden="true" /> Citas</TabsTrigger>
          <TabsTrigger value="disponibilidad"><CalendarClock aria-hidden="true" /> Disponibilidad</TabsTrigger>
          {puedeVerRecordatorios && <TabsTrigger value="recordatorios"><Bell aria-hidden="true" /> Recordatorios</TabsTrigger>}
        </TabsList>
        <TabsContent value="citas" className={estilos.contenido}>
          <section aria-label={vista === 'lista' ? 'Próximas citas' : 'Calendario de citas'}>
            <Tabs value={vista} onValueChange={(valor) => setVista(valor === 'calendario' ? 'calendario' : 'lista')}>
              <div className={estilos.cabeceraCitas}>
                <p className={estilos.periodo}><CalendarDays aria-hidden="true" /> {vista === 'lista' ? 'Próximos 14 días' : 'Vista mensual'}</p>
                  <TabsList className={`${diseno.pestanas} ${estilos.vistas}`} aria-label="Vista de citas">
                    <TabsTrigger ref={pestanaLista} value="lista"><List aria-hidden="true" /> Lista</TabsTrigger>
                    <TabsTrigger ref={pestanaCalendario} value="calendario"><CalendarDays aria-hidden="true" /> Calendario</TabsTrigger>
                  </TabsList>
              </div>
              {error && !porMover && !porCancelar && <AvisoResultado tono="error">{error}</AvisoResultado>}

              <TabsContent value="lista" className={estilos.panelVista}>
                {errorLista && <AvisoDeCarga error={errorLista} reintentar={() => void cargar()} />}
                {citas === null && !errorLista && (
                  <div role="status" aria-label="Cargando citas" className={estilos.esqueleto}>
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                  </div>
                )}
                {citas?.length === 0 && !errorLista && (
                  <div className={estilos.vacio}>
                    <CalendarX aria-hidden="true" />
                    <h2>Todavía no hay horas agendadas</h2>
                    <p>Las próximas citas aparecerán aquí.</p>
                  </div>
                )}
                {lista.length > 0 && tablaDeCitas(lista)}
              </TabsContent>
              {/* El calendario (#1368): el mes de un vistazo, para ver huecos y
                  semanas sin leer una lista. Cada día ES el control: se toca y sus
                  citas aparecen debajo en la misma tabla que usa la lista. */}
              <TabsContent value="calendario" className={estilos.panelVista}>
                <div className={estilos.mes}>
                  {/* `min-w-0` en el título y `flex-wrap` en la fila: a 360 px el
                      título («noviembre de 2026») empuja el botón «Hoy» fuera de la
                      ventana — 2 botones + título + Hoy + gaps + el margen del shell
                      no caben en una línea. El título cede (es texto) y Hoy baja
                      solo si hace falta. */}
                  <div className={estilos.mesCabecera}>
                    <Button
                      variant="secundario"
                      size="chico"
                      aria-label="Mes anterior"
                      onClick={() => cambiarMes(new Date(mesAncla.getFullYear(), mesAncla.getMonth() - 1, 1))}
                    >
                      <ChevronLeft aria-hidden />
                    </Button>
                    <h2 className="min-w-0 flex-1 text-center text-sm font-semibold capitalize text-ink">
                      {mesAncla.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })}
                    </h2>
                    <Button
                      variant="secundario"
                      size="chico"
                      aria-label="Mes siguiente"
                      onClick={() => cambiarMes(new Date(mesAncla.getFullYear(), mesAncla.getMonth() + 1, 1))}
                    >
                      <ChevronRight aria-hidden />
                    </Button>
                    <Button
                      variant="fantasma"
                      size="chico"
                      className="ml-auto"
                      onClick={() => {
                        const d = new Date();
                        cambiarMes(new Date(d.getFullYear(), d.getMonth(), 1));
                      }}
                    >
                      Hoy
                    </Button>
                  </div>
                  {errorMes && <AvisoDeCarga error={errorMes} reintentar={() => void cargarMes()} />}
                  {citasMes === null ? (
                    !errorMes && <div role="status" aria-label="Cargando calendario"><Skeleton className="h-72 w-full" /></div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <div className={estilos.calendario}>
                        <div aria-hidden className={estilos.semana}>
                          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
                            <span key={d} className="rotulo text-center font-medium text-muted">
                              {d}
                            </span>
                          ))}
                        </div>
                        <div className={estilos.dias}>
                          {grillaDe(mesAncla).celdas.map((d) => {
                            const clave = claveDia(d.toISOString());
                            const enMes = d.getMonth() === mesAncla.getMonth();
                            const delDia = porDiaMes.get(clave) ?? [];
                            const esHoy = clave === claveDia(new Date().toISOString());
                            const fecha = d.toLocaleDateString('es-CL', { day: 'numeric', month: 'long' });
                            const nombre = delDia.length
                              ? `${fecha}, ${delDia.length === 1 ? '1 hora' : `${delDia.length} horas`}`
                              : `${fecha}, sin horas`;
                            const numero = esHoy
                              ? `font-semibold text-action-text ${estilos.diaHoy}`
                              : delDia.length
                                ? 'font-medium text-ink'
                                : 'text-muted';
                            const celda = `${estilos.celda} flex flex-col items-center gap-0.5 text-center text-xs${enMes || delDia.length ? '' : ' text-muted'}`;
                            const contenido = (
                              <>
                                <span className={numero}>{d.getDate()}</span>
                                {delDia.slice(0, 2).map((c) => (
                                  <span
                                    key={c.id}
                                    className={`rotulo w-full truncate rounded px-1 ${PILSITA[ETIQUETA[c.status].rol]}`}
                                  >
                                    {hora(c.startsAt)}
                                  </span>
                                ))}
                                {delDia.length > 2 && (
                                  <span className="rotulo text-muted">+{delDia.length - 2}</span>
                                )}
                              </>
                            );
                            // Todo día del mes es elegible, con o sin citas: sin
                            // ellas, la grilla dice «sin horas» — mirar si hay hueco
                            // también es trabajo de agenda. El mes vecino solo es
                            // botón si se asoma con algo.
                            return enMes || delDia.length ? (
                              <button
                                key={clave}
                                ref={diaElegido === clave ? diaSeleccionado : undefined}
                                type="button"
                                aria-label={nombre}
                                aria-current={esHoy ? 'date' : undefined}
                                aria-pressed={diaElegido === clave}
                                onClick={() => setDiaElegido(clave)}
                                className={celda}
                              >
                                {contenido}
                              </button>
                            ) : (
                              <div
                                key={clave}
                                aria-current={esHoy ? 'date' : undefined}
                                className={celda}
                              >
                                {contenido}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      {diaElegido && (
                        <div className="flex flex-col gap-2">
                          {citasDelDia.length ? (
                            <>
                              <h3 className={estilos.tituloDia}>{dia(citasDelDia[0].startsAt)}</h3>
                              {tablaDeCitas(citasDelDia)}
                            </>
                          ) : (
                            <p className="text-sm text-muted">Ese día no tiene horas agendadas.</p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </section>
          <PorQueSeCancelan />
        </TabsContent>
        <TabsContent value="disponibilidad" className={`${estilos.contenido} ${estilos.disponibilidad}`}>
          {puedeVerHorarios && <HorariosDeAtencion />}
          <GoogleCalendarConnection />
          {puedeVerHorarios && <DiasCerrados />}
        </TabsContent>
        {puedeVerRecordatorios && <TabsContent value="recordatorios" className={estilos.contenido}>
          <RecordatoriosDeCita />
        </TabsContent>}
      </Tabs>
      <Dialog open={porCancelar !== null} onOpenChange={(abierto) => !abierto && setPorCancelar(null)}>
        <DialogContent className={estilos.dialogo} onCloseAutoFocus={devolverFoco}>
          <DialogHeader>
            <DialogTitle>Cancelar esta hora</DialogTitle>
            <DialogDescription>
              ¿Por qué se cayó? Queda en la cita y sirve para ver qué se repite. Puedes dejarlo en
              blanco.
            </DialogDescription>
          </DialogHeader>
          <div className={estilos.campoDialogo}>
            <Label htmlFor="agenda-motivo-cancelacion">Motivo de la cancelación</Label>
            <Input
              id="agenda-motivo-cancelacion"
              placeholder="El cliente avisó que no podía"
              maxLength={200}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </div>
          {error && <AvisoResultado tono="error" persistente>{error}</AvisoResultado>}
          <DialogFooter className={estilos.pieDialogo}>
            <Button variant="fantasma" size="chico" className={diseno.accion} onClick={() => setPorCancelar(null)}>
              <ArrowLeft aria-hidden="true" /> Volver
            </Button>
            <Button
              disabled={Boolean(moviendo)}
              onClick={async () => {
                const cita = porCancelar;
                if (!cita) return;
                if (await cambiar(cita, 'cancelled', motivo.trim() || undefined)) setPorCancelar(null);
              }}
            >
              <X aria-hidden="true" className="size-4" /> Cancelar la hora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={porMover !== null} onOpenChange={(abierto) => !abierto && setPorMover(null)}>
        <DialogContent className={estilos.dialogo} onCloseAutoFocus={devolverFoco}>
          <DialogHeader>
            <DialogTitle>Mover esta hora</DialogTitle>
            <DialogDescription>
              La cita es la misma y dura lo mismo: solo cambia cuándo. Si ya le habíamos recordado,
              se le vuelve a recordar para la hora nueva.
            </DialogDescription>
          </DialogHeader>
          <div className={estilos.campoDialogo}>
            <Label htmlFor="agenda-nueva-hora">Nueva hora de la cita</Label>
            <Input
              id="agenda-nueva-hora"
              type="datetime-local"
              value={nuevaHora}
              onChange={(e) => setNuevaHora(e.target.value)}
            />
          </div>
          {error && <AvisoResultado tono="error" persistente>{error}</AvisoResultado>}
          <DialogFooter className={estilos.pieDialogo}>
            <Button variant="fantasma" size="chico" className={diseno.accion} onClick={() => setPorMover(null)}>
              <ArrowLeft aria-hidden="true" /> Volver
            </Button>
            <Button
              disabled={!nuevaHora || Boolean(moviendo)}
              onClick={async () => {
                const cita = porMover;
                if (!cita || !nuevaHora) return;
                if (await mover(cita, new Date(nuevaHora))) setPorMover(null);
              }}
            >
              <CalendarClock aria-hidden="true" className="size-4" /> Mover la hora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </section>
  );
}
