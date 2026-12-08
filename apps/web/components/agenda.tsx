'use client';

import { AvisoResultado, EncabezadoDePagina } from '@iaxti/ui/react';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Badge, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader,
  DialogTitle, Input, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger, useSession, type BadgeRole,
} from '@iaxti/ui/react';
import { Bell, CalendarClock, CalendarDays, CalendarX, ChevronLeft, ChevronRight, List, RefreshCw } from 'lucide-react';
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

const SIGUIENTES: Record<CitaDto['status'], Array<{ a: CitaDto['status']; texto: string }>> = {
  proposed: [
    { a: 'confirmed', texto: 'Confirmar' },
    { a: 'cancelled', texto: 'Cancelar' },
  ],
  confirmed: [
    { a: 'attended', texto: 'Vino' },
    { a: 'no_show', texto: 'No llegó' },
    { a: 'cancelled', texto: 'Cancelar' },
  ],
  reminded: [
    { a: 'attended', texto: 'Vino' },
    { a: 'no_show', texto: 'No llegó' },
    { a: 'cancelled', texto: 'Cancelar' },
  ],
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
  return new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
}

/**
 * El día LOCAL de la cita como clave `YYYY-MM-DD`.
 *
 * La lista agrupaba con `startsAt.slice(0, 10)`, que es el día UTC, mientras
 * el encabezado la formateaba en hora local: en Chile una cita de las
 * 22:00 caía en el grupo del día siguiente y la lista la mostraba bajo el
 * título de otro día. El horario de silencio (21:00) la escondía casi
 * siempre; el calendario del mes completo la habría destapado en cada punta
 * de rango. Una sola clave local para la lista y la grilla.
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

/**
 * La fila de una cita, la misma en la lista y en el día elegido del
 * calendario (#1368): las acciones que se ven desde la grilla son las
 * mismas que desde la lista porque son EL MISMO componente. Si el dominio
 * prohíbe algo, el botón no está — y está igual en los dos lados.
 */
function FilaCita({
  cita, moviendo, puedeAgendar, onCambiar, onCancelar, onMover,
}: {
  cita: CitaDto;
  moviendo: string | null;
  puedeAgendar: boolean;
  onCambiar: (cita: CitaDto, a: CitaDto['status']) => void;
  onCancelar: (cita: CitaDto) => void;
  onMover: (cita: CitaDto) => void;
}) {
  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${estilos.fila}`}>
      <span className="dato text-sm text-body">
        {hora(cita.startsAt)}–{hora(cita.endsAt)}
      </span>
      <a
        href={`/contactos/${cita.contactId}`}
        className={`min-w-0 flex-1 text-sm ${estilos.cita}`}
      >
        {cita.title ?? 'Sin título'}
      </a>
      <Badge role={ETIQUETA[cita.status].rol}>{ETIQUETA[cita.status].texto}</Badge>
      {/* Por qué se cayó (#700): se escribía y no se mostraba. */}
      {cita.status === 'cancelled' && cita.cancelReason && (
        <span className="w-full text-xs text-muted sm:w-auto">{cita.cancelReason}</span>
      )}
      {/* Cancelada acá y viva en Google: ocupa una hora que el
          vendedor ve libre, así que se dice en la cita. */}
      {cita.googleSyncError && (
        <span className="w-full text-xs text-warn-text">{cita.googleSyncError}</span>
      )}
      {/* El recordatorio que no salió (#1250). Sin esto la fila
          decía «Avisada» sobre alguien a quien no le llegó nada:
          el dueño no puede arreglar lo que no ve. */}
      {cita.avisoError && (
        <span className="w-full text-xs text-warn-text">{cita.avisoError}</span>
      )}
      <span className={estilos.acciones}>
        {puedeAgendar && SIGUIENTES[cita.status].map((s) => (
          <Button
            key={s.a}
            variant={s.a === 'cancelled' ? 'fantasma' : 'secundario'}
            size="chico"
            className={diseno.accion}
            disabled={moviendo === cita.id}
            onClick={() =>
              s.a === 'cancelled'
                ? onCancelar(cita)
                : onCambiar(cita, s.a)
            }
          >
            {s.texto}
          </Button>
        ))}
        {/* Mover solo donde se puede: una cita cancelada o que ya
            pasó no se mueve, se agenda otra (#836). El botón no
            aparece en vez de aparecer y fallar. */}
        {puedeAgendar && SE_PUEDE_MOVER.has(cita.status) && (
          <Button
            variant="fantasma"
            size="chico"
            className={diseno.accion}
            disabled={moviendo === cita.id}
            onClick={() => onMover(cita)}
          >
            Mover
          </Button>
        )}
      </span>
    </li>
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
  return tenant ? <AgendaDelNegocio key={tenant} tenant={tenant} /> : <section className={estilos.agenda}>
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

  // Agrupadas por día: una lista plana de catorce días no se lee.
  const porDia = new Map<string, CitaDto[]>();
  for (const c of [...(citas ?? [])].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const clave = claveDia(c.startsAt);
    porDia.set(clave, [...(porDia.get(clave) ?? []), c]);
  }

  /**
   * Preparar «Mover» desde cualquier fila (la lista o el calendario).
   *
   * Se conserva el LARGO de la cita y el campo arranca en la hora actual de
   * la cita, en local: mover es corregir, no escribir de cero (#836).
   */
  function prepararMover(cita: CitaDto) {
    setError(null);
    const d = new Date(cita.startsAt);
    const dos = (n: number) => String(n).padStart(2, '0');
    setNuevaHora(
      `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`,
    );
    setPorMover(cita);
  }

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
          <div className={estilos.periodo}>
            <p><CalendarDays aria-hidden="true" /> {vista === 'lista' ? 'Próximos 14 días' : 'Vista mensual'}</p>
            <Tabs value={vista} onValueChange={(v) => setVista(v as typeof vista)}>
              <TabsList className={diseno.pestanas} aria-label="Vista de citas">
                <TabsTrigger value="lista"><List aria-hidden="true" /> Lista</TabsTrigger>
                <TabsTrigger value="calendario"><CalendarDays aria-hidden="true" /> Calendario</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
      {error && !porMover && !porCancelar && (
        <AvisoResultado tono="error">
          {error}
        </AvisoResultado>
      )}

      {vista === 'lista' && errorLista && <AvisoDeCarga error={errorLista} reintentar={() => void cargar()} />}
      {vista === 'lista' && citas === null && !errorLista && <div role="status" aria-label="Cargando citas" className="grid gap-2">
        <Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" />
      </div>}
      {vista === 'lista' && citas !== null && (porDia.size === 0 ? (
        !errorLista && <div className={estilos.vacio}>
          <CalendarX aria-hidden="true" />
          <h2>Todavía no hay horas agendadas</h2>
          <p>Las próximas citas aparecerán aquí.</p>
        </div>
      ) : (
        [...porDia.entries()].map(([clave, delDia]) => (
          <div key={clave} className="flex w-full max-w-seccion flex-col gap-2">
            <h2 className={estilos.dia}>{dia(delDia[0].startsAt)}</h2>
            <ul>
              {delDia.map((c) => (
                <FilaCita
                  key={c.id}
                  cita={c}
                  moviendo={moviendo}
                  puedeAgendar={puedeAgendar}
                  onCambiar={(cita, a) => void cambiar(cita, a)}
                  onCancelar={(cita) => {
                    setError(null);
                    setPorCancelar(cita);
                    setMotivo('');
                  }}
                  onMover={prepararMover}
                />
              ))}
            </ul>
          </div>
        ))
      ))}
      {/* El calendario (#1368): el mes de un vistazo, para ver huecos y
          semanas sin leer una lista. Cada día ES el control: se toca y sus
          citas aparecen debajo con las mismas filas de la lista — las
          acciones son las mismas porque son el mismo componente. */}
      {vista === 'calendario' && (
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
                  {(porDiaMes.get(diaElegido) ?? []).length ? (
                    (() => {
                      const delDia = porDiaMes.get(diaElegido)!;
                      return (
                        <>
                          <h3 className="text-sm font-medium capitalize text-muted">
                            {dia(delDia[0].startsAt)}
                          </h3>
                          <ul className="flex flex-col gap-2">
                            {delDia.map((c) => (
                              <FilaCita
                                key={c.id}
                                cita={c}
                                moviendo={moviendo}
                                puedeAgendar={puedeAgendar}
                                onCambiar={(cita, a) => void cambiar(cita, a)}
                                onCancelar={(cita) => {
                                  setError(null);
                                  setPorCancelar(cita);
                                  setMotivo('');
                                }}
                                onMover={prepararMover}
                              />
                            ))}
                          </ul>
                        </>
                      );
                    })()
                  ) : (
                    <p className="text-sm text-muted">Ese día no tiene horas agendadas.</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
          </section>
          <PorQueSeCancelan />
        </TabsContent>
        <TabsContent value="disponibilidad" className={estilos.contenido}>
          {puedeVerHorarios && <HorariosDeAtencion />}
          {puedeVerHorarios && <DiasCerrados />}
          <GoogleCalendarConnection />
        </TabsContent>
        {puedeVerRecordatorios && <TabsContent value="recordatorios" className={estilos.contenido}>
          <RecordatoriosDeCita />
        </TabsContent>}
      </Tabs>
      <Dialog open={porCancelar !== null} onOpenChange={(abierto) => !abierto && setPorCancelar(null)}>
        <DialogContent className={estilos.dialogo}>
          <DialogHeader>
            <DialogTitle>Cancelar esta hora</DialogTitle>
            <DialogDescription>
              ¿Por qué se cayó? Queda en la cita y sirve para ver qué se repite. Puedes dejarlo en
              blanco.
            </DialogDescription>
          </DialogHeader>
          <Input
            aria-label="Motivo de la cancelación"
            placeholder="El cliente avisó que no podía"
            maxLength={200}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
          {error && <AvisoResultado tono="error">{error}</AvisoResultado>}
          <DialogFooter>
            <Button variant="secundario" onClick={() => setPorCancelar(null)}>
              Volver
            </Button>
            <Button
              disabled={Boolean(moviendo)}
              onClick={async () => {
                const cita = porCancelar;
                if (!cita) return;
                if (await cambiar(cita, 'cancelled', motivo.trim() || undefined)) setPorCancelar(null);
              }}
            >
              Cancelar la hora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={porMover !== null} onOpenChange={(abierto) => !abierto && setPorMover(null)}>
        <DialogContent className={estilos.dialogo}>
          <DialogHeader>
            <DialogTitle>Mover esta hora</DialogTitle>
            <DialogDescription>
              La cita es la misma y dura lo mismo: solo cambia cuándo. Si ya le habíamos recordado,
              se le vuelve a recordar para la hora nueva.
            </DialogDescription>
          </DialogHeader>
          <Input
            type="datetime-local"
            aria-label="Nueva hora de la cita"
            value={nuevaHora}
            onChange={(e) => setNuevaHora(e.target.value)}
          />
          {error && <AvisoResultado tono="error">{error}</AvisoResultado>}
          <DialogFooter>
            <Button variant="secundario" onClick={() => setPorMover(null)}>
              Volver
            </Button>
            <Button
              disabled={!nuevaHora || Boolean(moviendo)}
              onClick={async () => {
                const cita = porMover;
                if (!cita || !nuevaHora) return;
                if (await mover(cita, new Date(nuevaHora))) setPorMover(null);
              }}
            >
              Mover la hora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </section>
  );
}
