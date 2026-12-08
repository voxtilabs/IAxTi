'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type SortingState, type RowSelectionState } from '@tanstack/react-table';
import { Columns3 } from 'lucide-react';
import { Button } from './button';
import { Checkbox } from './checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table';

export type { ColumnDef, SortingState, RowSelectionState } from '@tanstack/react-table';

/** El servidor entrega una página ya ordenada/filtrada; aquí no se vuelve a ordenar. */
export function DataTable<T extends { id: string }>({ label, columns, rows, sorting, onSort, selection, onSelection,
  nextCursor, onNext, onPrevious, canPrevious, loading = false, mobileColumns, children, renderToolbar, placeholder,
}: {
  label: string; columns: ColumnDef<T, unknown>[]; rows: T[]; sorting: SortingState;
  onSort: (value: SortingState) => void; selection: RowSelectionState; onSelection: (value: RowSelectionState) => void;
  nextCursor: string | null; onNext: () => void; onPrevious: () => void; canPrevious: boolean;
  loading?: boolean; mobileColumns: string[]; children?: ReactNode;
  renderToolbar?: (controls: { columnControls: ReactNode; selectionStatus: ReactNode }) => ReactNode;
  placeholder?: ReactNode;
}) {
  const [small, setSmall] = useState(false);
  const [visibility, setVisibility] = useState<Record<string, boolean>>({});
  const menuColumnas = useRef<HTMLDetailsElement>(null);
  const herramientasPersonalizadas = Boolean(renderToolbar);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)');
    const actualizar = () => setSmall(media.matches);
    actualizar(); media.addEventListener('change', actualizar);
    return () => media.removeEventListener('change', actualizar);
  }, []);
  useEffect(() => {
    if (!herramientasPersonalizadas) return;
    function cerrarFuera(evento: Event) {
      const menu = menuColumnas.current;
      if (menu?.open && evento.target instanceof Node && !menu.contains(evento.target)) menu.open = false;
    }
    document.addEventListener('pointerdown', cerrarFuera, true);
    document.addEventListener('focusin', cerrarFuera);
    return () => {
      document.removeEventListener('pointerdown', cerrarFuera, true);
      document.removeEventListener('focusin', cerrarFuera);
    };
  }, [herramientasPersonalizadas]);
  const hidden = Object.fromEntries(columns.map((c) => [c.id!, small && !mobileColumns.includes(c.id!) ? false : visibility[c.id!] ?? true]));
  const table = useReactTable({
    data: rows, columns, getRowId: (row) => row.id, getCoreRowModel: getCoreRowModel(),
    manualSorting: true, manualFiltering: true, manualPagination: true, enableMultiSort: false, enableSortingRemoval: false,
    state: { sorting, rowSelection: selection, columnVisibility: hidden },
    onSortingChange: (updater) => onSort(typeof updater === 'function' ? updater(sorting) : updater),
  });
  const ids = rows.map((r) => r.id);
  const all = ids.length > 0 && ids.every((id) => selection[id]);
  const puedeRetroceder = !loading && canPrevious;
  const puedeAvanzar = !loading && !!nextCursor;
  const columnControls = <details ref={menuColumnas} className="text-dato" onKeyDown={renderToolbar ? (event) => {
    if (event.key !== 'Escape' || !event.currentTarget.open) return;
    event.stopPropagation();
    event.currentTarget.open = false;
    event.currentTarget.querySelector('summary')?.focus();
  } : undefined}><summary className="inline-flex min-h-control cursor-pointer items-center text-action-text">
    {renderToolbar && <Columns3 aria-hidden="true" />} Columnas
  </summary>
        <div className="flex flex-wrap gap-3">{table.getAllLeafColumns().filter((c) => c.getCanHide()).map((c) => <label key={c.id} className="inline-flex min-h-control items-center gap-2">
          {/* El Checkbox de Pulso y no un `<input type="checkbox">`: el
              nativo se pinta con los colores del sistema operativo y en modo
              noche queda un cuadrado blanco. La guarda que prohíbe los nativos
              solo miraba apps/web, así que los tres de este archivo —el propio
              sistema de diseño— sobrevivieron (#537). */}
          <Checkbox checked={c.getIsVisible()} disabled={small && !mobileColumns.includes(c.id)} onCheckedChange={(v) => setVisibility((prev) => ({ ...prev, [c.id]: v === true }))} />
          {typeof c.columnDef.header === 'string' ? c.columnDef.header : c.id}{small && !mobileColumns.includes(c.id) ? ' (pantalla amplia)' : ''}
        </label>)}</div>
      </details>;
  const selectionStatus = <span className="text-dato text-muted" role={renderToolbar ? 'status' : undefined}><span className="font-mono">{ids.filter((id) => selection[id]).length}</span> seleccionados en esta página</span>;
  return <div data-densidad="densa" className="mt-4 min-w-0 space-y-3" aria-busy={renderToolbar ? undefined : loading}>
    {renderToolbar ? renderToolbar({ columnControls, selectionStatus }) : (
      <div className="flex flex-wrap items-center justify-between gap-3">{columnControls}{selectionStatus}</div>
    )}
    {children}
    {placeholder ?? <div className="pulso-panel overflow-hidden rounded-tarjeta border border-line bg-raised" data-table-panel={renderToolbar ? '' : undefined} aria-busy={renderToolbar ? loading : undefined}>
      <Table aria-label={label}>
        <TableHeader><TableRow>
          <TableHead className="w-14 px-1"><label className="flex min-h-control items-center justify-center"><Checkbox aria-label="Seleccionar esta página" checked={all} disabled={loading || !rows.length} onCheckedChange={(v) => onSelection(v === true ? Object.fromEntries(ids.map((id) => [id, true])) : {})} /></label></TableHead>
          {table.getHeaderGroups()[0]?.headers.map((h) => <TableHead key={h.id} data-column={renderToolbar ? h.column.id : undefined} aria-sort={h.column.getIsSorted() === 'asc' ? 'ascending' : h.column.getIsSorted() === 'desc' ? 'descending' : undefined}>
            {h.column.getCanSort() ? <button type="button" disabled={!renderToolbar && loading}
              aria-disabled={renderToolbar && loading ? true : undefined}
              className="min-h-control w-full text-left text-action-text" onClick={loading ? undefined : h.column.getToggleSortingHandler()}>
              {flexRender(h.column.columnDef.header, h.getContext())}<span aria-hidden="true">{h.column.getIsSorted() === 'asc' ? ' ↑' : h.column.getIsSorted() === 'desc' ? ' ↓' : ''}</span>
            </button> : flexRender(h.column.columnDef.header, h.getContext())}
          </TableHead>)}
        </TableRow></TableHeader>
        <TableBody inert={renderToolbar && loading ? true : undefined}>{table.getRowModel().rows.map((r) => <TableRow key={r.id} data-state={selection[r.id] ? 'selected' : undefined}>
          <TableCell className="px-1"><label className="flex min-h-control items-center justify-center"><Checkbox aria-label={`Seleccionar fila ${r.index + 1}`} checked={!!selection[r.id]} disabled={loading} onCheckedChange={(v) => onSelection({ ...selection, [r.id]: v === true })} /></label></TableCell>
          {r.getVisibleCells().map((cell) => <TableCell key={cell.id} data-column={renderToolbar ? cell.column.id : undefined}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>)}
        </TableRow>)}</TableBody>
      </Table>
    </div>}
    {(!placeholder || canPrevious || nextCursor) && <div className="flex flex-wrap items-center justify-between gap-3" data-table-pagination={renderToolbar ? '' : undefined}>
      <Button variant="secundario" disabled={renderToolbar ? undefined : !puedeRetroceder}
        aria-disabled={renderToolbar && !puedeRetroceder ? true : undefined} tabIndex={renderToolbar && !canPrevious ? -1 : undefined}
        onClick={puedeRetroceder ? onPrevious : undefined}>Anterior</Button>
      <span className="text-dato text-muted"><span className="font-mono">{rows.length}</span> filas</span>
      <Button variant="secundario" disabled={renderToolbar ? undefined : !puedeAvanzar}
        aria-disabled={renderToolbar && !puedeAvanzar ? true : undefined} tabIndex={renderToolbar && !nextCursor ? -1 : undefined}
        onClick={puedeAvanzar ? onNext : undefined}>Siguiente</Button>
    </div>}
  </div>;
}
