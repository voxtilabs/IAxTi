import { afterEach, expect, it, vi } from 'vitest';
import { apiFetch } from '../lib/api';

const configuracion = { apiUrl: 'https://api.test' } as Parameters<typeof apiFetch>[0];
const sesion = { access_token: 'prueba' } as Parameters<typeof apiFetch>[1];

afterEach(() => vi.unstubAllGlobals());

it('acepta una propuesta inexistente sin convertirla en error de lectura', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal('fetch', fetch);

  const resultado = apiFetch(configuracion, sesion, 'negocio', '/agents/configurador', { cuerpoVacio: 'null' });
  await expect(resultado).resolves.toBeNull();
  expect(fetch.mock.calls[0]?.[1]).not.toHaveProperty('cuerpoVacio');
});

it('mantiene el rechazo si llega JSON inválido o una respuesta de error', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response('{', { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Sin acceso' }), { status: 403 })));

  const consultar = () => apiFetch(configuracion, sesion, 'negocio', '/agents/configurador', { cuerpoVacio: 'null' });
  await expect(consultar()).rejects.toThrow(SyntaxError);
  await expect(consultar()).rejects.toMatchObject({ status: 403, message: 'Sin acceso' });
});
