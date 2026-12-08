'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { AvisoResultado, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, Input, useSession, nombreVisible, segundaLinea } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, avisoDe, type Aviso, mensajeDeError } from '../lib/api';
import estilos from './agenda-vista.module.css';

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
  const [errorHuecos, setErrorHuecos] = useState<Aviso | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [contactos, setContactos] = useState<ContactoLigero[]>([]);
  const [elegido, setElegido] = useState<ContactoLigero | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [agendando, setAgendando] = useState<string | null>(null);
  const solicitudHuecos = useRef<AbortController | null>(null);
  const solicitudContactos = useRef<AbortController | null>(null);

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
      if (!solicitud.signal.aborted) setErrorHuecos(avisoDe(err));
    }
  }, [config, session, tenant, dia, abierto]);
  useEffect(() => {
    void cargarHuecos();
    return () => solicitudHuecos.current?.abort();
  }, [cargarHuecos]);
  useEffect(() => () => solicitudContactos.current?.abort(), []);

  async function buscar() {
    if (!session || !tenant || !busqueda.trim()) return;
    solicitudContactos.current?.abort();
    const solicitud = new AbortController();
    solicitudContactos.current = solicitud;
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
      setContactos(r.items);
      setAviso(r.items.length === 0 ? 'No encontramos a nadie con eso.' : null);
    } catch (err) {
      if (!solicitud.signal.aborted) setAviso(mensajeDeError(err));
    }
  }

  async function agendar(h: Hueco) {
    if (!session || !tenant || !elegido || agendando) return;
    setAgendando(h.inicio);
    try {
      await apiFetch(config, session, tenant, '/agenda', {
        method: 'POST',
        body: JSON.stringify({ contactId: elegido.id, inicio: h.inicio, fin: h.fin }),
      });
      setAviso(null);
      setElegido(null);
      setContactos([]);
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
        setAviso(null);
      }
      setAbierto(valor);
    }}>
      <DialogTrigger asChild><Button className={estilos.nuevaHora}>
        <CalendarPlus aria-hidden="true" className="size-4" /> Dar una hora
      </Button></DialogTrigger>
      <DialogContent className={estilos.dialogo}>
      <DialogHeader>
        <DialogTitle>Dar una hora</DialogTitle>
        <DialogDescription>Elige un contacto, una fecha y uno de los horarios disponibles.</DialogDescription>
      </DialogHeader>

      {aviso && <AvisoResultado tono="error">{aviso}</AvisoResultado>}

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium text-ink">
          Día
          <Input type="date" className="dato w-44" value={dia} onChange={(e) => {
            setHuecos(null);
            setErrorHuecos(null);
            setDia(e.target.value);
          }} />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm font-medium text-ink">
          ¿Para quién?
          <span className="flex gap-2">
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void buscar();
                }
              }}
              placeholder="Nombre o teléfono"
            />
            <Button type="button" variant="secundario" onClick={() => void buscar()}>Buscar</Button>
          </span>
        </label>
      </div>

      {contactos.length > 0 && !elegido && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {contactos.map((c) => (
            <li key={c.id}>
              <Button variant="fantasma" size="chico" onClick={() => setElegido(c)}>
                {/* `nombreVisible` y no `?? 'Sin nombre'` (#1139): un contacto
                    sin nombre tiene teléfono, y «Sin nombre +56955550101» es
                    peor que el número solo — ocupa el doble y no dice nada.
                    La segunda línea queda solo si aporta. */}
                {nombreVisible({ name: c.name, phone: c.phone })}
                {segundaLinea({ name: c.name, phone: c.phone }) && (
                  <span className="dato ml-2 text-muted">{c.phone}</span>
                )}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {elegido && (
        <p className="mt-2 text-sm text-body">
          Para <span className="font-medium text-ink">{elegido.name ?? elegido.phone}</span>{' '}
          <Button variant="fantasma" size="chico" onClick={() => setElegido(null)}>cambiar</Button>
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
            <Button variant="fantasma" size="chico" onClick={() => void cargarHuecos()}>Reintentar</Button>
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
                  variant={elegido ? 'secundario' : 'fantasma'}
                  size="chico"
                  disabled={!elegido || Boolean(agendando)}
                  onClick={() => void agendar(h)}
                >
                  {agendando === h.inicio ? '…' : h.hora}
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
