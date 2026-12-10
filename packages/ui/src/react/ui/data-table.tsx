'use client';

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { CheckboxItem, ItemIndicator } from '@radix-ui/react-dropdown-menu';
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type SortingState, type RowSelectionState } from '@tanstack/react-table';
import { Columns3 as IconoColumnas } from 'lucide-react';
import { Button } from './button';
import { Checkbox } from './checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './dropdown-menu';
import { IconoCheck } from './icons';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table';

export type { ColumnDef, SortingState, RowSelectionState } from '@tanstack/react-table';

/** El servidor entrega una página ya ordenada/filtrada; aquí no se vuelve a ordenar. */
export function DataTable<T extends { id: string }>({ label, columns, rows, sorting, onSort, selection, onSelection,
  nextCursor, onNext, onPrevious, canPrevious, loading = false, mobileColumns, children, herramientas,
  initialColumnVisibility, compactBelow, placeholder, onRowContextMenu, onRowKeyDown,
}: {
  label: string; columns: ColumnDef<T, unknown>[]; rows: T[]; sorting: SortingState;
  onSort: (value: SortingState) => void; selection: RowSelectionState; onSelection: (value: RowSelectionState) => void;
  nextCursor: string | null; onNext: () => void; onPrevious: () => void; canPrevious: boolean;
  loading?: boolean; mobileColumns: string[]; children?: ReactNode;
  /** Lo que va a la izquierda de «Columnas», en la misma fila: el buscador de la pantalla. */
  herramientas?: ReactNode;
  initialColumnVisibility?: Record<string, boolean>;
  /** Ancho disponible en píxeles por debajo del cual se muestran solo las columnas móviles. */
  compactBelow?: number;
  placeholder?: ReactNode;
  onRowContextMenu?: (event: MouseEvent<HTMLTableRowElement>, row: T) => void;
  onRowKeyDown?: (event: KeyboardEvent<HTMLTableRowElement>, row: T) => void;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  const [small, setSmall] = useState(false);
  const [visibility, setVisibility] = useState(() => initialColumnVisibility ?? {});
  useLayoutEffect(() => {
    const elemento = contenedor.current;
    if (compactBelow !== undefined && elemento && typeof ResizeObserver === 'function') {
      setSmall(elemento.getBoundingClientRect().width < compactBelow);
      const observador = new ResizeObserver(([entrada]) => {
        if (entrada) setSmall(entrada.contentRect.width < compactBelow);
      });
      observador.observe(elemento);
      return () => observador.disconnect();
    }

    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 639px)');
    const actualizar = () => setSmall(media.matches);
    actualizar();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', actualizar);
      return () => media.removeEventListener('change', actualizar);
    }
    media.addListener?.(actualizar);
    return () => media.removeListener?.(actualizar);
  }, [compactBelow]);
  const table = useReactTable({
    data: rows, columns, getRowId: (row) => row.id, getCoreRowModel: getCoreRowModel(),
    manualSorting: true, manualFiltering: true, manualPagination: true, enableMultiSort: false, enableSortingRemoval: false,
    state: { sorting, rowSelection: selection, columnVisibility: visibility },
    onSortingChange: (updater) => onSort(typeof updater === 'function' ? updater(sorting) : updater),
  });
  const disponeDeAncho = (id: string) => !small || mobileColumns.includes(id);
  const ids = rows.map((r) => r.id);
  const seleccionados = ids.filter((id) => selection[id]).length;
  const seleccionDePagina = seleccionados === 0 ? false : seleccionados === ids.length || 'indeterminate';
  const bloqueaFilas = loading && Boolean(onRowContextMenu || onRowKeyDown);
  const tienePlaceholder = placeholder != null && typeof placeholder !== 'boolean';
  const hayPaginas = canPrevious || !!nextCursor;
  const puedeRetroceder = !loading && canPrevious;
  const puedeAvanzar = !loading && !!nextCursor;
  return <div ref={contenedor} data-densidad="densa" data-table-compact={small || undefined} className="mt-4 min-w-0 space-y-3">
    <div data-table-toolbar="" className="flex flex-wrap items-center justify-between gap-3">
      {/* Mesón (#1346): el buscador de la pantalla va en la MISMA fila que
          «Columnas», a la izquierda; antes eran dos filas para dos controles. */}
      {herramientas}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button data-table-columns="" variant="fantasma" size="chico" className="ml-auto h-9 px-3 text-dato hover:text-ink">
            <IconoColumnas className="size-4" aria-hidden />Columnas
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent data-table-columns-menu="" align="end">
          {table.getAllLeafColumns().filter((column) => column.getCanHide()).map((column) => {
            const cabe = disponeDeAncho(column.id);
            return <CheckboxItem
              key={column.id}
              className="relative cursor-pointer select-none rounded-campo py-2 pl-8 pr-3 text-dato text-body outline-none data-[highlighted]:bg-rest data-[highlighted]:text-ink data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
              checked={cabe && column.getIsVisible()}
              disabled={!cabe}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={(visible) => setVisibility((prev) => ({ ...prev, [column.id]: visible }))}
            >
              <ItemIndicator className="absolute left-2.5 top-1/2 -translate-y-1/2 text-action-text">
                <IconoCheck className="size-4" />
              </ItemIndicator>
              {typeof column.columnDef.header === 'string' ? column.columnDef.header : column.id}
              {!cabe && ' (pantalla amplia)'}
            </CheckboxItem>;
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Solo cuando hay algo seleccionado (#1118). Se dibujaba siempre, y
          «0 seleccionados en esta página» es ruido permanente ocupando la
          línea de arriba de la tabla el 99% del tiempo — encima en mono, que
          en este sistema está reservado para datos que importan. */}
      {seleccionados > 0 && (
        <span role="status" className="text-dato text-muted">
          <span className="font-mono">{seleccionados}</span> seleccionados en esta página
        </span>
      )}
    </div>
    {children}
    {tienePlaceholder ? placeholder : <div data-table-panel="" aria-busy={loading} className="pulso-panel overflow-hidden rounded-tarjeta border border-line bg-raised">
      <Table aria-label={label}>
        <TableHeader><TableRow>
          <TableHead data-column="selection" className="w-14 px-1">
            <label className="flex min-h-control items-center justify-center">
              <Checkbox
                aria-label="Seleccionar esta página"
                checked={seleccionDePagina}
                disabled={loading || !rows.length}
                onCheckedChange={(value) => onSelection(value === true ? Object.fromEntries(ids.map((id) => [id, true])) : {})}
              />
            </label>
          </TableHead>
          {table.getHeaderGroups()[0]?.headers.filter((h) => disponeDeAncho(h.column.id)).map((h) => <TableHead key={h.id} data-column={h.column.id} aria-sort={h.column.getIsSorted() === 'asc' ? 'ascending' : h.column.getIsSorted() === 'desc' ? 'descending' : undefined}>
            {/* Igual que los demás en reposo (#1118). `text-action-text`
                pintaba de azul los tres que ordenan y dejaba `RUT` en su
                color: quien mira no lee «estos ordenan», lee una fila de
                títulos donde uno quedó distinto. Y el azul es el color de
                acción del producto, que acá no lleva a ninguna parte nueva:
                reordena la misma tabla.
                Lo que distingue al ordenable es la flecha, el cambio al pasar
                por encima y el foco — nunca el color solo, que además es regla
                de Pulso. */}
            {h.column.getCanSort() ? <button type="button" aria-disabled={loading || undefined} className="min-h-control w-full text-left transition-colors hover:text-action-text" onClick={loading ? undefined : h.column.getToggleSortingHandler()}>
              {flexRender(h.column.columnDef.header, h.getContext())}<span aria-hidden="true">{h.column.getIsSorted() === 'asc' ? ' ↑' : h.column.getIsSorted() === 'desc' ? ' ↓' : ''}</span>
            </button> : flexRender(h.column.columnDef.header, h.getContext())}
          </TableHead>)}
        </TableRow></TableHeader>
        <TableBody inert={bloqueaFilas || undefined}>{table.getRowModel().rows.map((r) => <TableRow
          key={r.id}
          data-state={selection[r.id] ? 'selected' : undefined}
          onContextMenu={!loading && onRowContextMenu ? (event) => onRowContextMenu(event, r.original) : undefined}
          onKeyDown={!loading && onRowKeyDown ? (event) => onRowKeyDown(event, r.original) : undefined}
        >
          <TableCell data-column="selection" className="px-1">
            <label className="flex min-h-control items-center justify-center">
              <Checkbox
                aria-label={`Seleccionar fila ${r.index + 1}`}
                checked={!!selection[r.id]}
                disabled={loading}
                onCheckedChange={(value) => onSelection({ ...selection, [r.id]: value === true })}
              />
            </label>
          </TableCell>
          {r.getVisibleCells().filter((cell) => disponeDeAncho(cell.column.id)).map((cell) => <TableCell key={cell.id} data-column={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>)}
        </TableRow>)}</TableBody>
      </Table>
    </div>}
    {/* Los botones solo si hay página a la que ir (#1118): se dibujaban
        siempre, grises y del mismo tamaño, y con una fila en pantalla dos
        botones grandes compiten con el contenido.
        El CONTEO se queda siempre: cuántas filas hay es información, no
        ruido, y es lo que contesta «¿esto es todo?». */}
    {(!tienePlaceholder || hayPaginas) && <div data-table-pagination="" className={hayPaginas ? 'flex flex-wrap items-center justify-between gap-3' : 'flex justify-center'}>
      {hayPaginas && (
        <Button
          variant="secundario"
          className="aria-disabled:opacity-50"
          aria-disabled={!puedeRetroceder || undefined}
          tabIndex={canPrevious ? undefined : -1}
          onClick={puedeRetroceder ? onPrevious : undefined}
        >Anterior</Button>
      )}
      <span className="text-dato text-muted"><span className="font-mono">{rows.length}</span> filas</span>
      {hayPaginas && (
        <Button
          variant="secundario"
          className="aria-disabled:opacity-50"
          aria-disabled={!puedeAvanzar || undefined}
          tabIndex={nextCursor ? undefined : -1}
          onClick={puedeAvanzar ? onNext : undefined}
        >Siguiente</Button>
      )}
    </div>}
  </div>;
}
