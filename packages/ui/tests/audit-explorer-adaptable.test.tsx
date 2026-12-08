// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AuditExplorer, type AuditFetcher, type AuditRow } from '../src/react/audit-explorer';

function entrada(id: number, action: string): AuditRow {
  return {
    id,
    action,
    actor: 'persona',
    actor_kind: 'user',
    resource: 'contact',
    result: 'success',
    occurred_at: '2026-10-16T12:00:00Z',
  };
}

function servicios() {
  return {
    search: vi.fn<AuditFetcher['search']>(),
    searchPaginado: vi.fn<NonNullable<AuditFetcher['searchPaginado']>>(),
    verify: vi.fn<AuditFetcher['verify']>(),
    exportar: vi.fn<AuditFetcher['exportar']>(),
  };
}

describe('Auditoría en Configuración', () => {
  it('pagina con los filtros aplicados y descarta una página de una consulta anterior', async () => {
    const user = userEvent.setup();
    const fetcher = servicios();
    type Pagina = Awaited<ReturnType<NonNullable<AuditFetcher['searchPaginado']>>>;
    let terminarPagina!: (pagina: Pagina) => void;
    const retrasada = new Promise<Pagina>((resolve) => { terminarPagina = resolve; });
    fetcher.searchPaginado
      .mockResolvedValueOnce({ entries: [entrada(1, 'contact.created')], nextCursor: 'cursor-1' })
      .mockImplementationOnce(() => retrasada)
      .mockResolvedValueOnce({ entries: [entrada(3, 'contact.updated')], nextCursor: null });

    render(<AuditExplorer fetcher={fetcher} adaptable />);
    const tabla = screen.getByRole('table', { name: 'Actividad de auditoría' });
    expect(await within(tabla).findByText('Correcto')).toBeVisible();
    expect(fetcher.searchPaginado).toHaveBeenNthCalledWith(1, { cursor: '' });

    const filtro = screen.getByRole('textbox', { name: 'Actor' });
    await user.type(filtro, 'otra persona');
    await user.click(screen.getByRole('button', { name: 'Ver más' }));
    expect(fetcher.searchPaginado).toHaveBeenNthCalledWith(2, { cursor: 'cursor-1' });
    await user.type(filtro, '{Enter}');
    expect(fetcher.searchPaginado).toHaveBeenNthCalledWith(3, { actor: 'otra persona', cursor: '' });
    expect(await within(tabla).findByRole('cell', { name: /contact\.updated/ })).toBeVisible();

    await act(async () => {
      terminarPagina({ entries: [entrada(2, 'contact.deleted')], nextCursor: null });
    });
    expect(within(tabla).queryByRole('cell', { name: /contact\.deleted/ })).not.toBeInTheDocument();
    expect(screen.getByText('1 entrada')).toBeVisible();
  });

  it('conserva el filtro tras un error y permite reintentar, verificar y exportar', async () => {
    const user = userEvent.setup();
    const fetcher = servicios();
    fetcher.searchPaginado
      .mockResolvedValueOnce({ entries: [entrada(1, 'contact.created')], nextCursor: null })
      .mockRejectedValueOnce(new Error('No pudimos consultar el libro.'))
      .mockResolvedValueOnce({ entries: [], nextCursor: null });
    fetcher.verify.mockResolvedValue({ valid: true, entries: 12 });
    fetcher.exportar.mockResolvedValue({
      format: 'csv',
      rows: 0,
      payload: 'action,resource,result',
      sha256: 'hash',
      signature: 'firma',
    });

    render(<AuditExplorer fetcher={fetcher} adaptable />);
    const tabla = screen.getByRole('table', { name: 'Actividad de auditoría' });
    expect(await within(tabla).findByText('Correcto')).toBeVisible();
    const filtro = screen.getByRole('textbox', { name: 'Acción' });
    await user.type(filtro, 'contact.archived{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('Puedes volver a buscar');
    expect(filtro).toHaveValue('contact.archived');
    expect(within(tabla).queryByText('Correcto')).not.toBeInTheDocument();
    expect(screen.queryByText('No hay nada registrado con esos filtros')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(fetcher.searchPaginado).toHaveBeenNthCalledWith(3, {
      action: 'contact.archived',
      cursor: '',
    });
    expect(await screen.findByText('No hay nada registrado con esos filtros')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Verificar cadena' }));
    expect(await screen.findByText(/Cadena íntegra: 12 entradas/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    expect(fetcher.exportar).toHaveBeenCalledWith('csv', { action: 'contact.archived' });
    expect(await screen.findByRole('textbox', { name: 'Contenido exportado' }))
      .toHaveValue('action,resource,result');
  });

  it('mantiene la presentación predeterminada y el filtro de ámbito global', async () => {
    const user = userEvent.setup();
    const fetcher = servicios();
    fetcher.search.mockResolvedValue([{ ...entrada(1, 'contact.created'), tenant_id: 'tenant-demo' }]);
    fetcher.verify.mockResolvedValue({ valid: true, entries: 1 });

    render(<AuditExplorer fetcher={{ ...fetcher, searchPaginado: undefined, global: true }} />);
    const tabla = screen.getByRole('table');
    expect(await within(tabla).findByText('success')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Actividad registrada' })).not.toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Tenant (uuid)' }), 'tenant-demo');
    await user.click(screen.getByRole('button', { name: 'Verificar cadena' }));
    expect(fetcher.verify).toHaveBeenCalledWith('tenant-demo');
  });
});
