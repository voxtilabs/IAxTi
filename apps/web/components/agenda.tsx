'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft, Bell, CalendarCheck, CalendarClock, CalendarDays, CalendarX,
  Ellipsis, RefreshCw, UserRoundCheck, UserRoundX, X,
} from 'lucide-react';
import {
  AvisoResultado, Badge, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader,
  DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  EncabezadoDePagina, Input, Label, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger, useSession, type BadgeRole,
} from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { useArranque } from './arranque';
import { GoogleCalendarConnection } from './google-calendar';
import { RecordatoriosDeCita } from './recordatorios-de-cita';
import { HorariosDeAtencion } from './horarios-de-atencion';
import { DarUnaHora } from './dar-una-hora';
import { PorQueSeCancelan } from './por-que-se-cancelan';
import { apiFetch, avisoDe, type CitaDto } from '../lib/api';
import diseno from './encabezado-de-trabajo.module.css';
import estilos from './agenda-vista.module.css';

const ETIQUETA: Record<CitaDto['status'], { texto: string; rol: BadgeRole }> = {
  proposed: { texto: 'Propuesta', rol: 'warn' },
  confirmed: { texto: 'Confirmada', rol: 'action' },
  reminded: { texto: 'Avisada', rol: 'action' },
  attended: { texto: 'Vino', rol: 'good' },
  no_show: { texto: 'No llegó', rol: 'bad' },
  cancelled: { texto: 'Cancelada', rol: 'neutral' },
  rescheduled: { texto: 'Reagendada', rol: 'neutral' },
};

// Transiciones habilitadas por el dominio. La API vuelve a validar permisos y estado.
const SE_PUEDE_MOVER = new Set<CitaDto['status']>(['proposed', 'confirmed', 'reminded']);
const ACCIONES_ESTADO = {
  confirmed: { texto: 'Confirmar', Icono: CalendarCheck },
  attended: { texto: 'Vino', Icono: UserRoundCheck },
  no_show: { texto: 'No llegó', Icono: UserRoundX },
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

type Vista = 'citas' | 'disponibilidad' | 'recordatorios';
type Dialogo = { cita: CitaDto; accion: 'mover' | 'cancelar' };

function dia(iso: string): string {
  return new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', weekday: 'short' });
}

function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

function fechaEditable(iso: string): string {
  const valor = new Date(iso);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${valor.getFullYear()}-${dos(valor.getMonth() + 1)}-${dos(valor.getDate())}T${dos(valor.getHours())}:${dos(valor.getMinutes())}`;
}

export function Agenda() {
  const tenant = useSelectedTenant();
  const { session } = useSession();
  return tenant && session
    ? <AgendaDelNegocio key={`${tenant}|${session.user.id}`} tenant={tenant} />
    : <section className={estilos.agenda}>
      <EncabezadoDePagina titulo="Agenda" className={estilos.encabezado} />
      <p className={estilos.ayuda}>Selecciona un negocio para ver la agenda.</p>
    </section>;
}

function AgendaDelNegocio({ tenant }: { tenant: string }) {
  const { config, session } = useSession();
  const { arranque, error: errorDeArranque } = useArranque();
  const puedeAgendar = Boolean(arranque?.permisos?.includes('calendar.book'));
  const puedeVerHorarios = Boolean(arranque?.permisos?.includes('calendar.manage_availability'));
  const puedeVerRecordatorios = Boolean(arranque?.permisos?.includes('tenant.settings'));
  const vistaPedida = useSearchParams().get('vista');
  const esperandoPermisos = vistaPedida === 'recordatorios' && arranque === null && errorDeArranque === null;
  const vista: Vista = vistaPedida === 'disponibilidad' || (vistaPedida === 'recordatorios' && puedeVerRecordatorios)
    ? vistaPedida
    : 'citas';
  const [visitadas, setVisitadas] = useState<Partial<Record<Vista, true>>>({});
  const mostrarCitas = !esperandoPermisos && (vista === 'citas' || Boolean(visitadas.citas));
  const [citas, setCitas] = useState<CitaDto[] | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [nuevaHora, setNuevaHora] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorDeCarga, setErrorDeCarga] = useState<string | null>(null);
  const [moviendo, setMoviendo] = useState<string | null>(null);
  const cargaPendiente = useRef<AbortController | null>(null);
  const activa = useRef(true);
  const origenDialogo = useRef<string | null>(null);
  const recuperarTrasActualizar = useRef<string | null>(null);
  const tabla = useRef<HTMLTableElement>(null);
  const pestanaCitas = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (esperandoPermisos) return;
    setVisitadas((actual) => actual[vista] ? actual : { ...actual, [vista]: true });
  }, [esperandoPermisos, vista]);

  function cambiarVista(nueva: string) {
    if (nueva === vista || (nueva === 'recordatorios' && !puedeVerRecordatorios)) return;
    const url = new URL(window.location.href);
    if (nueva === 'citas') url.searchParams.delete('vista');
    else url.searchParams.set('vista', nueva);
    window.history.pushState(null, '', url);
  }

  useEffect(() => {
    activa.current = true;
    return () => {
      activa.current = false;
      cargaPendiente.current?.abort();
    };
  }, []);

  const cargar = useCallback(async () => {
    if (!session || !activa.current) return;
    cargaPendiente.current?.abort();
    const solicitud = new AbortController();
    cargaPendiente.current = solicitud;
    const desde = new Date();
    desde.setHours(0, 0, 0, 0);
    const hasta = new Date(desde);
    hasta.setDate(hasta.getDate() + 14);
    try {
      const lista = await apiFetch<CitaDto[]>(config, session, tenant,
        `/agenda?desde=${desde.toISOString()}&hasta=${hasta.toISOString()}`,
        { signal: solicitud.signal },
      );
      if (solicitud.signal.aborted) return;
      setCitas(lista.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)));
      setErrorDeCarga(null);
      setError(null);
    } catch (causa) {
      if (solicitud.signal.aborted) return;
      setErrorDeCarga(avisoDe(causa).texto);
      setCitas((anteriores) => anteriores ?? []);
    }
  }, [config, session, tenant]);

  useEffect(() => {
    if (!mostrarCitas) return;
    void cargar();
    return () => cargaPendiente.current?.abort();
  }, [cargar, mostrarCitas]);

  const enfocarCita = useCallback((id: string) => {
    const fila = tabla.current?.querySelector(`[data-cita-id="${CSS.escape(id)}"]`);
    const destino = fila?.querySelector<HTMLElement>('button[aria-haspopup="menu"]')
      ?? fila?.querySelector<HTMLElement>('a')
      ?? pestanaCitas.current;
    destino?.focus({ preventScroll: true });
  }, []);

  // Tras cerrar el menú, el botón puede desaparecer al completarse «Vino», «No llegó» o «Cancelar».
  // Si la persona ya pasó a otro control, conservamos ese foco.
  useEffect(() => {
    if (moviendo || !recuperarTrasActualizar.current) return;
    const id = recuperarTrasActualizar.current;
    recuperarTrasActualizar.current = null;
    if (vista === 'citas' && document.activeElement === document.body) enfocarCita(id);
  }, [enfocarCita, moviendo, vista]);

  function devolverFoco(evento: Event) {
    const id = origenDialogo.current;
    origenDialogo.current = null;
    if (id && vista === 'citas') {
      evento.preventDefault();
      enfocarCita(id);
    }
  }

  function abrirDialogo(cita: CitaDto, accion: Dialogo['accion']) {
    origenDialogo.current = cita.id;
    if (accion === 'mover') setNuevaHora(fechaEditable(cita.startsAt));
    else setMotivo('');
    setDialogo({ cita, accion });
  }

  async function cambiar(cita: CitaDto, a: CitaDto['status'], motivo?: string) {
    if (!session || !puedeAgendar || moviendo) return;
    recuperarTrasActualizar.current = cita.id;
    setMoviendo(cita.id);
    try {
      await apiFetch(config, session, tenant, `/agenda/${cita.id}/estado`, {
        method: 'POST',
        body: JSON.stringify(motivo ? { estado: a, motivo } : { estado: a }),
      });
      await cargar();
    } catch (causa) {
      setError(avisoDe(causa).texto);
    } finally {
      setMoviendo(null);
    }
  }

  async function mover(cita: CitaDto, inicio: Date) {
    if (!session || !puedeAgendar || moviendo) return;
    const duracion = Date.parse(cita.endsAt) - Date.parse(cita.startsAt);
    recuperarTrasActualizar.current = cita.id;
    setMoviendo(cita.id);
    try {
      await apiFetch(config, session, tenant, `/agenda/${cita.id}/mover`, {
        method: 'POST',
        body: JSON.stringify({ inicio: inicio.toISOString(), fin: new Date(inicio.getTime() + duracion).toISOString() }),
      });
      await cargar();
    } catch (causa) {
      setError(avisoDe(causa).texto);
    } finally {
      setMoviendo(null);
    }
  }

  if (esperandoPermisos) {
    return <section className={estilos.agenda}>
      <EncabezadoDePagina titulo="Agenda" className={estilos.encabezado} />
      <p className={estilos.ayuda} role="status">Cargando Agenda…</p>
    </section>;
  }

  return (
    <section className={estilos.agenda}>
      <EncabezadoDePagina
        titulo="Agenda"
        className={estilos.encabezado}
        accion={puedeAgendar && <DarUnaHora onAgendada={() => void cargar()} />}
      />

      <Tabs value={vista} onValueChange={cambiarVista} activationMode="manual">
        <TabsList className={`${diseno.pestanas} ${estilos.pestanas}`} aria-label="Secciones de Agenda">
          <TabsTrigger value="citas" ref={pestanaCitas}><CalendarDays aria-hidden="true" /> Citas</TabsTrigger>
          <TabsTrigger value="disponibilidad"><CalendarClock aria-hidden="true" /> Disponibilidad</TabsTrigger>
          {puedeVerRecordatorios && <TabsTrigger value="recordatorios"><Bell aria-hidden="true" /> Recordatorios</TabsTrigger>}
        </TabsList>

        <TabsContent value="citas" forceMount hidden={vista !== 'citas'} className={estilos.contenido}>
          {mostrarCitas && <>
            <section aria-label="Próximas citas" aria-busy={citas === null || Boolean(moviendo)}>
              <p className={estilos.periodo}><CalendarDays aria-hidden="true" /> Próximos 14 días</p>
              {error && <AvisoResultado tono="error">{error}</AvisoResultado>}
              {errorDeCarga && <div className={estilos.error}>
                <AvisoResultado tono="error" persistente>{errorDeCarga}</AvisoResultado>
                <Button size="chico" variant="fantasma" className={diseno.accion} onClick={() => {
                  setErrorDeCarga(null);
                  if (!citas?.length) setCitas(null);
                  void cargar();
                }}><RefreshCw aria-hidden="true" /> Reintentar</Button>
              </div>}
              {citas === null && <div className={estilos.esqueleto} aria-label="Cargando citas" role="status">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>}
              {citas?.length === 0 && !errorDeCarga && <div className={estilos.vacio}>
                <CalendarX aria-hidden="true" />
                <h2>Todavía no hay horas agendadas</h2>
                <p>Las próximas citas aparecerán aquí.</p>
              </div>}
              {Boolean(citas?.length) && <table ref={tabla} className={estilos.tabla} aria-label="Citas" role="table">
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
                  {citas?.map((cita) => {
                    const acciones = SIGUIENTES[cita.status];
                    const puedeMover = SE_PUEDE_MOVER.has(cita.status);
                    return <tr key={cita.id} data-cita-id={cita.id} role="row" className={estilos.fila}>
                      <td role="cell" className={estilos.fecha}><time dateTime={cita.startsAt}>{dia(cita.startsAt)}</time></td>
                      <td role="cell" className={estilos.hora}>
                        <time dateTime={cita.startsAt}>{hora(cita.startsAt)}</time>
                        {' – '}<time dateTime={cita.endsAt}>{hora(cita.endsAt)}</time>
                      </td>
                      <td role="cell" className={estilos.cita}>
                        <a href={`/contactos/${cita.contactId}`}>{cita.title ?? 'Sin título'}</a>
                        {cita.status === 'cancelled' && cita.cancelReason && <p className={estilos.ayuda}>{cita.cancelReason}</p>}
                        {cita.googleSyncError && <p className={estilos.aviso}>{cita.googleSyncError}</p>}
                      </td>
                      <td role="cell" className={estilos.celdaEstado}>
                        <Badge role={ETIQUETA[cita.status].rol} className={estilos.estado}>
                          <span aria-hidden="true" />{ETIQUETA[cita.status].texto}
                        </Badge>
                      </td>
                      <td role="cell" className={estilos.acciones}>
                        {puedeAgendar && (acciones.length > 0 || puedeMover) && <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="fantasma" size="icono" className={estilos.disparador} aria-label="Acciones de cita">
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
                            {puedeMover && <DropdownMenuItem className={estilos.opcion} disabled={Boolean(moviendo)}
                              onSelect={() => abrirDialogo(cita, 'mover')}>
                              <CalendarClock aria-hidden="true" /> Mover
                            </DropdownMenuItem>}
                            {acciones.map((estado) => {
                              const { texto, Icono } = ACCIONES_ESTADO[estado];
                              return <DropdownMenuItem key={estado} className={estilos.opcion} disabled={Boolean(moviendo)}
                                onSelect={() => {
                                  if (estado === 'cancelled') abrirDialogo(cita, 'cancelar');
                                  else void cambiar(cita, estado);
                                }}>
                                <Icono aria-hidden="true" /> {texto}
                              </DropdownMenuItem>;
                            })}
                          </DropdownMenuContent>
                        </DropdownMenu>}
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>}
            </section>
            <PorQueSeCancelan />
          </>}
        </TabsContent>

        <TabsContent value="disponibilidad" forceMount hidden={vista !== 'disponibilidad'} className={`${estilos.contenido} ${estilos.disponibilidad}`}>
          {(vista === 'disponibilidad' || visitadas.disponibilidad) && <>
            {puedeVerHorarios && <HorariosDeAtencion />}
            <GoogleCalendarConnection />
          </>}
        </TabsContent>

        {puedeVerRecordatorios && <TabsContent value="recordatorios" forceMount hidden={vista !== 'recordatorios'} className={estilos.contenido}>
          {(vista === 'recordatorios' || visitadas.recordatorios) && <RecordatoriosDeCita />}
        </TabsContent>}
      </Tabs>

      <Dialog open={dialogo !== null} onOpenChange={(abierto) => !abierto && setDialogo(null)}>
        <DialogContent className={estilos.dialogo} onCloseAutoFocus={devolverFoco}>
          {dialogo?.accion === 'cancelar' ? <>
            <DialogHeader>
              <DialogTitle>Cancelar esta hora</DialogTitle>
              <DialogDescription>
                ¿Por qué se cayó? Queda en la cita y sirve para ver qué se repite. Puedes dejarlo en blanco.
              </DialogDescription>
            </DialogHeader>
            <div className={estilos.campoDialogo}>
              <Label htmlFor="agenda-motivo-cancelacion">Motivo de la cancelación</Label>
              <Input id="agenda-motivo-cancelacion" placeholder="El cliente avisó que no podía" maxLength={200}
                value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            </div>
            <DialogFooter className={estilos.pieDialogo}>
              <Button variant="fantasma" size="chico" className={diseno.accion} onClick={() => setDialogo(null)}>
                <ArrowLeft aria-hidden="true" /> Volver
              </Button>
              <Button onClick={() => { setDialogo(null); void cambiar(dialogo.cita, 'cancelled', motivo.trim() || undefined); }}>
                <X aria-hidden="true" className="size-4" /> Cancelar la hora
              </Button>
            </DialogFooter>
          </> : <>
            <DialogHeader>
              <DialogTitle>Mover esta hora</DialogTitle>
              <DialogDescription>
                La cita dura lo mismo. Si ya tenía un recordatorio, se enviará otro para la hora nueva.
              </DialogDescription>
            </DialogHeader>
            <div className={estilos.campoDialogo}>
              <Label htmlFor="agenda-nueva-hora">Nueva hora de la cita</Label>
              <Input id="agenda-nueva-hora" type="datetime-local" value={nuevaHora}
                onChange={(e) => setNuevaHora(e.target.value)} />
            </div>
            <DialogFooter className={estilos.pieDialogo}>
              <Button variant="fantasma" size="chico" className={diseno.accion} onClick={() => setDialogo(null)}>
                <ArrowLeft aria-hidden="true" /> Volver
              </Button>
              <Button disabled={!nuevaHora} onClick={() => {
                if (!dialogo || !nuevaHora) return;
                setDialogo(null);
                void mover(dialogo.cita, new Date(nuevaHora));
              }}><CalendarClock aria-hidden="true" className="size-4" /> Mover la hora</Button>
            </DialogFooter>
          </>}
        </DialogContent>
      </Dialog>
    </section>
  );
}
