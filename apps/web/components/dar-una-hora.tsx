'use client';

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CalendarPlus, Clock3, Pencil, RefreshCw, Search, UserRound } from 'lucide-react';
import {
  Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
  DialogTrigger, Input, useSession,
} from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { ApiError, apiFetch, avisoDe } from '../lib/api';
import type { Carga } from './use-carga';
import estilos from './agenda.module.css';
import vista from './agenda-vista.module.css';

/**
 * Dar una hora desde la agenda (#460).
 *
 * `GET /agenda/huecos` y `POST /agenda` existen desde #57 y las usaba solo
 * el asistente, por sus herramientas. Quien atiende por teléfono —o quien
 * necesita agendar por alguien que no escribió por WhatsApp— no tenía
 * dónde: la agenda mostraba las horas dadas y ninguna forma de dar una.
 *
 * Los huecos salen del servidor, no de una grilla dibujada acá: ya
 * descuentan lo agendado, el respiro entre citas y la anticipación mínima.
 * Una grilla propia ofrecería horas que la API va a rechazar.
 */
interface Hueco {
  inicio: string;
  fin: string;
  hora: string;
}

interface ContactoLigero {
  id: string;
  name: string | null;
  phone: string | null;
}

type Busqueda =
  | { estado: 'pendiente' | 'buscando' }
  | { estado: 'ok'; contactos: ContactoLigero[] }
  | { estado: 'error'; aviso: string };

type CargaHuecos = Exclude<Carga<Hueco[]>, { estado: 'nada-que-pedir' }>;

function hoy(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function DarUnaHora({ onAgendada }: { onAgendada: () => void }) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [abierto, setAbierto] = useState(false);
  const [dia, setDia] = useState(hoy());
  const [cargaHuecos, setCargaHuecos] = useState<CargaHuecos>({ estado: 'cargando' });
  const [busqueda, setBusqueda] = useState('');
  const [resultado, setResultado] = useState<Busqueda>({ estado: 'pendiente' });
  const [elegido, setElegido] = useState<ContactoLigero | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [agendando, setAgendando] = useState<string | null>(null);
  const solicitudHuecos = useRef<AbortController | null>(null);
  const solicitudContactos = useRef<AbortController | null>(null);
  const consultarDiaActual = useRef<(() => Promise<void>) | null>(null);
  const campoDia = useRef<HTMLInputElement>(null);
  const campoBusqueda = useRef<HTMLInputElement>(null);
  const botonCambiar = useRef<HTMLButtonElement>(null);
  const id = useId();

  const consultarHuecos = useCallback(async () => {
    if (!session || !tenant || !abierto || !dia) return;
    solicitudHuecos.current?.abort();
    const solicitud = new AbortController();
    solicitudHuecos.current = solicitud;
    const { signal } = solicitud;
    setCargaHuecos({ estado: 'cargando' });
    try {
      const libres = await apiFetch<Hueco[]>(config, session, tenant, `/agenda/huecos?dia=${dia}`, { signal });
      if (!signal.aborted) setCargaHuecos({ estado: 'ok', dato: libres });
    } catch (err) {
      if (signal.aborted) return;
      setCargaHuecos(err instanceof ApiError && err.status === 403
        ? { estado: 'sin-permiso' }
        : { estado: 'falla', aviso: avisoDe(err) });
    }
  }, [config, session, tenant, dia, abierto]);

  useEffect(() => {
    consultarDiaActual.current = consultarHuecos;
    void consultarHuecos();
    return () => {
      consultarDiaActual.current = null;
      solicitudHuecos.current?.abort();
    };
  }, [consultarHuecos]);

  useEffect(() => () => solicitudContactos.current?.abort(), []);

  useEffect(() => {
    if (elegido) botonCambiar.current?.focus();
  }, [elegido]);

  async function cargarHuecos() {
    await consultarDiaActual.current?.();
  }

  function cambiarApertura(abrir: boolean) {
    if (!abrir) {
      solicitudHuecos.current?.abort();
      solicitudContactos.current?.abort();
      setCargaHuecos({ estado: 'cargando' });
      setResultado((actual) => actual.estado === 'buscando' ? { estado: 'pendiente' } : actual);
      setAviso(null);
    }
    setAbierto(abrir);
  }

  async function buscar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const termino = busqueda.trim();
    if (!session || !tenant || !termino || agendando) return;
    solicitudContactos.current?.abort();
    const solicitud = new AbortController();
    solicitudContactos.current = solicitud;
    const { signal } = solicitud;
    setElegido(null);
    setResultado({ estado: 'buscando' });
    try {
      const r = await apiFetch<{ items: ContactoLigero[] }>(
        config,
        session,
        tenant,
        `/contacts?q=${encodeURIComponent(termino)}&limit=5`,
        { signal },
      );
      if (!signal.aborted) setResultado({ estado: 'ok', contactos: r.items });
    } catch (err) {
      if (!signal.aborted) setResultado({ estado: 'error', aviso: avisoDe(err).texto });
    }
  }

  async function agendar(h: Hueco) {
    if (!session || !tenant || !elegido || agendando) return;
    setAgendando(h.inicio);
    setAviso(null);
    try {
      await apiFetch(config, session, tenant, '/agenda', {
        method: 'POST',
        body: JSON.stringify({ contactId: elegido.id, inicio: h.inicio, fin: h.fin }),
      });
      setElegido(null);
      setResultado({ estado: 'pendiente' });
      setBusqueda('');
      await cargarHuecos();
      onAgendada();
    } catch (err) {
      // La hora se puede haber tomado entre que se cargó y el clic: el
      // servidor lo rechaza y por eso los huecos se vuelven a pedir.
      setAviso(avisoDe(err).texto);
      await cargarHuecos();
    } finally {
      setAgendando(null);
    }
  }

  if (!tenant) return null;
  const hayHuecos = cargaHuecos.estado === 'ok' && cargaHuecos.dato.length > 0;

  return (
    <Dialog open={abierto} onOpenChange={cambiarApertura}>
      <DialogTrigger asChild>
        <Button size="chico" className={vista.nuevaHora}>
          <CalendarPlus aria-hidden="true" /> Dar una hora
        </Button>
      </DialogTrigger>
      <DialogContent className={`${vista.dialogo} ${vista.reservaDialogo}`}>
        <DialogHeader className="mb-3">
          <DialogTitle>Dar una hora</DialogTitle>
          <DialogDescription>Busca el contacto y elige un horario libre.</DialogDescription>
        </DialogHeader>
        {aviso && <p className={estilos.errorReserva} role="alert">{aviso}</p>}

        <div className={estilos.formReserva}>
          <label className={estilos.campo}>
            Día
            <Input ref={campoDia} type="date" value={dia} disabled={Boolean(agendando)} onChange={(e) => {
              solicitudHuecos.current?.abort();
              setCargaHuecos({ estado: 'cargando' });
              setDia(e.target.value);
            }} />
          </label>
          <div className={estilos.campo}>
            <label htmlFor={`${id}-buscar`}>¿Para quién?</label>
            <form className={estilos.busquedaReserva} onSubmit={buscar}>
              <Input
                ref={campoBusqueda}
                id={`${id}-buscar`}
                value={busqueda}
                disabled={Boolean(agendando)}
                onChange={(e) => {
                  solicitudContactos.current?.abort();
                  setResultado({ estado: 'pendiente' });
                  setBusqueda(e.target.value);
                }}
                placeholder="Nombre o teléfono"
              />
              <Button type="submit" variant="fantasma" size="chico" className={estilos.accion} disabled={Boolean(agendando)}>
                <Search aria-hidden="true" /> Buscar
              </Button>
            </form>
          </div>
        </div>

        {resultado.estado === 'buscando' && <p role="status" className={estilos.descripcion}>Buscando contactos…</p>}
        {resultado.estado === 'error' && <p className={estilos.errorReserva} role="alert">{resultado.aviso}</p>}
        {resultado.estado === 'ok' && resultado.contactos.length === 0 && (
          <p role="status" className={estilos.descripcion}>No encontramos a nadie con eso.</p>
        )}
        {resultado.estado === 'ok' && resultado.contactos.length > 0 && !elegido && (
          <ul className={estilos.resultadosReserva}>
            {resultado.contactos.map((c) => (
              <li key={c.id}>
                <Button variant="fantasma" size="chico" className={`${estilos.accion} ${estilos.contactoReserva}`} onClick={() => setElegido(c)}>
                  <UserRound aria-hidden="true" />
                  <span>
                    {c.name ?? 'Sin nombre'}
                    {c.phone && <span className="dato text-muted">{c.phone}</span>}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}

        {elegido && (
          <p className={`${estilos.contactoElegido} mt-2 text-sm text-body`}>
            Para <span className="font-medium text-ink">{elegido.name ?? elegido.phone}</span>{' '}
            <Button ref={botonCambiar} variant="fantasma" size="chico" className={estilos.accion} disabled={Boolean(agendando)} onClick={() => {
              setElegido(null);
              campoBusqueda.current?.focus();
            }}>
              <Pencil aria-hidden="true" /> Cambiar
            </Button>
          </p>
        )}

        <div className="mt-4">
          {!dia ? <p className={estilos.descripcion}>Elige un día para consultar las horas libres.</p> : cargaHuecos.estado === 'cargando' ? (
            <p role="status" className={estilos.descripcion}>Buscando horas libres…</p>
          ) : cargaHuecos.estado === 'falla' ? (
            <div className={estilos.errorReserva}>
              <p role="alert">{cargaHuecos.aviso.texto}</p>
              <Button variant="fantasma" size="chico" className={estilos.accion} onClick={() => {
                campoDia.current?.focus({ preventScroll: true });
                void cargarHuecos();
              }}>
                <RefreshCw aria-hidden="true" /> Reintentar
              </Button>
            </div>
          ) : cargaHuecos.estado === 'sin-permiso' ? (
            <p className={estilos.descripcion} role="status">Necesitas permiso para consultar las horas libres de este negocio.</p>
          ) : cargaHuecos.dato.length === 0 ? (
            // Sin horarios definidos no hay huecos, y es la causa más común:
            // decirlo acá evita buscar el problema en la agenda.
            <p className="text-sm text-muted">
              Ese día no tiene horas libres. Revisa los horarios en que atiendes en Disponibilidad.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {cargaHuecos.dato.map((h) => (
                <li key={h.inicio}>
                  <Button
                    variant="fantasma"
                    size="chico"
                    className={estilos.accion}
                    disabled={!elegido || Boolean(agendando)}
                    onClick={() => void agendar(h)}
                  >
                    <Clock3 aria-hidden="true" /> {agendando === h.inicio ? '…' : h.hora}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {!elegido && hayHuecos && (
            <p className="mt-2 text-xs text-muted">Elige primero a quién le das la hora.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
