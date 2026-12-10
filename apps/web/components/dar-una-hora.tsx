'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CalendarPlus, Clock3, Pencil, RefreshCw, Search, UserRound } from 'lucide-react';
import { AvisoResultado, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, Input, useSession, nombreVisible, segundaLinea } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { ApiError, apiFetch, avisoDe, type Aviso, mensajeDeError } from '../lib/api';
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

type ResultadoBusqueda =
  | { estado: 'inicial' | 'buscando' }
  | { estado: 'ok'; contactos: ContactoLigero[] }
  | { estado: 'error'; aviso: Aviso };

function hoy(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function DarUnaHora({ onAgendada }: { onAgendada: () => void }) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [abierto, setAbierto] = useState(false);
  const [dia, setDia] = useState(hoy());
  const [huecos, setHuecos] = useState<Hueco[] | null>(null);
  const [errorHuecos, setErrorHuecos] = useState<(Aviso & { sinPermiso: boolean }) | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [resultado, setResultado] = useState<ResultadoBusqueda>({ estado: 'inicial' });
  const [elegido, setElegido] = useState<ContactoLigero | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [agendando, setAgendando] = useState<string | null>(null);
  const solicitudHuecos = useRef<AbortController | null>(null);
  const solicitudContactos = useRef<AbortController | null>(null);
  const campoBusqueda = useRef<HTMLInputElement>(null);
  const botonCambiar = useRef<HTMLButtonElement>(null);
  const idBusqueda = useId();

  const cargarHuecos = useCallback(async () => {
    if (!session || !tenant || !abierto || !dia) return;
    solicitudHuecos.current?.abort();
    const solicitud = new AbortController();
    solicitudHuecos.current = solicitud;
    setHuecos(null);
    setErrorHuecos(null);
    try {
      const libres = await apiFetch<Hueco[]>(config, session, tenant, `/agenda/huecos?dia=${dia}`, { signal: solicitud.signal });
      if (!solicitud.signal.aborted) setHuecos(libres);
    } catch (err) {
      if (!solicitud.signal.aborted) {
        setErrorHuecos({ ...avisoDe(err), sinPermiso: err instanceof ApiError && err.status === 403 });
      }
    }
  }, [config, session, tenant, dia, abierto]);
  useEffect(() => {
    void cargarHuecos();
    return () => solicitudHuecos.current?.abort();
  }, [cargarHuecos]);
  useEffect(() => () => solicitudContactos.current?.abort(), []);
  useEffect(() => {
    if (abierto && elegido) botonCambiar.current?.focus();
  }, [abierto, elegido]);

  async function buscar() {
    if (!session || !tenant || !busqueda.trim() || agendando) return;
    solicitudContactos.current?.abort();
    const solicitud = new AbortController();
    solicitudContactos.current = solicitud;
    setResultado({ estado: 'buscando' });
    setElegido(null);
    setAviso(null);
    try {
      const r = await apiFetch<{ items: ContactoLigero[] }>(
        config,
        session,
        tenant,
        `/contacts?q=${encodeURIComponent(busqueda.trim())}&limit=5`,
        { signal: solicitud.signal },
      );
      if (solicitud.signal.aborted) return;
      setResultado({ estado: 'ok', contactos: r.items });
    } catch (err) {
      if (!solicitud.signal.aborted) setResultado({ estado: 'error', aviso: avisoDe(err) });
    }
  }

  async function agendar(h: Hueco) {
    if (!session || !tenant || !elegido || agendando) return;
    setAviso(null);
    setAgendando(h.inicio);
    try {
      await apiFetch(config, session, tenant, '/agenda', {
        method: 'POST',
        body: JSON.stringify({ contactId: elegido.id, inicio: h.inicio, fin: h.fin }),
      });
      setAviso(null);
      setElegido(null);
      setResultado({ estado: 'inicial' });
      setBusqueda('');
      setAbierto(false);
      onAgendada();
    } catch (err) {
      // La hora se puede haber tomado entre que se cargó y el clic: el
      // servidor lo rechaza y por eso los huecos se vuelven a pedir.
      setAviso(mensajeDeError(err));
      await cargarHuecos();
    } finally {
      setAgendando(null);
    }
  }

  if (!tenant) return null;

  return (
    <Dialog open={abierto} onOpenChange={(valor) => {
      if (agendando) return;
      if (!valor) {
        solicitudContactos.current?.abort();
        setResultado((previo) => previo.estado === 'buscando' ? { estado: 'inicial' } : previo);
        setAviso(null);
      }
      setAbierto(valor);
    }}>
      <DialogTrigger asChild><Button size="chico" className={vista.nuevaHora}>
        <CalendarPlus aria-hidden="true" /> Dar una hora
      </Button></DialogTrigger>
      <DialogContent className={`${vista.dialogo} ${vista.reservaDialogo}`}>
        <DialogHeader>
          <DialogTitle>Dar una hora</DialogTitle>
          <DialogDescription>Busca el contacto y elige un horario libre.</DialogDescription>
        </DialogHeader>

        {aviso && <AvisoResultado tono="error" persistente>{aviso}</AvisoResultado>}

        <div className={estilos.formReserva}>
          <label className={estilos.campo}>
            Día
            <Input type="date" value={dia} disabled={Boolean(agendando)} onChange={(e) => {
              solicitudHuecos.current?.abort();
              setHuecos(null);
              setErrorHuecos(null);
              setDia(e.target.value);
            }} />
          </label>
          <div className={estilos.campo}>
            <label htmlFor={idBusqueda}>¿Para quién?</label>
            <form className={estilos.busquedaReserva} onSubmit={(e) => {
              e.preventDefault();
              void buscar();
            }}>
              <Input
                ref={campoBusqueda}
                id={idBusqueda}
                value={busqueda}
                disabled={Boolean(agendando)}
                onChange={(e) => {
                  solicitudContactos.current?.abort();
                  setResultado({ estado: 'inicial' });
                  setBusqueda(e.target.value);
                }}
                placeholder="Nombre o teléfono"
              />
              <Button type="submit" size="chico" variant="fantasma" className={estilos.accion} disabled={Boolean(agendando)}>
                <Search aria-hidden="true" /> Buscar
              </Button>
            </form>
          </div>
        </div>

        {resultado.estado === 'buscando' && <p role="status" className={estilos.descripcion}>Buscando contactos…</p>}
        {resultado.estado === 'error' && (
          <div role="alert" className={estilos.errorReserva}>
            <p>{resultado.aviso.texto}</p>
            {resultado.aviso.rastro && <p className="dato text-rotulo">{resultado.aviso.rastro}</p>}
          </div>
        )}
        {resultado.estado === 'ok' && resultado.contactos.length === 0 && (
          <p role="status" className={estilos.descripcion}>No encontramos a nadie con eso.</p>
        )}
        {resultado.estado === 'ok' && resultado.contactos.length > 0 && !elegido && (
          <ul className={estilos.resultadosReserva}>
            {resultado.contactos.map((c) => (
              <li key={c.id}>
                <Button variant="fantasma" size="chico" className={`${estilos.accion} ${estilos.contactoReserva}`} onClick={() => setElegido(c)}>
                  {/* `nombreVisible` y no `?? 'Sin nombre'` (#1139): un contacto
                      sin nombre tiene teléfono, y «Sin nombre +56955550101» es
                      peor que el número solo — ocupa el doble y no dice nada.
                      La segunda línea queda solo si aporta. */}
                  <UserRound aria-hidden="true" />
                  <span>
                    {nombreVisible({ name: c.name, phone: c.phone })}
                    {segundaLinea({ name: c.name, phone: c.phone }) && (
                      <span className="dato text-muted">{c.phone}</span>
                    )}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}

        {elegido && (
          <p className={`${estilos.contactoElegido} mt-2 text-sm text-body`}>
            Para <span className="font-medium text-ink">{nombreVisible({ name: elegido.name, phone: elegido.phone })}</span>{' '}
            <Button ref={botonCambiar} variant="fantasma" size="chico" className={estilos.accion} disabled={Boolean(agendando)} onClick={() => {
              setElegido(null);
              campoBusqueda.current?.focus();
            }}>
              <Pencil aria-hidden="true" /> Cambiar
            </Button>
          </p>
        )}

        <div className="mt-4">
          {!dia ? (
            <p className="text-sm text-muted">Elige una fecha para ver horas libres.</p>
          ) : errorHuecos ? (
            <div className="space-y-2">
              <AvisoResultado tono="error" persistente>
                {errorHuecos.texto}
                {errorHuecos.rastro && <p className="dato break-all text-rotulo text-muted">{errorHuecos.rastro}</p>}
              </AvisoResultado>
              {!errorHuecos.sinPermiso && <Button variant="fantasma" size="chico" className={estilos.accion} onClick={() => void cargarHuecos()}>
                <RefreshCw aria-hidden="true" /> Reintentar
              </Button>}
            </div>
          ) : huecos === null ? (
            <p className="text-sm text-muted" role="status">Buscando horas libres…</p>
          ) : huecos.length === 0 ? (
            // Sin horarios definidos no hay huecos, y es la causa más común:
            // decirlo acá evita buscar el problema en la agenda.
            <p className="text-sm text-muted">
              Ese día no tiene horas libres. Revisa los horarios en que atiendes, en Disponibilidad.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {huecos.map((h) => (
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
          {!elegido && huecos && huecos.length > 0 && (
            <p className="mt-2 text-xs text-muted">Elige primero a quién le das la hora.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
