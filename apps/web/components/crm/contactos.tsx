'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AvisoResultado, Avatar, Badge, Button, DataTable, DropdownMenu, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuTrigger, EncabezadoDePagina, EstadoVacio, Input, Skeleton,
  useSession, type ColumnDef, type SortingState, type RowSelectionState,
} from '@iaxti/ui/react';
import { ChevronDown, ChevronRight, Download, FileSpreadsheet, FileText, Search, Upload } from 'lucide-react';
import { useSelectedTenant } from '../tenant-switcher';
import { crmClient } from '@iaxti/sdk';
import { EtiquetarSeleccion } from './etiquetar-seleccion';
import { OrigenContacto } from './origen-contacto';
import { apiDescargar, apiDescargarBinario } from '../../lib/api';
import estilos from './contactos.module.css';

interface ContactoItem {
  id: string;
  phone: string | null;
  rut: string | null;
  lastActivityAt: string;
  name: string | null;
  email: string | null;
  origin: string;
  optedOutAt: string | null;
}

const columnas: ColumnDef<ContactoItem, unknown>[] = [
  { id: 'name', accessorKey: 'name', header: 'Contacto', enableHiding: false, cell: ({ row: { original: contacto } }) => (
    <div className="min-w-0">
      <a className={estilos.contacto} href={`/contactos/${contacto.id}`}>
        <Avatar nombre={contacto.name} fallback={contacto.phone ?? contacto.email ?? 'Contacto'} size="chico" className={estilos.avatar} />
        <span className={estilos.identidad}>
          <span className={estilos.nombre}>{contacto.name ?? 'Sin nombre aún'}</span>
          <span className={estilos.datos}>
            {contacto.phone && <span className={estilos.telefono}>{contacto.phone}</span>}
            {!contacto.phone && contacto.email && <span className="sm:hidden">{contacto.email}</span>}
            {contacto.origin && <span className="inline-flex sm:hidden"><OrigenContacto origen={contacto.origin} /></span>}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted sm:hidden" strokeWidth={1.65} aria-hidden="true" />
      </a>
      {contacto.optedOutAt && <Badge role="bad" className={estilos.noContactar}>No contactar</Badge>}
    </div>
  ) },
  { id: 'origin', accessorKey: 'origin', header: 'Origen', cell: ({ row }) => <OrigenContacto origen={row.original.origin} /> },
  { id: 'rut', accessorKey: 'rut', header: 'RUT', enableSorting: false, cell: ({ row }) => <span className={estilos.numero}>{row.original.rut ?? '—'}</span> },
  { id: 'activity', accessorKey: 'lastActivityAt', header: 'Actividad', cell: ({ row }) => (
    <time dateTime={row.original.lastActivityAt} className={estilos.numero}>{new Date(row.original.lastActivityAt).toLocaleDateString('es-CL')}</time>
  ) },
];
const FILAS_VACIAS: ContactoItem[] = [];

/** /contactos (#34): búsqueda, cursor y la puerta a la importación. */
export function Contactos() {
  const tenant = useSelectedTenant();
  return tenant ? <ContactosDelNegocio key={tenant} tenant={tenant} /> : (
    <section className={estilos.pagina} data-densidad="densa">
      <EncabezadoDePagina titulo="Contactos" className={estilos.cabecera} />
      <p className={estilos.nota}>Elige un negocio en el selector.</p>
    </section>
  );
}

function ContactosDelNegocio({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const client = useMemo(() => session ? crmClient({ apiUrl: config.apiUrl, token: session.access_token, tenantId: tenant }) : null, [config.apiUrl, session, tenant]);
  const [sorting, setSorting] = useState<SortingState>([{ id: 'activity', desc: true }]);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [currentCursor, setCurrentCursor] = useState<string>();
  const [history, setHistory] = useState<Array<string | undefined>>([]);
  const [q, setQ] = useState('');
  const [revision, setRevision] = useState(0);
  const campoBuscar = useRef<HTMLInputElement>(null);
  const [exportando, setExportando] = useState(false);
  const [avisoExportacion, setAvisoExportacion] = useState<string | null>(null);
  const termino = q.trim();
  const { id: sort, desc } = sorting[0] ?? { id: 'activity', desc: true };
  const consulta = useMemo(() => {
    const query = new URLSearchParams({ limit: '25', sort, order: desc ? 'desc' : 'asc' });
    if (termino) query.set('q', termino);
    if (currentCursor) query.set('cursor', currentCursor);
    return { client, query, termino, revision };
  }, [client, currentCursor, desc, revision, sort, termino]);
  const [respuesta, setRespuesta] = useState<(
    | { estado: 'listo'; items: ContactoItem[]; nextCursor: string | null }
    | { estado: 'error'; mensaje: string }
  ) & { consulta: typeof consulta }>();
  const resultado = respuesta?.consulta === consulta ? respuesta : null;
  const loading = resultado === null;
  const items = resultado?.estado === 'listo' ? resultado.items : null;
  const paginaAnterior = respuesta?.estado === 'listo' &&
    respuesta.consulta.client === client && respuesta.consulta.termino === termino ? respuesta : null;
  // Durante el ordenamiento o la paginación conservamos el foco de la tabla.
  const mantieneTabla = loading && !!paginaAnterior?.items.length;
  const filas = items ?? (mantieneTabla ? paginaAnterior.items : FILAS_VACIAS);
  const cursor = resultado?.estado === 'listo' ? resultado.nextCursor : mantieneTabla ? paginaAnterior.nextCursor : null;
  const contactosSeleccionados = (items ?? FILAS_VACIAS).filter((contacto) => selection[contacto.id]).map((contacto) => contacto.id);

  useEffect(() => {
    if (!consulta.client) return;
    let vigente = true;
    void consulta.client.contacts<ContactoItem>(consulta.query).then(
      (pagina) => { if (vigente) setRespuesta({ consulta, estado: 'listo', ...pagina }); },
      (err: Error) => { if (vigente) setRespuesta({ consulta, estado: 'error', mensaje: err.message }); },
    );
    return () => { vigente = false; };
  }, [consulta]);

  function firstPage() {
    setCurrentCursor(undefined);
    setHistory([]);
    setSelection({});
  }

  function limpiarBusqueda() {
    setQ('');
    firstPage();
    campoBuscar.current?.focus();
  }

  /**
   * Llevarse la cartera en CSV (#460).
   *
   * `GET /contacts/exportar` existe desde #248 y no la llamaba nadie: se
   * podía importar una planilla y no sacarla. La contraparte de "trae tu
   * lista" es "llévatela cuando quieras", y sin botón esa promesa dependía
   * de escribirnos.
   */
  /**
   * Y la misma lista en una planilla de verdad (#709).
   *
   * El CSV se queda para quien lo necesita para importar a otro sistema. Pero
   * casi siempre lo que se quiere es ABRIRLA, y ahí el CSV falla por dos cosas
   * que el BOM no arregla: Excel con configuración de Chile espera punto y
   * coma —así que todo llega en una columna— y no tiene tipos, así que un
   * +56981234567 se abre como 5,6981E+10.
   */
  async function exportarXlsx() {
    if (!session || exportando) return;
    setExportando(true);
    setAvisoExportacion(null);
    try {
      const { blob, nombre } = await apiDescargarBinario(
        config,
        session,
        tenant,
        '/contacts/exportar.xlsx',
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setAvisoExportacion((err as Error).message);
    } finally {
      setExportando(false);
    }
  }

  async function exportar() {
    if (!session || exportando) return;
    setExportando(true);
    setAvisoExportacion(null);
    try {
      const { texto, nombre } = await apiDescargar(config, session, tenant, '/contacts/exportar');
      // El BOM lo pone el servidor para que Excel en español abra los
      // acentos bien; acá se respeta el texto tal cual llegó.
      const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setAvisoExportacion((err as Error).message);
    } finally {
      setExportando(false);
    }
  }

  const estadoLista = loading ? (mantieneTabla ? null : (
    <div className={estilos.carga} aria-hidden="true">
      <Skeleton className="h-3.5 w-40 max-w-full" />
      <Skeleton className="h-3.5 w-32 max-w-full" />
      <Skeleton className="h-3.5 w-36 max-w-full" />
    </div>
  )) : resultado.estado === 'error' ? (
    <div className={estilos.error}>
      <p role="status">No pudimos cargar los contactos. {resultado.mensaje}</p>
      <Button className={estilos.botonHerramienta} variant="secundario" size="chico" onClick={() => {
        setRevision((anterior) => anterior + 1);
        campoBuscar.current?.focus();
      }}>Reintentar</Button>
    </div>
  ) : items?.length === 0 ? (
    <EstadoVacio compacto className={`${estilos.vacio} ${termino ? estilos.sinResultados : ''}`}
      titulo={termino ? `Nada con “${termino}”` : 'Aquí empieza tu cartera de contactos'}
      descripcion={termino ? 'Prueba con el teléfono o con parte del nombre.' : 'Cada persona que escriba aparece aquí con su historia. Si ya tienes una planilla, impórtala para empezar.'}
      accion={termino ? { etiqueta: 'Limpiar búsqueda', onClick: limpiarBusqueda } : { etiqueta: 'Importar contactos', href: '/contactos/importar' }}
    />
  ) : null;

  return (
    <section className={estilos.pagina} data-densidad="densa">
      <EncabezadoDePagina titulo="Contactos" className={estilos.cabecera} accion={
        <a href="/contactos/importar" className={estilos.importar}>
          <Upload aria-hidden="true" /> Importar CSV
        </a>
      } />
      {avisoExportacion && <AvisoResultado tono="error">{avisoExportacion}</AvisoResultado>}
      <span className="sr-only" role="status">{loading ? (mantieneTabla ? 'Actualizando contactos' : 'Cargando contactos') : ''}</span>
      <div className={estilos.tabla}>
        <DataTable label="Contactos" columns={columnas} rows={filas} sorting={sorting}
          onSort={(orden) => { setSorting(orden); firstPage(); }} selection={selection} onSelection={setSelection}
          nextCursor={cursor} loading={loading} mobileColumns={['name']} canPrevious={history.length > 0}
          onNext={() => { if (cursor) { setHistory((h) => [...h, currentCursor]); setCurrentCursor(cursor); setSelection({}); } }}
          onPrevious={() => { setCurrentCursor(history.at(-1)); setHistory((h) => h.slice(0, -1)); setSelection({}); }}
          placeholder={estadoLista && (
            <section className={estilos.resultados} aria-label="Lista de contactos" aria-busy={loading}>{estadoLista}</section>
          )}
          renderToolbar={({ columnControls, selectionStatus }) => (
            <>
              <div className={estilos.herramientas}>
                <div className={estilos.buscador} role="search" aria-label="Contactos">
                  <Search aria-hidden="true" />
                  <Input
                    ref={campoBuscar}
                    type="search"
                    aria-label="Buscar contactos"
                    placeholder="Buscar por nombre o teléfono…"
                    value={q}
                    onChange={(e) => { setQ(e.target.value); firstPage(); }}
                  />
                </div>
                <div className={estilos.acciones} role="group" aria-label="Acciones de la lista">
                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <Button variant="secundario" size="chico" className={estilos.botonHerramienta}
                        disabled={loading || items?.length === 0 || resultado.estado === 'error'} aria-busy={exportando}>
                        <Download aria-hidden="true" /> {exportando ? 'Preparando…' : 'Exportar'}
                        <ChevronDown className={estilos.chevron} aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className={estilos.menuExportar}>
                      <DropdownMenuItem disabled={exportando} className={estilos.formato} onClick={() => void exportarXlsx()}>
                        <FileSpreadsheet aria-hidden="true" /> Exportar Excel
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled={exportando} className={estilos.formato} onClick={() => void exportar()}>
                        <FileText aria-hidden="true" /> Exportar CSV
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {columnControls}
                </div>
              </div>
              <div className={contactosSeleccionados.length ? estilos.seleccion : 'sr-only'}>
                {selectionStatus}
                {!!items?.length && <EtiquetarSeleccion tenant={tenant} contactIds={contactosSeleccionados}
                  className={estilos.editorEtiquetas} classNameOpciones={estilos.menuEtiquetas}
                  onDone={() => setSelection((actual) => actual === selection ? {} : actual)} />}
              </div>
            </>
          )}
        />
      </div>
    </section>
  );
}
