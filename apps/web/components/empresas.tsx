'use client';

import { AvisoResultado, Checkbox, EncabezadoDePagina, Formulario } from '@iaxti/ui/react';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Archive, Building2, Pencil, Plus, Search } from 'lucide-react';
import { Badge, Button, EstadoVacio, Input, Skeleton, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, avisoDe, type Aviso, type EmpresaDto, mensajeDeError, ApiError } from '../lib/api';
import { SinPermiso } from './sin-permiso';
import estilos from './empresas.module.css';

// Empresas (#36, SPEC §10): el CRM cuando quien te compra no es una persona
// sino una oficina, y varios contactos pertenecen a la misma.
//
// La API estaba completa y no había pantalla. Peor: vivía en /v1/v1/empresas
// por un prefijo repetido (#340), así que la ruta documentada devolvía 404.
// Eso ya está arreglado; esto es la pantalla.

interface Contacto {
  id: string;
  name: string | null;
  phone: string;
}

export function Empresas() {
  const tenant = useSelectedTenant();
  return tenant ? <EmpresasDelNegocio key={tenant} tenant={tenant} /> : <section className={estilos.pagina}>
    <EncabezadoDePagina titulo="Empresas" className={estilos.cabecera} />
    <p className="text-sm text-muted">Elige un negocio en el selector.</p>
  </section>;
}

function EmpresasDelNegocio({ tenant }: { tenant: string }) {
  const { config, session } = useSession();
  const [items, setItems] = useState<EmpresaDto[] | null>(null);
  const [buscar, setBuscar] = useState('');
  const [verArchivadas, setVerArchivadas] = useState(false);
  const [abierta, setAbierta] = useState<{ empresa: EmpresaDto; contactos: Contacto[] } | null>(null);
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [errorDetalle, setErrorDetalle] = useState<Aviso | null>(null);
  const [errorLista, setErrorLista] = useState<(Aviso & { sinPermiso: boolean }) | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', rut: '' });
  const [guardando, setGuardando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [edicion, setEdicion] = useState({ name: '', rut: '' });
  const solicitudDetalle = useRef<AbortController | null>(null);
  useEffect(() => () => solicitudDetalle.current?.abort(), []);

  useEffect(() => {
    if (!session) return;
    const solicitud = new AbortController();
    const consulta = new URLSearchParams();
    if (buscar.trim()) consulta.set('buscar', buscar.trim());
    if (verArchivadas) consulta.set('archivadas', 'true');
    setItems(null);
    setErrorLista(null);
    void apiFetch<EmpresaDto[]>(config, session, tenant, `/empresas${consulta.size ? `?${consulta}` : ''}`, { signal: solicitud.signal })
      .then((empresas) => { if (!solicitud.signal.aborted) setItems(empresas); })
      .catch((e: unknown) => {
        if (!solicitud.signal.aborted) setErrorLista({ ...avisoDe(e), sinPermiso: e instanceof ApiError && e.status === 403 });
      });
    return () => solicitud.abort();
  }, [config, session, tenant, buscar, verArchivadas, revision]);

  function recargar() { setRevision((actual) => actual + 1); }

  async function crear(e: FormEvent) {
    e.preventDefault();
    if (!session || !tenant || guardando) return;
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
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  async function ver(e: EmpresaDto, reintentar = false) {
    if (!session || !tenant) return;
    solicitudDetalle.current?.abort();
    setAbierta(null);
    setErrorDetalle(null);
    if (detalleId === e.id && !reintentar) {
      setDetalleId(null);
      return;
    }
    setDetalleId(e.id);
    const solicitud = new AbortController();
    solicitudDetalle.current = solicitud;
    try {
      const d = await apiFetch<{ empresa: EmpresaDto; contactos: Contacto[] }>(
        config, session, tenant, `/empresas/${e.id}`, { signal: solicitud.signal },
      );
      if (!solicitud.signal.aborted) setAbierta(d);
    } catch (err) {
      if (!solicitud.signal.aborted) setErrorDetalle(avisoDe(err));
    }
  }

  /**
   * Guarda los datos corregidos. El RUT vacío viaja como `null` y eso lo
   * BORRA; el servidor lo valida y lo normaliza, y si está malo lo dice.
   */
  async function guardarEdicion(e: EmpresaDto) {
    if (!session || !tenant || ocupado) return;
    setOcupado(e.id);
    try {
      await apiFetch(config, session, tenant, `/empresas/${e.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: edicion.name.trim(), rut: edicion.rut.trim() || null }),
      });
      setError(null);
      setEditando(null);
      recargar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setOcupado(null);
    }
  }

  async function archivar(e: EmpresaDto) {
    if (!session || !tenant || ocupado) return;
    setOcupado(e.id);
    try {
      await apiFetch(config, session, tenant, `/empresas/${e.id}`, { method: 'DELETE' });
      setError(null);
      if (detalleId === e.id) {
        solicitudDetalle.current?.abort();
        setAbierta(null);
        setDetalleId(null);
      }
      recargar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setOcupado(null);
    }
  }

  const campoEmpresa = useRef<HTMLInputElement>(null);

  return (
    <section className={estilos.pagina} data-densidad="densa">
      <EncabezadoDePagina
        titulo="Empresas"
        className={estilos.cabecera}
      />

      {error && (
        <AvisoResultado tono="error">
          {error}
        </AvisoResultado>
      )}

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
          RUT (opcional)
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
        <div className={estilos.buscador} role="search" aria-label="Empresas">
        <Search aria-hidden="true" />
        <Input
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

      <section className={estilos.resultados} aria-label="Lista de empresas" aria-busy={items === null && !errorLista}>
      {errorLista ? errorLista.sinPermiso ? <SinPermiso que="Empresas" /> : (
        <div className={estilos.error}>
          <AvisoResultado tono="error" persistente>
            {errorLista.texto}
            {errorLista.rastro && <p className="dato break-all text-rotulo text-muted">{errorLista.rastro}</p>}
          </AvisoResultado>
          <Button variant="fantasma" size="chico" className={estilos.accion} onClick={recargar}>Reintentar</Button>
        </div>
      ) : items === null ? (
        <div className={estilos.carga} role="status" aria-label="Cargando empresas"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
      ) : items.length === 0 ? (
        /**
         * Dos vacíos distintos, y la ACCIÓN es lo que los distingue (#588).
         *
         * El panel que había ya decía bien cuál era cuál —«ninguna con eso» vs
         * «todavía no hay»— pero los dos terminaban en nada. Y son dos
         * callejones diferentes: del primero se sale borrando la búsqueda, del
         * segundo creando la primera empresa. Un estado vacío que no ofrece la
         * salida correcta obliga a adivinar cuál de las dos cosas pasó.
         */
        buscar ? (
          <EstadoVacio
            compacto
            className={`${estilos.vacio} ${estilos.sinResultados}`}
            titulo="Ninguna empresa con eso"
            descripcion="Puede ser que esté escrita distinto. Prueba con parte del nombre o con el RUT."
            accion={{ etiqueta: 'Borrar la búsqueda', onClick: () => setBuscar('') }}
          />
        ) : (
          <EstadoVacio
            compacto
            conMarca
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
          <div className={estilos.empresaYRut}><span>Empresa</span><span className={estilos.tituloRut}>RUT</span></div>
          <span>Acciones</span>
        </div>
        <ul className={estilos.lista}>
          {items.map((e) => (
            <li key={e.id}>
              <div className={estilos.fila}>
                <button
                  type="button"
                  onClick={() => void ver(e)}
                  aria-expanded={detalleId === e.id}
                  aria-controls={detalleId === e.id ? `empresa-${e.id}` : undefined}
                  className={`${estilos.empresaYRut} ${estilos.verEmpresa}`}
                >
                  <span className={estilos.identidad}><Building2 size={15} aria-hidden="true" /><span>{e.name}</span></span>
                  <span className={`dato ${estilos.rut}`}>{e.rut ?? <span className={estilos.sinRut} aria-hidden="true">—</span>}</span>
                </button>
                <div className={estilos.acciones}>
                {e.archivedAt && <Badge role="neutral">Archivada</Badge>}
                {!e.archivedAt && (
                  <>
                    {/* Editar una empresa (#480). `PUT /empresas/:id`
                        existe desde #217 y no la llamaba nadie: un nombre
                        mal escrito o un RUT que faltaba solo se arreglaban
                        archivándola y creando otra — y con ella se iban
                        los contactos colgados. */}
                    <Button
                      variant="fantasma"
                      size="chico"
                      className={estilos.accion}
                      onClick={() => {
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
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    void guardarEdicion(e);
                  }}
                >
                  <label className={estilos.campo}>
                    Nombre
                    <Input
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
                  <Button type="submit" size="chico" disabled={ocupado === e.id}>
                    {ocupado === e.id ? 'Guardando…' : 'Guardar'}
                  </Button>
                  <Button type="button" variant="fantasma" size="chico" onClick={() => setEditando(null)}>
                    Dejar como estaba
                  </Button>
                  </div>
                </Formulario>
              )}

              {detalleId === e.id && (
                <div id={`empresa-${e.id}`} className={estilos.detalle} aria-busy={!abierta && !errorDetalle}>
                  <p className="rotulo">Contactos de esta empresa</p>
                  {errorDetalle ? <div className={estilos.error}>
                    <AvisoResultado tono="error" persistente>
                      {errorDetalle.texto}
                      {errorDetalle.rastro && <p className="dato break-all text-rotulo text-muted">{errorDetalle.rastro}</p>}
                    </AvisoResultado>
                    <Button variant="fantasma" size="chico" className={estilos.accion} onClick={() => void ver(e, true)}>Reintentar</Button>
                  </div> : !abierta ? <p role="status" className="mt-2 text-sm text-muted">Cargando contactos…</p> : abierta.contactos.length === 0 ? (
                    <p className="mt-2 text-sm text-muted">
                      Ninguno todavía. Se cuelgan desde la ficha de cada contacto.
                    </p>
                  ) : (
                    <ul className={estilos.contactos}>
                      {abierta.contactos.map((c) => (
                        <li key={c.id}>
                          <Link href={`/contactos/${c.id}`} className="text-sm text-ink hover:text-action-text hover:underline">
                            {c.name ?? <span className="dato">{c.phone}</span>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        </>
      )}
      </section>
    </section>
  );
}
