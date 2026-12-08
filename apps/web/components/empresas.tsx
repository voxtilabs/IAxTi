'use client';

import { Archive, ChevronRight, Pencil, Plus, Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AvisoResultado, Badge, Button, Checkbox, EncabezadoDePagina, EstadoVacio,
  Formulario, Input, Skeleton, useSession,
} from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, type EmpresaDto } from '../lib/api';
import estilos from './empresas.module.css';

// Empresas (#36, SPEC `10): varios contactos pertenecen a una organización.
interface Contacto {
  id: string;
  name: string | null;
  phone: string;
}

type Lista =
  | { estado: 'cargando' }
  | { estado: 'lista'; empresas: EmpresaDto[] }
  | { estado: 'error'; mensaje: string };

type Detalle =
  | { id: string; estado: 'cargando' }
  | { id: string; estado: 'listo'; contactos: Contacto[] }
  | { id: string; estado: 'error'; mensaje: string };

export function Empresas() {
  const tenant = useSelectedTenant();
  return tenant ? <EmpresasDelNegocio key={tenant} tenant={tenant} /> : (
    <section className={estilos.pagina} data-densidad="densa">
      <EncabezadoDePagina titulo="Empresas" className={estilos.cabecera} />
      <p className={estilos.nota}>Elige un negocio en el selector.</p>
    </section>
  );
}

function EmpresasDelNegocio({ tenant }: { tenant: string }) {
  const { config, session } = useSession();
  const [lista, setLista] = useState<Lista>({ estado: 'cargando' });
  const [revision, setRevision] = useState(0);
  const [buscar, setBuscar] = useState('');
  const [verArchivadas, setVerArchivadas] = useState(false);
  const [abierta, setAbierta] = useState<Detalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', rut: '' });
  const [guardando, setGuardando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [edicion, setEdicion] = useState({ name: '', rut: '' });
  const campoEmpresa = useRef<HTMLInputElement>(null);
  const campoBuscar = useRef<HTMLInputElement>(null);
  const campoEdicion = useRef<HTMLInputElement>(null);
  const origenEdicion = useRef<HTMLButtonElement>(null);
  const solicitudDetalle = useRef<AbortController | null>(null);
  const termino = buscar.trim();

  useEffect(() => {
    if (!session) return;
    const solicitud = new AbortController();
    setLista({ estado: 'cargando' });
    const q = new URLSearchParams();
    if (termino) q.set('buscar', termino);
    if (verArchivadas) q.set('archivadas', 'true');
    void apiFetch<EmpresaDto[]>(config, session, tenant, `/empresas${q.size ? `?${q}` : ''}`, {
      signal: solicitud.signal,
    }).then(
      (empresas) => {
        if (!solicitud.signal.aborted) setLista({ estado: 'lista', empresas });
      },
      (err: Error) => {
        if (!solicitud.signal.aborted) setLista({ estado: 'error', mensaje: err.message });
      },
    );
    return () => solicitud.abort();
  }, [config, revision, session, tenant, termino, verArchivadas]);

  useEffect(() => () => solicitudDetalle.current?.abort(), []);

  useEffect(() => {
    if (editando) campoEdicion.current?.focus();
  }, [editando]);

  function recargar() {
    setRevision((anterior) => anterior + 1);
  }

  async function crear(e: FormEvent) {
    e.preventDefault();
    if (!session || guardando) return;
    setGuardando(true);
    try {
      await apiFetch(config, session, tenant, '/empresas', {
        method: 'POST',
        body: JSON.stringify({ name: form.name, ...(form.rut.trim() ? { rut: form.rut.trim() } : {}) }),
      });
      setForm({ name: '', rut: '' });
      setError(null);
      recargar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGuardando(false);
    }
  }

  async function ver(e: EmpresaDto) {
    if (!session) return;
    solicitudDetalle.current?.abort();
    const solicitud = new AbortController();
    solicitudDetalle.current = solicitud;
    setAbierta({ id: e.id, estado: 'cargando' });
    try {
      const { contactos } = await apiFetch<EmpresaDto & { contactos: Contacto[] }>(
        config, session, tenant, `/empresas/${e.id}`, { signal: solicitud.signal },
      );
      if (!solicitud.signal.aborted) {
        setAbierta((actual) => actual?.id === e.id ? { id: e.id, estado: 'listo', contactos } : actual);
      }
    } catch (err) {
      if (!solicitud.signal.aborted) {
        const mensaje = (err as Error).message;
        setAbierta((actual) => actual?.id === e.id ? { id: e.id, estado: 'error', mensaje } : actual);
      }
    }
  }

  function alternarDetalle(e: EmpresaDto) {
    if (abierta?.id !== e.id) {
      void ver(e);
      return;
    }
    solicitudDetalle.current?.abort();
    setAbierta(null);
  }

  /**
   * Guarda los datos corregidos. El RUT vacío viaja como null y lo elimina.
   * El servidor lo valida y normaliza, y avisa si no es válido.
   */
  async function guardarEdicion(e: EmpresaDto) {
    if (!session || ocupado) return;
    setOcupado(e.id);
    try {
      await apiFetch(config, session, tenant, `/empresas/${e.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: edicion.name.trim(), rut: edicion.rut.trim() || null }),
      });
      setError(null);
      setEditando((actual) => actual === e.id ? null : actual);
      recargar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  async function archivar(e: EmpresaDto) {
    if (!session || ocupado) return;
    setOcupado(e.id);
    try {
      await apiFetch(config, session, tenant, `/empresas/${e.id}`, { method: 'DELETE' });
      setError(null);
      setAbierta((actual) => actual?.id === e.id ? null : actual);
      recargar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  return (
    <section className={estilos.pagina} data-densidad="densa">
      <EncabezadoDePagina titulo="Empresas" className={estilos.cabecera} />

      {error && <AvisoResultado tono="error">{error}</AvisoResultado>}

      <Formulario onSubmit={crear} className={estilos.formulario} aria-label="Crear empresa">
        <label className={estilos.campo}>
          Nombre de la empresa
          <Input
            ref={campoEmpresa}
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Constructora del Sur SpA"
          />
        </label>
        <label className={estilos.campo}>
          <span>RUT <span className={estilos.opcional}>(opcional)</span></span>
          <Input
            value={form.rut}
            onChange={(e) => setForm({ ...form, rut: e.target.value })}
            placeholder="76.086.428-5"
            className="dato"
          />
        </label>
        <Button type="submit" size="chico" className={estilos.crear} disabled={guardando}>
          <Plus aria-hidden="true" /> {guardando ? 'Creando…' : 'Crear empresa'}
        </Button>
      </Formulario>

      <div className={estilos.herramientas}>
        <div className={estilos.buscador}>
          <Search aria-hidden="true" />
          <Input
            ref={campoBuscar}
            type="search"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
            placeholder="Buscar por nombre o RUT"
            aria-label="Buscar empresa"
          />
        </div>
        <label className={estilos.archivadas}>
          <Checkbox
            checked={verArchivadas}
            onCheckedChange={(marcado) => setVerArchivadas(marcado === true)}
          />
          Ver también las archivadas
        </label>
      </div>

      <section className={estilos.resultados} aria-label="Lista de empresas" aria-busy={lista.estado === 'cargando'}>
        {lista.estado === 'cargando' && (
          <div className={estilos.carga} role="status" aria-label="Cargando empresas">
            <Skeleton className="h-3 w-40 max-w-full" />
            <Skeleton className="h-3 w-32 max-w-full" />
          </div>
        )}
        {lista.estado === 'error' && (
          <div className={estilos.error}>
            <p role="status">No pudimos cargar las empresas. {lista.mensaje}</p>
            <Button className={estilos.accion} variant="fantasma" size="chico" onClick={recargar}>Reintentar</Button>
          </div>
        )}
        {lista.estado === 'lista' && (lista.empresas.length === 0 ? (
          termino ? (
            <EstadoVacio
              compacto
              className={`${estilos.vacio} ${estilos.sinResultados}`}
              titulo="Ninguna empresa con eso"
              descripcion="Prueba con parte del nombre o con el RUT."
              accion={{ etiqueta: 'Borrar la búsqueda', onClick: () => { setBuscar(''); campoBuscar.current?.focus(); } }}
            />
          ) : (
            <EstadoVacio
              compacto
              className={estilos.vacio}
              titulo="Todavía no hay empresas"
              descripcion="Agrupa los contactos de una misma organización."
              accion={{ etiqueta: 'Crear la primera', onClick: () => campoEmpresa.current?.focus() }}
              pideleAIAxTi="¿Para qué me sirve agrupar mis contactos por empresa?"
            />
          )
        ) : (
          <>
            <div className={`${estilos.fila} ${estilos.columnas}`} aria-hidden="true">
              <div className={estilos.empresaYRut}>
                <span>Empresa</span>
                <span className={estilos.tituloRut}>RUT</span>
              </div>
              <span>Acciones</span>
            </div>
            <ul className={estilos.lista}>
              {lista.empresas.map((e) => {
                const detalle = abierta?.id === e.id ? abierta : null;
                const idDetalle = `contactos-empresa-${e.id}`;
                return (
                  <li key={e.id}>
                    <div className={estilos.fila}>
                      <button
                        type="button"
                        onClick={() => alternarDetalle(e)}
                        aria-expanded={!!detalle}
                        aria-controls={detalle ? idDetalle : undefined}
                        className={`${estilos.empresaYRut} ${estilos.verEmpresa}`}
                      >
                        <span className={estilos.identidad}>
                          <ChevronRight aria-hidden="true" />
                          <span>{e.name}</span>
                        </span>
                        <span className={`${estilos.rut} dato`}>
                          {e.rut ?? <span className={estilos.sinRut} aria-hidden="true">—</span>}
                        </span>
                      </button>
                      <div className={estilos.acciones}>
                        {e.archivedAt && <Badge role="neutral">Archivada</Badge>}
                        {!e.archivedAt && (
                          <>
                            <Button
                              variant="fantasma"
                              size="chico"
                              className={estilos.accion}
                              onClick={(evento) => {
                                origenEdicion.current = evento.currentTarget;
                                setEditando(e.id);
                                setEdicion({ name: e.name, rut: e.rut ?? '' });
                              }}
                            >
                              <Pencil aria-hidden="true" /> Editar
                            </Button>
                            <Button
                              variant="fantasma"
                              size="chico"
                              className={estilos.accion}
                              disabled={ocupado === e.id}
                              onClick={() => void archivar(e)}
                            >
                              <Archive aria-hidden="true" /> Archivar
                            </Button>
                          </>
                        )}
                      </div>
                    </div>

                    {editando === e.id && (
                      <Formulario
                        className={`${estilos.formulario} ${estilos.editar}`}
                        aria-label={`Editar ${e.name}`}
                        onSubmit={(ev) => {
                          ev.preventDefault();
                          void guardarEdicion(e);
                        }}
                      >
                        <label className={estilos.campo}>
                          Nombre
                          <Input
                            ref={campoEdicion}
                            required
                            value={edicion.name}
                            onChange={(ev) => setEdicion({ ...edicion, name: ev.target.value })}
                          />
                        </label>
                        <label className={estilos.campo}>
                          RUT
                          <Input
                            className="dato"
                            value={edicion.rut}
                            onChange={(ev) => setEdicion({ ...edicion, rut: ev.target.value })}
                          />
                        </label>
                        <div className={estilos.accionesEdicion}>
                          <Button size="chico" className={estilos.crear} type="submit" disabled={ocupado === e.id}>
                            {ocupado === e.id ? 'Guardando…' : 'Guardar'}
                          </Button>
                          <Button
                            size="chico"
                            className={estilos.accion}
                            variant="fantasma"
                            onClick={() => {
                              setEditando(null);
                              origenEdicion.current?.focus();
                            }}
                          >
                            Dejar como estaba
                          </Button>
                        </div>
                      </Formulario>
                    )}

                    {detalle && (
                      <div id={idDetalle} className={estilos.detalle} aria-busy={detalle.estado === 'cargando'}>
                        <h2>Contactos de esta empresa</h2>
                        {detalle.estado === 'cargando' && <Skeleton className="h-3 w-32 max-w-full" />}
                        {detalle.estado === 'error' && (
                          <div className={estilos.error}>
                            <p role="status">{detalle.mensaje}</p>
                            <Button className={estilos.accion} variant="fantasma" size="chico" onClick={() => void ver(e)}>Reintentar</Button>
                          </div>
                        )}
                        {detalle.estado === 'listo' && (
                          detalle.contactos.length === 0 ? (
                            <p className={estilos.nota}>Puedes asociar contactos desde la ficha de cada uno.</p>
                          ) : (
                            <ul className={estilos.contactos}>
                              {detalle.contactos.map((c) => (
                                <li key={c.id}>
                                  <a href={`/contactos/${c.id}`}>
                                    {c.name ?? <span className="dato">{c.phone}</span>}
                                  </a>
                                </li>
                              ))}
                            </ul>
                          )
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        ))}
      </section>
    </section>
  );
}
