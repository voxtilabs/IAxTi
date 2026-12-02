// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/** El historial de un asistente (#1439): se lee qué cambia ANTES de volver. */
const contexto = vi.hoisted(() => ({
  tenant: 'negocio-a',
  config: { apiUrl: 'http://api.local' },
  session: { access_token: 'sesion-a' },
}));
vi.mock('@iaxti/ui/react', async (original) => ({
  ...(await original<typeof import('@iaxti/ui/react')>()),
  useSession: () => contexto,
}));
vi.mock('../components/tenant-switcher', () => ({ useSelectedTenant: () => contexto.tenant }));
vi.mock('../lib/api', async (original) => ({
  ...(await original<typeof import('../lib/api')>()),
  apiFetch: vi.fn(),
}));

import { apiFetch } from '../lib/api';
import { Historial } from '../components/asistentes/historial';
import { diferencias, type ConfigDto } from '../components/asistentes/diferencias';

const pedir = vi.mocked(apiFetch);
const BASE: ConfigDto = {
  name: 'Sofía', personality: 'Cercana', language: 'es-CL', provider: 'openai', model: 'gpt-5-mini',
  promptName: null, promptVersion: null, fallbackSystemPrompt: null, allowedTools: ['a'],
  defaultMode: 'assist', autonomousHours: {}, limits: { x: 1, y: 2 }, objetivo: 'agendar', objetivoDetalle: null,
};
const v = (numero: number, config: ConfigDto, nombre: string | null = null) => ({
  numero, nombre, vuelveA: null, createdAt: '2026-12-02T15:00:00Z', quien: { nombre: 'Lino' }, config,
});
let versiones = [v(1, BASE)];

beforeEach(() => {
  versiones = [v(2, { ...BASE, personality: 'Navideña' }, 'Navidad'), v(1, BASE)];
  pedir.mockReset();
  pedir.mockImplementation(async (_c, _s, _t, ruta: string, init?: RequestInit) => {
    if (init?.method === 'POST') return {} as never;
    if (ruta === '/agents/sofia/versiones') return { versiones, siguiente: null } as never;
    throw new Error(`ruta no esperada: ${ruta}`);
  });
});
const montar = (onVuelta = vi.fn()) => {
  render(<Historial id="sofia" nombre="Sofía" onVuelta={onVuelta} />);
  return onVuelta;
};
const posts = () => pedir.mock.calls.filter(([, , , , i]) => (i as RequestInit | undefined)?.method === 'POST');

describe('el historial', () => {
  it('muestra el cambio antes de volver, y recién al confirmar llama', async () => {
    const usuario = userEvent.setup();
    const onVuelta = montar();
    await usuario.click(await screen.findByRole('button', { name: 'Volver a esta' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText('Cómo habla')).toBeTruthy();
    expect(within(dialogo).getByText('Navideña')).toBeTruthy();
    expect(within(dialogo).getByText('Cercana')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await usuario.click(within(dialogo).getByRole('button', { name: 'Volver a esta versión' }));
    await waitFor(() => expect(onVuelta).toHaveBeenCalled());
    expect(posts()[0][3]).toBe('/agents/sofia/versiones/1/volver');
  });

  it('la de hoy no ofrece volver a sí misma', async () => {
    montar();
    const filas = await screen.findAllByRole('listitem');
    expect(within(filas[0]).getByText('La de hoy')).toBeTruthy();
    expect(within(filas[0]).queryByRole('button')).toBeNull();
  });

  it('guarda con nombre cómo está hoy', async () => {
    const usuario = userEvent.setup();
    montar();
    await usuario.type(await screen.findByLabelText('Nombre para cómo está hoy'), 'Cyber');
    await usuario.click(screen.getByRole('button', { name: 'Guardar con nombre' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(String((posts()[0][4] as RequestInit).body))).toEqual({ nombre: 'Cyber' });
  });

  it('sin cambios guardados lo dice', async () => {
    versiones = [];
    montar();
    expect(await screen.findByText('Todavía no hay cambios guardados')).toBeTruthy();
  });

  it('si volver falla, el diálogo sigue abierto y dice por qué', async () => {
    const usuario = userEvent.setup();
    const onVuelta = montar();
    await usuario.click(await screen.findByRole('button', { name: 'Volver a esta' }));
    pedir.mockRejectedValueOnce(new Error('caída'));
    await usuario.click(screen.getByRole('button', { name: 'Volver a esta versión' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(onVuelta).not.toHaveBeenCalled();
  });
});

describe('qué cambia', () => {
  it('el orden de las claves no es un cambio', () => {
    expect(diferencias(BASE, { ...BASE, limits: { y: 2, x: 1 } })).toEqual([]);
  });
  it('lo que queda vacío se dice', () => {
    expect(diferencias(BASE, { ...BASE, personality: null })).toEqual([{ rotulo: 'Cómo habla', antes: 'Cercana', despues: 'Vacío' }]);
  });
  it('apagado no viaja, entonces no se anuncia', () => {
    expect(diferencias(BASE, { ...BASE, defaultMode: 'off' })).toEqual([]);
    expect(diferencias(BASE, { ...BASE, defaultMode: 'autonomous' })).toHaveLength(1);
  });
});
