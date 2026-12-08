'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Mail, RefreshCw, UserPlus, UsersRound } from 'lucide-react';
import {
  AvisoResultado,
  Badge,
  Button,
  EncabezadoDePagina,
  Formulario,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  useSession,
} from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch } from '../lib/api';
import styles from './ajustes-cuenta.module.css';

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
  const tenant = useSelectedTenant();
  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;
  return <EquipoDelNegocio key={tenant} tenant={tenant} />;
}

function EquipoDelNegocio({ tenant }: { tenant: string }) {
  const { config, session } = useSession();
  const [datos, setDatos] = useState<{ miembros: MiembroDto[]; invitaciones: InvitacionDto[] } | null>(null);
  const [roles, setRoles] = useState<RolDisponible[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [errorInvitacion, setErrorInvitacion] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [form, setForm] = useState({ email: '', rol: 'USER' });
  const [enviando, setEnviando] = useState(false);
  const [quitando, setQuitando] = useState<string | null>(null);
  const [cambiando, setCambiando] = useState<string | null>(null);
  const cargaActual = useRef(0);

  const cargar = useCallback(async (signal?: AbortSignal) => {
    if (!session) return;
    const revision = ++cargaActual.current;
    setErrorCarga(null);
    const [equipo, disponibles] = await Promise.allSettled([
      apiFetch<{ miembros: MiembroDto[]; invitaciones: InvitacionDto[] }>(config, session, tenant, '/equipo', { signal }),
      apiFetch<RolDisponible[]>(config, session, tenant, '/roles', { signal }),
    ]);
    if (signal?.aborted || cargaActual.current !== revision) return;
    if (equipo.status === 'fulfilled') {
      setDatos(equipo.value);
    } else {
      setErrorCarga((equipo.reason as Error).message);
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
    const controller = new AbortController();
    void cargar(controller.signal);
    return () => controller.abort();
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
      setError((err as Error).message);
    } finally {
      setCambiando(null);
    }
  }

  async function invitar(e: FormEvent) {
    e.preventDefault();
    if (!session || !tenant || enviando) return;
    setEnviando(true);
    setErrorInvitacion(null);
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
      setErrorInvitacion((err as Error).message);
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
      setError((err as Error).message);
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
      setError((err as Error).message);
    } finally {
      setQuitando(null);
    }
  }

  const pudoCargarRoles = roles.some((r) => r.id);
  return (
    <div className={styles.vista}>
      <EncabezadoDePagina
        className={styles.cabecera}
        titulo="Tu equipo"
        apoyo="Administra quién entra al negocio y qué puede hacer con su propia cuenta."
      />

      {error && <AvisoResultado tono="error">{error}</AvisoResultado>}
      {ok && (
        <AvisoResultado tono="success">
          {ok}
          {ok.startsWith('Invitación') && ' Le llega un enlace para entrar y la invitación aparece abajo hasta que lo use.'}
        </AvisoResultado>
      )}

      {errorCarga ? (
        <div className={styles.errorCarga}>
          <p role="alert">{errorCarga}</p>
          <Button className={styles.accionDiscreta} variant="fantasma" onClick={() => void cargar()}>
            <RefreshCw aria-hidden className="size-4" /> Reintentar
          </Button>
        </div>
      ) : !datos ? (
        <div className={styles.pila} aria-busy="true" aria-label="Cargando equipo">
          <Skeleton className="h-24" />
          <Skeleton className="h-36" />
        </div>
      ) : (
        <div className={styles.pila}>
          <section className={styles.panel} aria-labelledby="equipo-invitar">
            <h2 id="equipo-invitar" className={styles.titulo}><UserPlus aria-hidden /> Invitar a alguien</h2>
            <Formulario onSubmit={invitar} className={styles.formulario}>
              <div className={`${styles.campos} ${styles.invitar}`}>
                <label className={styles.campo}>
                  Su correo
                  <Input
                    required
                    type="email"
                    value={form.email}
                    autoComplete="off"
                    aria-describedby={errorInvitacion ? 'equipo-error-invitacion' : undefined}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="vendedor@tunegocio.cl"
                    disabled={enviando}
                  />
                </label>
                <label className={styles.campo} htmlFor="equipo-rol-invitacion">
                  Con qué rol
                  <Select value={form.rol} disabled={enviando} onValueChange={(valor) => setForm({ ...form, rol: valor })}>
                    <SelectTrigger id="equipo-rol-invitacion"><SelectValue /></SelectTrigger>
                    <SelectContent className={styles.opciones}>
                      {roles.map((r) => (
                        <SelectItem key={r.name} value={r.name}>{r.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                <Button type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Invitar'}</Button>
              </div>
              {errorInvitacion && <p id="equipo-error-invitacion" role="alert" className="text-sm text-bad-text">{errorInvitacion}</p>}
            </Formulario>
          </section>

          <section className={styles.panel} aria-labelledby="equipo-acceso">
            <h2 id="equipo-acceso" className={styles.titulo}>
              <UsersRound aria-hidden /> Con acceso ({datos.miembros.length})
            </h2>
            {datos.miembros.length === 0 ? (
              <p className={styles.sinFilas}>Las personas aparecerán aquí cuando tengan acceso al negocio.</p>
            ) : (
              <ul className={styles.lista}>
                {datos.miembros.map((m) => (
                  <li key={m.userId} className={`${styles.fila} ${styles.miembro}`}>
                    <div className={styles.identidad}>
                      <strong>{m.nombre ?? m.email ?? 'Sin nombre'}</strong>
                      {m.email && m.nombre && <p className={styles.detalle}>{m.email}</p>}
                      <p className={styles.detalle}>Desde el <time className="dato" dateTime={m.desde}>{cuando(m.desde)}</time></p>
                    </div>
                    <div className={styles.accionesFila}>
                      {pudoCargarRoles ? (
                        <Select
                          value={roles.find((r) => r.name === m.rol)?.id ?? ''}
                          onValueChange={(id) => void cambiarRol(m, id)}
                          disabled={cambiando === m.userId}
                        >
                          <SelectTrigger className={styles.rolMiembro} aria-label={`Rol de ${m.nombre ?? m.email ?? 'esta persona'}`}>
                            <SelectValue placeholder={m.rol} />
                          </SelectTrigger>
                          <SelectContent className={styles.opciones}>
                            {roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Badge role="neutral">{m.rol}</Badge>
                      )}
                      <Button
                        className={`${styles.accionDiscreta} ${styles.accionPeligro}`}
                        variant="fantasma"
                        size="chico"
                        disabled={quitando === m.userId}
                        title={`Quitar acceso a ${m.nombre ?? m.email ?? 'esta persona'}`}
                        onClick={() => void quitar(m)}
                      >
                        Quitar acceso
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="equipo-pendientes">
            <h2 id="equipo-pendientes" className={styles.titulo}><Mail aria-hidden /> Invitaciones sin usar</h2>
            {datos.invitaciones.length === 0 ? (
              <p className={styles.sinFilas}>Aquí verás las invitaciones que todavía no se han usado.</p>
            ) : (
              <ul className={styles.lista}>
                {datos.invitaciones.map((i) => (
                  <li key={i.id} className={styles.fila}>
                    <div className={styles.identidad}>
                      <strong>{i.email ?? i.phone}</strong>
                      <p className={styles.detalle}>
                        {i.vencida
                          ? <Badge role="warn">Vencida</Badge>
                          : <>Vence el <time className="dato" dateTime={i.expiraEl}>{cuando(i.expiraEl)}</time></>}
                      </p>
                    </div>
                    <div className={styles.accionesFila}>
                      <Badge role="neutral">{i.rol}</Badge>
                      <Button
                        className={styles.accionDiscreta}
                        variant="fantasma"
                        size="chico"
                        disabled={quitando === i.id}
                        onClick={() => void cancelar(i)}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
