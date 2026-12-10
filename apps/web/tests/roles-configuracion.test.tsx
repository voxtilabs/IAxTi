// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Roles } from '../components/roles';
import { apiFetch } from '../lib/api';

const sesion = vi.hoisted(() => ({
  config: { apiUrl: 'https://api.local' },
  session: { access_token: 'prueba' },
}));

vi.mock('@iaxti/ui/react', async (importOriginal) => ({
  ...await importOriginal<typeof import('@iaxti/ui/react')>(),
  useSession: () => sesion,
}));
vi.mock('../components/tenant-switcher', () => ({ useSelectedTenant: () => 'negocio-a' }));
vi.mock('../lib/api', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/api')>(),
  apiFetch: vi.fn(),
}));

describe('clonar un rol desde Configuración', () => {
  it('envía un POST mientras la primera solicitud esté en curso y permite reintentar si falla', async () => {
    const base = { id: 'base-user', name: 'USER', base: true, clonedFrom: null, permissions: ['crm.deals.read'] };
    const clonado = { id: 'recepcion', name: 'Recepcionista', base: false, clonedFrom: 'USER', permissions: base.permissions };
    let fallar!: (error: Error) => void;
    const primeraSolicitud = new Promise<never>((_resolver, rechazar) => { fallar = rechazar; });
    const crear = vi.fn().mockReturnValueOnce(primeraSolicitud).mockResolvedValueOnce(clonado);
    vi.mocked(apiFetch).mockImplementation(async (_config, _session, _tenant, ruta, init) => {
      if (ruta === '/roles' && init?.method === 'POST') return crear(init);
      if (ruta === '/roles') return [base] as never;
      if (ruta === '/roles/catalogo') {
        return [{ permission: 'crm.deals.read', moduleId: 'crm', active: true }] as never;
      }
      throw new Error('Ruta inesperada');
    });

    render(<Roles />);
    const nombre = await screen.findByRole('textbox', { name: 'Nombre del rol nuevo' });
    const boton = screen.getByTestId('clonar-rol');
    const formulario = boton.closest('form')!;

    fireEvent.change(nombre, { target: { value: 'Recepcionista' } });
    act(() => {
      fireEvent.submit(formulario);
      fireEvent.submit(formulario);
    });

    expect(crear).toHaveBeenCalledTimes(1);
    expect(boton).toHaveProperty('disabled', true);
    expect(boton.textContent).toBe('Clonando…');

    await act(async () => { fallar(new Error('No se pudo clonar')); });
    expect(screen.getByRole('alert').textContent).toBe('No se pudo clonar');
    expect(nombre).toHaveProperty('value', 'Recepcionista');
    expect(boton).toHaveProperty('disabled', false);

    fireEvent.click(boton);
    await waitFor(() => expect(crear).toHaveBeenCalledTimes(2));
    expect(crear.mock.calls.map(([init]) => JSON.parse(init.body))).toEqual([
      { name: 'Recepcionista', cloneFrom: 'USER' },
      { name: 'Recepcionista', cloneFrom: 'USER' },
    ]);
    const editor = await screen.findByRole('heading', { name: 'Permisos de Recepcionista' });
    expect(document.activeElement).toBe(editor);
  });
});
