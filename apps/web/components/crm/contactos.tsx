'use client';

import { AvisoResultado, EncabezadoDePagina, EstadoVacio } from '@iaxti/ui/react';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Download, Plus, Search, Upload } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconoPersona,
  iniciales,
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
import { apiDescargar, apiDescargarBinario, mensajeDeError } from '../../lib/api';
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

/** /contactos (#34, #1395): buscar, filtrar por canal y permiso, y la puerta a la importación. */
export function Contactos() {
  const tenant = useSelectedTenant();
  return tenant ? <ContactosDelNegocio key={tenant} tenant={tenant} /> : <p className="text-muted">Elige un negocio en el selector.</p>;
}

function ContactosDelNegocio({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const client = useMemo(() => session ? crmClient({ apiUrl: config.apiUrl, token: session.access_token, tenantId: tenant }) : null, [config.apiUrl, session, tenant]);
  const [sorting, setSorting] = useState<SortingState>([{ id: 'activity', desc: true }]);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [currentCursor, setCurrentCursor] = useState<string>();
  const [history, setHistory] = useState<Array<string | undefined>>([]);
  const [loading, setLoading] = useState(false);
  const serial = useRef(0);
  function firstPage() { setCurrentCursor(undefined); setHistory([]); setSelection({}); }
  const [q, setQ] = useState('');
  /** El canal por donde entró; `todos` es la ausencia de filtro. */
  const [origen, setOrigen] = useState('todos');
  /** Si se le puede escribir; `todos` es la ausencia de filtro. */
  const [permisoFiltro, setPermisoFiltro] = useState('todos');
  const [items, setItems] = useState<ContactoItem[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [nuevoAbierto, setNuevoAbierto] = useState(false);

  const cargar = useCallback(async () => {
    if (!client) return;
    const request = ++serial.current;
    setLoading(true); setAviso(null);
    try {
      const query = new URLSearchParams({ limit: '25', sort: sorting[0].id, order: sorting[0].desc ? 'desc' : 'asc' });
      if (q.trim()) query.set('q', q.trim());
      if (currentCursor) query.set('cursor', currentCursor);
      if (origen !== 'todos') query.set('filter[origen]', origen);
      if (permisoFiltro !== 'todos') query.set('filter[permiso]', permisoFiltro);
      const res = await client.contacts<ContactoItem>(query);
      if (request === serial.current) {
        // Un mock —o una API vieja— que responde sin lista no tumba la pantalla.
        setItems(Array.isArray(res.items) ? res.items : []);
        setCursor(res.nextCursor ?? null);
      }
    } catch (err) { if (request === serial.current) setAviso(mensajeDeError(err)); }
    finally { if (request === serial.current) setLoading(false); }
  }, [client, q, currentCursor, sorting, origen, permisoFiltro]);
  useEffect(() => { void cargar(); return () => { serial.current++; }; }, [cargar]);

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
      setAviso(null);
    } catch (err) {
      setAviso(mensajeDeError(err));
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
      setAviso(null);
    } catch (err) {
      setAviso(mensajeDeError(err));
    } finally {
      setExportando(false);
    }
  }

  const columns: ColumnDef<ContactoItem, unknown>[] = [
    { id: 'name', accessorKey: 'name', header: 'Contacto', enableHiding: false, cell: ({ row }) => <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Link className={estilos.contacto} href={`/contactos/${row.original.id}`}>
      <span className={estilos.avatar} aria-hidden>
        {iniciales(row.original.name) ?? <IconoPersona className="size-4 text-muted" />}
      </span>
      <span className={estilos.identidad}>
        <span className={estilos.nombre}>{row.original.name ?? 'Sin nombre aún'}</span>
        {row.original.phone && <span className={estilos.datos}><span className={estilos.telefono}>{telefonoLegible(row.original.phone)}</span></span>}
      </span>
      </Link>
      {row.original.optedOutAt && <Badge role="bad" className={estilos.noContactar}>No contactar</Badge>}
    </div> },
    { id: 'origin', accessorKey: 'origin', header: 'Canal', cell: ({ row }) => <CanalDelContacto canal={row.original.origin} /> },
    { id: 'permiso', accessorKey: 'permiso', header: 'Permiso para escribirle', enableSorting: false, cell: ({ row }) => <Permiso valor={row.original.permiso} /> },
    { id: 'activity', accessorKey: 'lastActivityAt', header: 'Última actividad', cell: ({ row }) => <UltimaActividad iso={row.original.lastActivityAt} /> },
  ];
  /** Buscador y los dos filtros, en una fila: con tabla van en la de «Columnas» (Mesón, #1346) y sin tabla —cargando o vacía por filtro— van solos. */
  const filaDeFiltros = (clase = '') => (
    <div className={`flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-1 ${clase}`}>
      {/* Acotado (#1118): `max-w-xs`, el ancho del buscador de Empresas. */}
      <div className={`w-full sm:w-64 ${estilos.buscador}`} role="search" aria-label="Contactos">
      <Search aria-hidden="true" />
      <Input
        type="search"
        aria-label="Buscar contactos"
        placeholder="Buscar por nombre o teléfono"
        className="w-full sm:w-72"
        value={q}
        onChange={(e) => { setQ(e.target.value); firstPage(); }}
      />
      </div>
      {/* En celular los dos filtros van lado a lado; en escritorio, en la fila del buscador. */}
      <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
      <Select value={origen} onValueChange={(valor) => { setOrigen(valor); firstPage(); }}>
        <SelectTrigger className="h-9 w-full bg-field text-sm sm:w-44" aria-label="Canal">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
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
        <SelectTrigger className="h-9 w-full bg-field text-sm sm:w-48" aria-label="Permiso">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="todos">Cualquier permiso</SelectItem>
          <SelectItem value="puede">Se le puede escribir</SelectItem>
          <SelectItem value="sin_permiso">Sin permiso</SelectItem>
          <SelectItem value="baja">Se dio de baja</SelectItem>
        </SelectContent>
      </Select>
      </div>
    </div>
  );
  const hayFiltroDeLista = origen !== 'todos' || permisoFiltro !== 'todos';
  const quitarFiltros = () => { setQ(''); setOrigen('todos'); setPermisoFiltro('todos'); firstPage(); };
  return (
    <section className={estilos.pagina} data-densidad="densa">
      <EncabezadoDePagina titulo="Contactos" className={estilos.cabecera} accion={
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secundario" size="chico">Importar o exportar <ChevronDown size={15} aria-hidden="true" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className={estilos.menuExportar}>
              <DropdownMenuItem asChild>
                <Link href="/contactos/importar" className={estilos.formato}>
                  <Upload className="mr-2 size-4 text-muted" aria-hidden strokeWidth={1.5} />
                  Importar desde una planilla
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem disabled={exportando || items?.length === 0} onSelect={() => void exportarXlsx()}>
                <Download className="mr-2 size-4 text-muted" aria-hidden strokeWidth={1.5} />
                {exportando ? 'Armando el archivo…' : 'Exportar a Excel'}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={exportando || items?.length === 0} onSelect={() => void exportar()}>
                <Download className="mr-2 size-4 text-muted" aria-hidden strokeWidth={1.5} />
                Exportar en CSV
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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
      {aviso && (
        <AvisoResultado tono="error">
          {aviso}
          {items === null && <Button variant="fantasma" size="chico" onClick={() => void cargar()}>Reintentar</Button>}
        </AvisoResultado>
      )}
      <div className={estilos.tabla}>
      {items === null ? (
        <>
          {filaDeFiltros('mt-4')}
          {!aviso && <div className="mt-4 flex flex-col gap-2" role="status">
            <span className="sr-only">Cargando contactos</span>
            <Skeleton className="h-12" /><Skeleton className="h-12" />
          </div>}
        </>
      ) : items.length === 0 ? (
        <>
          {filaDeFiltros('mt-4')}
          {/* Tres vacíos distintos (#509, #1395): con filtro de canal o
              permiso, solo con búsqueda, y la cartera vacía de verdad. Cada
              uno dice qué pasó y ofrece la salida que corresponde. */}
          <EstadoVacio compacto className={estilos.vacio}
            titulo={hayFiltroDeLista ? 'Nadie con esos filtros' : q.trim() ? `Nada con “${q.trim()}”` : 'Aquí empieza tu cartera de contactos'}
            descripcion={hayFiltroDeLista
              ? 'Prueba con otro canal o permiso, o quítalos para ver a toda la cartera.'
              : q.trim() ? 'Prueba con el teléfono o con parte del nombre.'
                : 'Cada persona que escriba aparece aquí con su historia. Si ya tienes una planilla, impórtala para empezar.'}
            accion={hayFiltroDeLista
              ? { etiqueta: 'Quitar filtros', onClick: quitarFiltros }
              : q.trim() ? { etiqueta: 'Limpiar búsqueda', onClick: () => { setQ(''); firstPage(); } }
                : { etiqueta: 'Importar contactos', href: '/contactos/importar' }}
          />
        </>
      ) : (
        <DataTable label="Contactos" columns={columns} rows={items} sorting={sorting}
          onSort={(sort) => { setSorting(sort); firstPage(); }} selection={selection} onSelection={setSelection}
          nextCursor={cursor} loading={loading} mobileColumns={['name']} canPrevious={history.length > 0}
          herramientas={filaDeFiltros()}
          onNext={() => { if (cursor) { setHistory((h) => [...h, currentCursor]); setCurrentCursor(cursor); setSelection({}); } }}
          onPrevious={() => { setCurrentCursor(history.at(-1)); setHistory((h) => h.slice(0, -1)); setSelection({}); }}>
          <EtiquetarSeleccion tenant={tenant} contactIds={items.filter((c) => selection[c.id]).map((c) => c.id)} onDone={() => setSelection({})} />
        </DataTable>
      )}
      </div>
      <DialogoNuevoContacto
        abierto={nuevoAbierto}
        onCerrar={() => setNuevoAbierto(false)}
        onCreado={(nombre) => {
          setNuevoAbierto(false);
          setExito(nombre ? `${nombre} quedó en tu cartera.` : 'El contacto quedó en tu cartera.');
          // A la primera página: el nuevo contacto es lo que acaba de pasar.
          firstPage();
          void cargar();
        }}
      />
    </section>
  );
}
