'use client';

import { AvisoResultado, EncabezadoDePagina, Formulario, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@iaxti/ui/react';

import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Mail, UserPlus, UsersRound } from 'lucide-react';
import { Badge, Button, Input, Skeleton, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, mensajeDeError } from '../lib/api';
import estilos from './equipo.module.css';

// El equipo (#28, SPEC §22): quién entra al negocio y con qué rol.
//
// La API estaba completa —listar, invitar, cancelar, quitar acceso— y no
// había pantalla. Y "Invita a tu equipo" es un PASO DEL ONBOARDING: sin
// forma de hacerlo desde la app, ese paso solo se podía completar llamando
// a la API a mano.

interface MiembroDto {
  userId: string;
  nombre: string | null;
  email: string | null;
  rol: string;
  desde: string;
}

interface InvitacionDto {
  id: string;
  email: string | null;
  phone: string | null;
  rol: string;
  expiraEl: string;
  vencida: boolean;
}

interface RolDisponible {
  id: string;
  name: string;
}

function cuando(iso: string): string {
  return new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function Equipo() {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [datos, setDatos] = useState<{ miembros: MiembroDto[]; invitaciones: InvitacionDto[] } | null>(null);
  const [roles, setRoles] = useState<RolDisponible[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [form, setForm] = useState({ email: '', rol: 'USER' });
  const [enviando, setEnviando] = useState(false);
  const [quitando, setQuitando] = useState<string | null>(null);
  const [cambiando, setCambiando] = useState<string | null>(null);
  const idRolInvitacion = useId();

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    const [equipo, disponibles] = await Promise.allSettled([
      apiFetch<{ miembros: MiembroDto[]; invitaciones: InvitacionDto[] }>(config, session, tenant, '/equipo'),
      apiFetch<RolDisponible[]>(config, session, tenant, '/roles'),
    ]);
    if (equipo.status === 'fulfilled') {
      setDatos(equipo.value);
      setError(null);
    } else {
      setError(mensajeDeError(equipo.reason));
      setDatos({ miembros: [], invitaciones: [] });
    }
    // Sin el catálogo siguen disponibles los roles base, igual que antes.
    setRoles(
      disponibles.status === 'fulfilled'
        ? disponibles.value
        : // Sin el catálogo siguen los roles base por NOMBRE: alcanza para
          // invitar, no para cambiarle el rol a alguien —eso pide el id— y
          // por eso el selector de la fila se apaga cuando esto pasa.
          [
            { id: '', name: 'ADMIN' },
            { id: '', name: 'SUPERVISOR' },
            { id: '', name: 'USER' },
          ],
    );
  }, [config, session, tenant]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  /**
   * Le cambia el rol a alguien del equipo. Lo que NO se comprueba acá es
   * quedarse sin administradores: eso lo decide el servidor en la misma
   * transacción, porque el equipo puede cambiar entre que esta pantalla
   * cargó y el clic.
   */
  async function cambiarRol(m: MiembroDto, roleId: string) {
    if (!session || !tenant || !roleId || cambiando) return;
    const rol = roles.find((r) => r.id === roleId);
    if (!rol || rol.name === m.rol) return;
    setCambiando(m.userId);
    setOk(null);
    try {
      await apiFetch(config, session, tenant, '/roles/assign', {
        method: 'POST',
        body: JSON.stringify({ userId: m.userId, roleId }),
      });
      setError(null);
      setOk(`${m.nombre ?? m.email ?? 'Esa persona'} ahora es ${rol.name}.`);
      await cargar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setCambiando(null);
    }
  }

  async function invitar(e: FormEvent) {
    e.preventDefault();
    if (!session || !tenant || enviando) return;
    setEnviando(true);
    try {
      await apiFetch(config, session, tenant, '/equipo/invitaciones', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setOk(`Invitación enviada a ${form.email}.`);
      setError(null);
      setForm({ email: '', rol: form.rol });
      await cargar();
    } catch (err) {
      setError(mensajeDeError(err));
      setOk(null);
    } finally {
      setEnviando(false);
    }
  }

  async function cancelar(inv: InvitacionDto) {
    if (!session || !tenant || quitando) return;
    setQuitando(inv.id);
    try {
      await apiFetch(config, session, tenant, `/equipo/invitaciones/${inv.id}`, { method: 'DELETE' });
      setError(null);
      await cargar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setQuitando(null);
    }
  }

  async function quitar(m: MiembroDto) {
    if (!session || !tenant || quitando) return;
    setQuitando(m.userId);
    try {
      await apiFetch(config, session, tenant, `/equipo/miembros/${m.userId}`, { method: 'DELETE' });
      setError(null);
      await cargar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setQuitando(null);
    }
  }

  if (datos === null) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <section className={estilos.vista}>
      <EncabezadoDePagina
        titulo="Tu equipo"
        apoyo="Quién entra al negocio y qué puede hacer."
      />

      {error && (
        <AvisoResultado tono="error">
          {error}
        </AvisoResultado>
      )}
      {ok && (
        <AvisoResultado tono="success">
          {ok}
          {/* El detalle del enlace es de la invitación, no de un cambio de
              rol: pegado siempre, decía una cosa falsa la mitad de las
              veces. */}
          {ok.startsWith('Invitación') &&
            ' Le llega un enlace para entrar; mientras no lo use, la invitación aparece abajo.'}
        </AvisoResultado>
      )}

      <Formulario onSubmit={invitar} className={estilos.bloque}>
        <h2 className={estilos.titulo}><UserPlus aria-hidden /> Invitar a alguien</h2>
        <div className={estilos.formulario}>
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-ink">
            Su correo
            <Input
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="vendedor@tunegocio.cl"
            />
          </label>
          <div className="flex min-w-0 flex-col gap-1 text-sm font-medium text-ink">
            <label htmlFor={idRolInvitacion}>Con qué rol</label>
            <Select value={form.rol} onValueChange={(valor) => setForm({ ...form, rol: valor })}>
              <SelectTrigger id={idRolInvitacion} className="h-control min-w-0 bg-field text-base">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r.name} value={r.name}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Invitar'}
          </Button>
        </div>
      </Formulario>

      <div className={estilos.bloque}>
        <h2 className={estilos.titulo}><UsersRound aria-hidden /> Con acceso ({datos.miembros.length})</h2>
        <ul>
          {datos.miembros.map((m) => (
            <li key={m.userId} className={estilos.fila}>
              <div className={estilos.identidad}>
                <p className="text-sm font-medium text-ink">
                  {m.nombre ?? m.email ?? 'Sin nombre'}
                </p>
                {m.email && m.nombre && <p className="text-xs text-muted">{m.email}</p>}
                <p className="mt-0.5 text-xs text-muted">Desde el <time dateTime={m.desde}>{cuando(m.desde)}</time></p>
              </div>
              {/* Cambiar el rol (#460). `POST /roles/assign` existía desde
                  #73 y no la llamaba nadie: el rol con el que alguien entró
                  era el rol que tenía para siempre, y la única salida era
                  quitarle el acceso y volver a invitarlo. */}
              <div className={estilos.acciones}>
                {roles.some((r) => r.id) ? (
                  <Select
                    value={roles.find((r) => r.name === m.rol)?.id ?? ''}
                    onValueChange={(id) => void cambiarRol(m, id)}
                    disabled={cambiando === m.userId}
                  >
                    <SelectTrigger className="h-9 min-w-0 bg-field text-sm" aria-label={`Rol de ${m.nombre ?? m.email ?? 'esta persona'}`}>
                      <SelectValue placeholder={m.rol} />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                ) : (
                  <Badge role="neutral">{m.rol}</Badge>
                )}
                <Button
                  variant="quitar"
                  size="chico"
                  disabled={quitando === m.userId}
                  onClick={() => void quitar(m)}
                >
                  Quitar acceso
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className={estilos.bloque}>
        <h2 className={estilos.titulo}><Mail aria-hidden /> Invitaciones sin usar</h2>
        {datos.invitaciones.length > 0 ? (
          <ul>
            {datos.invitaciones.map((i) => (
              <li key={i.id} className={estilos.fila}>
                <div className={estilos.identidad}>
                  <p className="text-sm font-medium text-ink">{i.email ?? i.phone}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Badge role="neutral">{i.rol}</Badge>
                    {i.vencida ? <Badge role="warn">Vencida</Badge> : (
                      <span className="text-xs text-muted">Vence el <time dateTime={i.expiraEl}>{cuando(i.expiraEl)}</time></span>
                    )}
                  </div>
                </div>
                <Button
                  className="justify-self-start sm:justify-self-end"
                  variant="fantasma"
                  size="chico"
                  disabled={quitando === i.id}
                  onClick={() => void cancelar(i)}
                >
                  Cancelar
                </Button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted">Aquí verás las invitaciones que todavía no se han usado.</p>}
      </div>
    </section>
  );
}
