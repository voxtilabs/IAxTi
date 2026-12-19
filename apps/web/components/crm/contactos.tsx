'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, Download, FileSpreadsheet, FileText, Plus, Search, Upload } from 'lucide-react';
import {
  AvisoResultado,
  Avatar,
  Badge,
  Button,
  DataTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EncabezadoDePagina,
  EstadoVacio,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  useSession,
  type ColumnDef,
  type SortingState,
  type RowSelectionState,
} from '@iaxti/ui/react';
import { useSelectedTenant } from '../tenant-switcher';
import { crmClient } from '@iaxti/sdk';
import { EtiquetarSeleccion } from './etiquetar-seleccion';
import { Permiso } from './permiso';
import { CanalDelContacto } from './canal-del-contacto';
import { UltimaActividad } from './ultima-actividad';
import { DialogoNuevoContacto } from './nuevo-contacto';
import { AccionesDeFila, BotonDeAcciones, MenuDeContacto, type AnclajeDeMenu } from './menu-contacto';
import { apiDescargar, apiDescargarBinario, avisoDe, type Aviso } from '../../lib/api';
import { telefonoLegible } from '../../lib/telefono';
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
  /** Calculado por la API con la misma regla que el envío (#1346). */
  permiso?: 'baja' | 'opt_in' | 'escribio_primero' | 'sin_permiso';
}

const COLUMNAS_INICIALES = { rut: false };
const FILAS_VACIAS: ContactoItem[] = [];
const COLUMNAS_COMPACTAS = ['name'];

function debajoDe(elemento: HTMLElement) {
  const { left, bottom } = elemento.getBoundingClientRect();
  return { x: left, y: bottom };
}

const COLUMNAS: ColumnDef<ContactoItem, unknown>[] = [
  { id: 'name', accessorKey: 'name', header: 'Contacto', enableHiding: false, cell: ({ row: { original: contacto } }) => {
    const nombre = contacto.name?.trim() || 'Sin nombre aún';
    const dato = contacto.phone ? telefonoLegible(contacto.phone) : contacto.email;
    return (
      <div className={estilos.filaConAcciones}>
        <Link className={estilos.contacto} href={`/contactos/${contacto.id}`}>
          <Avatar nombre={contacto.name} size="chico" className={estilos.avatar} />
          <span className={estilos.identidad}>
            <span className={estilos.nombre}>{nombre}</span>
            <span className={estilos.datosIdentidad}>
              {dato && <span className={estilos.dato}>{dato}</span>}
              <span className={estilos.datosCompactos}>
                <CanalDelContacto canal={contacto.origin} soloIconoDeMarca />
                {!contacto.optedOutAt && <Permiso valor={contacto.permiso} />}
                <span>
                  <span className="sr-only">Última actividad: </span>
                  <UltimaActividad iso={contacto.lastActivityAt} />
                </span>
              </span>
            </span>
            {contacto.optedOutAt && <Badge role="bad" className={estilos.noContactar}>No contactar</Badge>}
          </span>
          <ChevronRight className={estilos.indicadorFicha} size={15} aria-hidden="true" />
        </Link>
        <BotonDeAcciones id={contacto.id} nombre={nombre} />
      </div>
    );
  } },
  { id: 'origin', accessorKey: 'origin', header: 'Canal',
    cell: ({ row }) => <CanalDelContacto canal={row.original.origin} soloIconoDeMarca /> },
  { id: 'permiso', accessorKey: 'permiso', header: 'Permiso', enableSorting: false,
    cell: ({ row }) => <span className={estilos.permiso}><Permiso valor={row.original.permiso} /></span> },
  { id: 'rut', accessorKey: 'rut', header: 'RUT', enableSorting: false,
    cell: ({ row }) => <span className={estilos.numero}>{row.original.rut ?? '—'}</span> },
  { id: 'activity', accessorKey: 'lastActivityAt', header: 'Actividad', cell: ({ row }) => <UltimaActividad iso={row.original.lastActivityAt} /> },
];

/** /contactos (#34, #1395): buscar, filtrar por canal y permiso, y la puerta a la importación. */
export function Contactos() {
  const tenant = useSelectedTenant();
  return tenant ? <ContactosDelNegocio key={tenant} tenant={tenant} /> : <p className="text-muted">Elige un negocio en el selector.</p>;
}

function ContactosDelNegocio({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const token = session?.access_token;
  const client = useMemo(() => token ? crmClient({ apiUrl: config.apiUrl, token, tenantId: tenant }) : null, [config.apiUrl, token, tenant]);
  const [sorting, setSorting] = useState<SortingState>([{ id: 'activity', desc: true }]);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [currentCursor, setCurrentCursor] = useState<string>();
  const [history, setHistory] = useState<Array<string | undefined>>([]);
  const [revision, setRevision] = useState(0);
  const buscador = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  /** El canal por donde entró; `todos` es la ausencia de filtro. */
  const [origen, setOrigen] = useState('todos');
  /** Si se le puede escribir; `todos` es la ausencia de filtro. */
  const [permisoFiltro, setPermisoFiltro] = useState('todos');
  const [exportando, setExportando] = useState(false);
  const [avisoExportacion, setAvisoExportacion] = useState<Aviso | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [nuevoAbierto, setNuevoAbierto] = useState(false);

  const termino = q.trim();
  const textoDeConsulta = consultaDeBusqueda(termino);
  const { id: orden, desc } = sorting[0] ?? { id: 'activity', desc: true };
  const consulta = useMemo(() => {
    const query = new URLSearchParams({ limit: '25', sort: orden, order: desc ? 'desc' : 'asc' });
    if (textoDeConsulta) query.set('q', textoDeConsulta);
    if (currentCursor) query.set('cursor', currentCursor);
    if (origen !== 'todos') query.set('filter[origen]', origen);
    if (permisoFiltro !== 'todos') query.set('filter[permiso]', permisoFiltro);
    return { client, query, revision };
  }, [client, currentCursor, desc, orden, origen, permisoFiltro, revision, textoDeConsulta]);
  const [respuesta, setRespuesta] = useState<(
    { estado: 'lista'; items: ContactoItem[]; nextCursor: string | null } |
    { estado: 'error'; aviso: Aviso }
  ) & { consulta: typeof consulta } | null>(null);
  const [menu, setMenu] = useState<(AnclajeDeMenu & { id: string; consulta: typeof consulta }) | null>(null);
  const resultado = respuesta?.consulta === consulta ? respuesta : null;
  const loading = resultado === null;
  const pagina = resultado?.estado === 'lista' ? resultado : null;
  const items = pagina?.items;
  // Conserva el encabezado y el foco mientras llega la página nueva.
  const paginaVisible = pagina ?? (loading && respuesta?.estado === 'lista' ? respuesta : null);
  const filas = paginaVisible?.items ?? FILAS_VACIAS;
  const cursor = paginaVisible?.nextCursor ?? null;
  const seleccionados = items?.filter(({ id }) => selection[id]).map(({ id }) => id) ?? [];
  const contactoDelMenu = menu?.consulta === consulta ? items?.find(({ id }) => id === menu.id) : undefined;

  useEffect(() => {
    if (!consulta.client) return;
    let vigente = true;
    void consulta.client.contacts<ContactoItem>(consulta.query).then((res) => {
      if (vigente) setRespuesta({
        consulta, estado: 'lista', items: Array.isArray(res.items) ? res.items : [], nextCursor: res.nextCursor ?? null,
      });
    }, (err: unknown) => {
      if (vigente) setRespuesta({ consulta, estado: 'error', aviso: avisoDe(err) });
    });
    return () => { vigente = false; };
  }, [consulta]);

  function firstPage() {
    setCurrentCursor(undefined);
    setHistory([]);
    setSelection({});
    setMenu(null);
  }

  function abrirConClicDerecho(evento: MouseEvent<HTMLTableRowElement>, contacto: ContactoItem) {
    const boton = evento.currentTarget.querySelector<HTMLButtonElement>('[data-acciones-contacto]');
    if (loading || evento.defaultPrevented || !boton) return;
    // Sobre el nombre manda el navegador (#1458): abrir en otra pestaña y
    // copiar el enlace son cosas que la gente hace con un contacto.
    if (evento.target instanceof Element && evento.target.closest('a[href]')) return;
    evento.preventDefault();
    const accion = evento.target instanceof Element && evento.target.closest<HTMLElement>('button');
    const foco = accion || boton;
    const posicion = evento.clientX || evento.clientY ? { x: evento.clientX, y: evento.clientY } : debajoDe(foco);
    setMenu({ id: contacto.id, consulta, ...posicion, foco, boton });
  }

  function abrirConTeclado(evento: KeyboardEvent<HTMLTableRowElement>, contacto: ContactoItem) {
    if (loading || evento.defaultPrevented || !(evento.target instanceof HTMLElement)) return;
    const esAtajo = evento.key === 'ContextMenu' || (evento.shiftKey && evento.key === 'F10');
    if (!esAtajo && !(evento.key === 'ArrowDown' && evento.target.matches('[data-acciones-contacto]'))) return;
    const boton = evento.currentTarget.querySelector<HTMLButtonElement>('[data-acciones-contacto]');
    if (!boton) return;
    evento.preventDefault();
    setMenu({ id: contacto.id, consulta, ...debajoDe(evento.target), foco: evento.target, boton });
  }

  function alternarMenu(id: string, boton: HTMLButtonElement) {
    if (loading) return;
    const posicion = debajoDe(boton);
    setMenu((actual) => actual?.id === id && actual.consulta === consulta
      ? null
      : { id, consulta, ...posicion, foco: boton, boton });
  }

  /**
   * Llevarse la cartera en CSV (#460) y en planilla (#709). El CSV queda para
   * quien la lleva a otro sistema; casi siempre lo que se quiere es ABRIRLA,
   * y ahí el CSV falla por el separador y por no tener tipos.
   */
  async function exportarXlsx() {
    if (!session || exportando) return;
    setExportando(true);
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
      setAvisoExportacion(null);
    } catch (err) {
      setAvisoExportacion(avisoDe(err));
    } finally {
      setExportando(false);
    }
  }

  async function exportar() {
    if (!session || exportando) return;
    setExportando(true);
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
      setAvisoExportacion(null);
    } catch (err) {
      setAvisoExportacion(avisoDe(err));
    } finally {
      setExportando(false);
    }
  }

  const filtros = (
    <div className={estilos.filtros}>
      <div className={estilos.buscador} role="search" aria-label="Contactos">
        <Search aria-hidden="true" />
        <Input
          ref={buscador}
          type="search"
          aria-label="Buscar contactos"
          placeholder="Buscar por nombre o teléfono"
          value={q}
          onChange={(e) => { setQ(e.target.value); firstPage(); }}
        />
      </div>
      <div className={estilos.selectores}>
        <Select value={origen} onValueChange={(valor) => { setOrigen(valor); firstPage(); }}>
          <SelectTrigger className={estilos.filtro} aria-label="Canal"><SelectValue /></SelectTrigger>
          <SelectContent className={estilos.opciones}>
            <SelectItem value="todos">Todos los canales</SelectItem>
            <SelectItem value="whatsapp">WhatsApp</SelectItem>
            <SelectItem value="webchat">Chat del sitio</SelectItem>
            <SelectItem value="instagram">Instagram</SelectItem>
            <SelectItem value="messenger">Messenger</SelectItem>
            <SelectItem value="importado">Importados</SelectItem>
            <SelectItem value="manual">Agregados a mano</SelectItem>
          </SelectContent>
        </Select>
        <Select value={permisoFiltro} onValueChange={(valor) => { setPermisoFiltro(valor); firstPage(); }}>
          <SelectTrigger className={estilos.filtro} aria-label="Permiso"><SelectValue /></SelectTrigger>
          <SelectContent className={estilos.opciones}>
            <SelectItem value="todos">Cualquier permiso</SelectItem>
            <SelectItem value="puede">Se le puede escribir</SelectItem>
            <SelectItem value="sin_permiso">Sin permiso</SelectItem>
            <SelectItem value="baja">Se dio de baja</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
  const herramientas = (
    <>
      {filtros}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secundario" size="chico" className={estilos.exportar}>
            <Download aria-hidden="true" /> Exportar <ChevronDown className={estilos.chevron} aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={estilos.menuExportar}>
          <DropdownMenuItem className={estilos.formato} disabled={exportando || items?.length === 0} onSelect={() => void exportarXlsx()}>
            <FileSpreadsheet aria-hidden="true" />
            {exportando ? 'Armando el archivo…' : 'Exportar a Excel'}
          </DropdownMenuItem>
          <DropdownMenuItem className={estilos.formato} disabled={exportando || items?.length === 0} onSelect={() => void exportar()}>
            <FileText aria-hidden="true" />
            Exportar en CSV
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
  const hayFiltroDeLista = origen !== 'todos' || permisoFiltro !== 'todos';
  function limpiarBusqueda() {
    setQ('');
    firstPage();
    buscador.current?.focus();
  }
  function quitarFiltros() {
    setOrigen('todos');
    setPermisoFiltro('todos');
    limpiarBusqueda();
  }
  const estadoLista = filas.length > 0 ? undefined : loading ? (
    <div className={estilos.carga} role="status">
      <span className="sr-only">Cargando contactos</span>
      <Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" />
    </div>
  ) : resultado.estado === 'error' ? (
    <div className={estilos.error}>
      <div role="status">
        <p>{resultado.aviso.texto}</p>
        {resultado.aviso.rastro && <p className="dato text-rotulo">{resultado.aviso.rastro}</p>}
      </div>
      <Button variant="fantasma" size="chico" onClick={() => {
        setRevision((actual) => actual + 1);
        buscador.current?.focus();
      }}>Reintentar</Button>
    </div>
  ) : (
    <EstadoVacio compacto className={estilos.vacio}
      titulo={hayFiltroDeLista ? 'Nadie con esos filtros' : termino ? `Nada con “${termino}”` : 'Aquí empieza tu cartera de contactos'}
      descripcion={hayFiltroDeLista
        ? 'Prueba con otro canal o permiso, o quítalos para ver a toda la cartera.'
        : termino ? 'Prueba con el teléfono o con parte del nombre.'
          : 'Cada persona que escriba aparece aquí con su historia. Si ya tienes una planilla, impórtala para empezar.'}
      accion={hayFiltroDeLista
        ? { etiqueta: 'Quitar filtros', onClick: quitarFiltros }
        : termino ? { etiqueta: 'Limpiar búsqueda', onClick: limpiarBusqueda }
          : { etiqueta: 'Importar contactos', href: '/contactos/importar' }}
    />
  );
  return (
    <section className={estilos.pagina} data-densidad="densa">
      <EncabezadoDePagina titulo="Contactos" className={estilos.cabecera} accion={
        <div className={estilos.accionesCabecera}>
          <Link className={estilos.enlaceImportar} href="/contactos/importar">
            <Upload aria-hidden="true" /> Importar CSV
          </Link>
          <Button variant="primario" size="chico" onClick={() => { setExito(null); setNuevoAbierto(true); }}>
            <Plus size={15} aria-hidden="true" /><span>Nuevo contacto</span>
          </Button>
        </div>
      } />
      {exito && (
        <AvisoResultado tono="success">
          {exito}
        </AvisoResultado>
      )}
      {avisoExportacion && <AvisoResultado tono="error">
        {avisoExportacion.texto}
        {avisoExportacion.rastro && <span className="dato block text-rotulo">{avisoExportacion.rastro}</span>}
      </AvisoResultado>}
      <div className={estilos.tabla}>
        <AccionesDeFila.Provider value={{ abierto: contactoDelMenu?.id, alternar: alternarMenu }}>
          <DataTable label="Contactos" columns={COLUMNAS} rows={filas} sorting={sorting}
            onSort={(sort) => { setSorting(sort); firstPage(); }} selection={selection} onSelection={setSelection}
            nextCursor={cursor} loading={loading} mobileColumns={COLUMNAS_COMPACTAS} canPrevious={history.length > 0}
            initialColumnVisibility={COLUMNAS_INICIALES} compactBelow={610} placeholder={estadoLista}
            herramientas={herramientas} onRowContextMenu={abrirConClicDerecho} onRowKeyDown={abrirConTeclado}
            onNext={() => {
              if (!cursor || loading) return;
              setHistory((h) => [...h, currentCursor]);
              setCurrentCursor(cursor);
              setSelection({});
              setMenu(null);
            }}
            onPrevious={() => {
              if (loading) return;
              setCurrentCursor(history.at(-1));
              setHistory((h) => h.slice(0, -1));
              setSelection({});
              setMenu(null);
            }}
          >
            <EtiquetarSeleccion tenant={tenant} contactIds={seleccionados}
              className={estilos.editorEtiquetas} classNameOpciones={estilos.opciones}
              onDone={() => setSelection((actual) => actual === selection ? {} : actual)} />
          </DataTable>
        </AccionesDeFila.Provider>
      </div>
      <MenuDeContacto acciones={menu && contactoDelMenu ? {
        contacto: contactoDelMenu,
        anclaje: menu,
        seleccionado: !!selection[contactoDelMenu.id],
        onCambiarSeleccion: () => setSelection((actual) => ({ ...actual, [contactoDelMenu.id]: !actual[contactoDelMenu.id] })),
        onCerrar: () => setMenu((actual) => actual === menu ? null : actual),
      } : null} />
      <DialogoNuevoContacto
        abierto={nuevoAbierto}
        onCerrar={() => setNuevoAbierto(false)}
        onCreado={(nombre) => {
          setNuevoAbierto(false);
          setExito(nombre ? `${nombre} quedó en tu cartera.` : 'El contacto quedó en tu cartera.');
          // A la primera página: el nuevo contacto es lo que acaba de pasar.
          firstPage();
          setRevision((actual) => actual + 1);
        }}
      />
    </section>
  );
}

/**
 * Un teléfono se busca por sus dígitos (#1458): «9 1234 5678», «(2) 2345-6789»
 * o «+56 9 1234 5678» encuentran a +56912345678, porque la API busca por parte
 * del número. Lo que trae letras sigue siendo una búsqueda por nombre.
 */
export function consultaDeBusqueda(termino: string): string {
  const digitos = termino.replace(/\D/g, '');
  const pareceTelefono = /^\+?[\d\s().-]+$/.test(termino) && digitos.length >= 7 && digitos.length <= 15;
  if (!pareceTelefono) return termino;
  return termino.startsWith('+') ? `+${digitos}` : digitos;
}
