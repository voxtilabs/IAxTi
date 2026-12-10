'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CopyPlus, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  Badge,
  Button,
  Checkbox,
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
import { ApiError, apiFetch, avisoDe, type Aviso } from '../lib/api';
import { SinPermiso } from './sin-permiso';
import styles from './configuracion-catalogos.module.css';

// Roles personalizados (#73): "recepcionista", "contador", "socio" —
// clonar un base y marcar permisos del catálogo. Los permisos de módulos
// apagados aparecen deshabilitados CON explicación, no escondidos.

interface RolDto {
  id: string;
  name: string;
  base: boolean;
  clonedFrom: string | null;
  permissions: string[];
}

interface PermisoDto {
  permission: string;
  moduleId: string;
  active: boolean;
}

export function Roles() {
  const tenant = useSelectedTenant();
  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;
  return <RolesDelNegocio key={tenant} tenant={tenant} />;
}

function RolesDelNegocio({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const [roles, setRoles] = useState<RolDto[] | null>(null);
  const [catalogo, setCatalogo] = useState<PermisoDto[]>([]);
  const [nombre, setNombre] = useState('');
  const [clonarDe, setClonarDe] = useState('USER');
  const [editando, setEditando] = useState<RolDto | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [errorCarga, setErrorCarga] = useState<Aviso | null>(null);
  const [errorClon, setErrorClon] = useState<Aviso | null>(null);
  const [errorEdicion, setErrorEdicion] = useState<Aviso | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [clonando, setClonando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const operacionEnCurso = useRef(false);
  const tituloEditor = useRef<HTMLHeadingElement>(null);
  const origenEditor = useRef<HTMLButtonElement>(null);
  const entradaNombre = useRef<HTMLInputElement>(null);
  const revision = useRef(0);

  const cargar = useCallback(async (signal?: AbortSignal) => {
    if (!session) return;
    const actual = ++revision.current;
    // Se limpia antes de pedir: los permisos son POR negocio, así que quedarse
    // con el «esto no es para ti» del anterior dejaría la pantalla cerrada en
    // uno donde sí se puede, hasta que alguien recargue.
    setSinPermiso(false);
    setErrorCarga(null);
    try {
      const [nuevosRoles, nuevosCatalogo] = await Promise.all([
        apiFetch<RolDto[]>(config, session, tenant, '/roles', { signal }),
        apiFetch<PermisoDto[]>(config, session, tenant, '/roles/catalogo', { signal }),
      ]);
      if (signal?.aborted || revision.current !== actual) return;
      setRoles(nuevosRoles);
      setCatalogo(nuevosCatalogo);
    } catch (err) {
      if (signal?.aborted || revision.current !== actual) return;
      /**
       * Un 403 no es una caída (#815).
       *
       * Esto dibujaba `mensajeDeError(err)` en un aviso de error: el texto
       * crudo que escribió el servidor, que para un USER que entró por URL era
       * lo único que veía de esta pantalla. La guarda del shell ya no deja
       * llegar hasta acá, pero sigue habiendo un camino: el arranque se pide
       * UNA vez por sesión y negocio, así que a quien le quitan el permiso a
       * mitad de sesión el navegador le sigue diciendo que lo tiene. Ese caso
       * tiene que verse igual que el otro, no como un fallo.
       *
       * Por `status` y no por el texto del mensaje: el texto lo escribe el
       * servidor y cambia, el código no.
       */
      if (err instanceof ApiError && err.status === 403) {
        setSinPermiso(true);
        return;
      }
      setErrorCarga(avisoDe(err));
    }
  }, [config, session, tenant]);
  useEffect(() => {
    const controller = new AbortController();
    void cargar(controller.signal);
    return () => controller.abort();
  }, [cargar]);

  useEffect(() => {
    if (editando) {
      tituloEditor.current?.focus();
    } else if (origenEditor.current) {
      const anterior = origenEditor.current;
      (anterior.isConnected && !anterior.disabled ? anterior : entradaNombre.current)?.focus();
      origenEditor.current = null;
    }
  }, [editando]);

  if (sinPermiso) return <SinPermiso que="Roles" />;

  const clonar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!session || !nombre.trim() || operacionEnCurso.current) return;
    operacionEnCurso.current = true;
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    setErrorClon(null);
    setClonando(true);
    try {
      const rol = await apiFetch<RolDto>(config, session, tenant, '/roles', {
        method: 'POST',
        body: JSON.stringify({ name: nombre, cloneFrom: clonarDe }),
      });
      origenEditor.current = submitter instanceof HTMLButtonElement ? submitter : null;
      setNombre('');
      setEditando(rol);
      setMarcados(new Set(rol.permissions));
      setErrorEdicion(null);
      await cargar();
    } catch (err) {
      setErrorClon(avisoDe(err));
    } finally {
      operacionEnCurso.current = false;
      setClonando(false);
    }
  };

  const guardar = async () => {
    if (!session || !editando || operacionEnCurso.current) return;
    operacionEnCurso.current = true;
    setErrorEdicion(null);
    setGuardando(true);
    try {
      await apiFetch(config, session, tenant, `/roles/${editando.id}`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: [...marcados] }),
      });
      setEditando(null);
      await cargar();
    } catch (err) {
      setErrorEdicion(avisoDe(err));
    } finally {
      operacionEnCurso.current = false;
      setGuardando(false);
    }
  };

  const porModulo = new Map<string, PermisoDto[]>();
  for (const p of catalogo) {
    porModulo.set(p.moduleId, [...(porModulo.get(p.moduleId) ?? []), p]);
  }

  return (
    <div className={`${styles.vista} ${styles.vistaRoles}`}>
      <EncabezadoDePagina
        className={styles.cabecera}
        titulo="Quién puede qué"
        apoyo="Clona un rol base para ajustar los permisos a las tareas de tu equipo."
      />

      {errorCarga ? (
        <div className={styles.errorCarga}>
          <p role="alert">
            {errorCarga.texto}
            {errorCarga.rastro && <span className="dato mt-1 block break-all text-rotulo">{errorCarga.rastro}</span>}
          </p>
          <Button variant="fantasma" onClick={() => void cargar()}>
            <RefreshCw aria-hidden className="size-4" /> Reintentar
          </Button>
        </div>
      ) : !roles ? (
        <div className={styles.resumen} aria-busy="true" aria-label="Cargando roles">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : (
        <div className={styles.pila}>
          <div className={styles.resumen}>
            <section className={styles.panel} aria-labelledby="roles-lista">
              <h2 id="roles-lista" className={styles.titulo}><KeyRound aria-hidden /> Roles del negocio</h2>
              {roles.length === 0 ? (
                <p className={styles.sinFilas}>Los roles disponibles en este negocio aparecerán aquí.</p>
              ) : (
                <ul className={styles.lista}>
                  {roles.map((r) => (
                    <li key={r.id} className={styles.fila}>
                      <div className={styles.identidad}>
                        <strong>{r.name}</strong>
                        <p className={styles.detalle}>
                          {r.base ? 'Permisos fijos' : `Desde ${r.clonedFrom ?? 'un rol base'} · ${r.permissions.length} permisos`}
                        </p>
                      </div>
                      {r.base ? (
                        <Badge role="neutral">Rol base</Badge>
                      ) : (
                        <Button
                          variant="fantasma"
                          size="chico"
                          disabled={guardando || clonando}
                          aria-expanded={editando?.id === r.id}
                          aria-controls={editando?.id === r.id ? 'roles-editor' : undefined}
                          onClick={(e) => {
                            origenEditor.current = e.currentTarget;
                            setEditando(r);
                            setMarcados(new Set(r.permissions));
                            setErrorEdicion(null);
                          }}
                        >
                          Editar permisos
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.panel} aria-labelledby="roles-clonar">
              <h2 id="roles-clonar" className={styles.titulo}><CopyPlus aria-hidden /> Clonar un rol</h2>
              <p className={styles.ayuda}>El rol nuevo parte con los permisos del rol que elijas.</p>
              <Formulario onSubmit={clonar} className={styles.formulario} aria-busy={clonando}>
                <div className={`${styles.campos} ${styles.camposClonar}`}>
                  <label className={styles.campo}>
                    Nombre del rol nuevo
                    <Input
                      ref={entradaNombre}
                      placeholder="Ej: Recepcionista"
                      value={nombre}
                      disabled={clonando}
                      onChange={(e) => setNombre(e.target.value)}
                    />
                  </label>
                  <label className={styles.campo} htmlFor="roles-desde">
                    Clonar desde
                    <Select value={clonarDe} onValueChange={setClonarDe} disabled={clonando}>
                      <SelectTrigger id="roles-desde"><SelectValue /></SelectTrigger>
                      <SelectContent className={styles.opciones}>
                        <SelectItem value="USER">USER</SelectItem>
                        <SelectItem value="SUPERVISOR">SUPERVISOR</SelectItem>
                        <SelectItem value="ADMIN">ADMIN</SelectItem>
                      </SelectContent>
                    </Select>
                  </label>
                </div>
                {errorClon && (
                  <p role="alert" className="text-sm text-bad-text">
                    {errorClon.texto}
                    {errorClon.rastro && <span className="dato mt-1 block break-all text-rotulo">{errorClon.rastro}</span>}
                  </p>
                )}
                <div className={styles.botonera}>
                  <Button type="submit" disabled={!nombre.trim() || clonando || guardando} data-testid="clonar-rol">
                    {clonando ? 'Clonando…' : 'Clonar'}
                  </Button>
                </div>
              </Formulario>
            </section>
          </div>

          {editando && (
            <section id="roles-editor" className={styles.panel} aria-labelledby="roles-permisos" aria-busy={guardando}>
              <div className={styles.linea}>
                <h2 id="roles-permisos" ref={tituloEditor} tabIndex={-1} className={styles.titulo}>
                  <ShieldCheck aria-hidden /> Permisos de {editando.name}
                </h2>
                <span role="status" className="text-sm text-muted">{marcados.size} seleccionados</span>
              </div>
              <div className={styles.modulos}>
                {[...porModulo.entries()].map(([moduleId, permisos]) => (
                  <fieldset key={moduleId} className={styles.modulo}>
                    <legend className="text-sm font-semibold text-ink">{moduleId}</legend>
                    {permisos.every((p) => !p.active) && <p className={styles.detalle}>Módulo apagado en tu plan.</p>}
                    <div className={styles.permisos}>
                      {permisos.map((p) => (
                        <label key={p.permission} className={styles.permiso} aria-disabled={!p.active || undefined}>
                          <Checkbox
                            disabled={!p.active || guardando}
                            checked={marcados.has(p.permission)}
                            onCheckedChange={(activo) => {
                              setMarcados((actuales) => {
                                const sig = new Set(actuales);
                                if (activo) sig.add(p.permission);
                                else sig.delete(p.permission);
                                return sig;
                              });
                            }}
                          />
                          <span className="dato">{p.permission}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
              {errorEdicion && (
                <p role="alert" className="mt-3 text-sm text-bad-text">
                  {errorEdicion.texto}
                  {errorEdicion.rastro && <span className="dato mt-1 block break-all text-rotulo">{errorEdicion.rastro}</span>}
                </p>
              )}
              <div className={`${styles.botonera} mt-3`}>
                <Button data-testid="guardar-rol" variant="secundario" disabled={guardando || clonando} onClick={() => void guardar()}>
                  {guardando ? 'Guardando…' : 'Guardar permisos'}
                </Button>
                <Button variant="fantasma" disabled={guardando} onClick={() => setEditando(null)}>Cancelar</Button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
