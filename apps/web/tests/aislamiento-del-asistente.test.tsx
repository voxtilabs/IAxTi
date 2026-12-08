// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const contexto = vi.hoisted(() => ({
  config: { apiUrl: 'http://api.local' },
  session: { access_token: 'sesion-de-prueba', user: { id: 'usuario-de-prueba' } },
}));

vi.mock('@iaxti/ui/react', async (original) => ({
  ...(await original<typeof import('@iaxti/ui/react')>()),
  useSession: () => contexto,
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('../lib/api', async (original) => ({
  ...(await original<typeof import('../lib/api')>()),
  apiFetch: vi.fn(),
}));

import { ProveedorAgente, useAgente } from '../components/agente/estado';
import { selectTenant } from '../components/tenant-switcher';
import { apiFetch } from '../lib/api';

const pedir = vi.mocked(apiFetch);
const respuesta = (texto: string) => ({ texto, pasos: [], propuesta: null, truncada: false, vista: null });

function ChatDePrueba() {
  const { abrirHilo, resolver, texto, setTexto, preguntar, turnos } = useAgente();
  return (
    <form onSubmit={(evento) => { evento.preventDefault(); void preguntar(texto); }}>
      <textarea aria-label="Consulta" value={texto} onChange={(evento) => setTexto(evento.target.value)} />
      <button type="submit">Enviar consulta</button>
      <button type="button" onClick={() => void abrirHilo('anterior')}>Abrir conversación anterior</button>
      {turnos.map((turno, i) => (
        <div key={i}>
          <p>{turno.content}</p>
          {turno.propuesta && !turno.resuelta && (
            <button type="button" onClick={() => void resolver(i, false)}>Descartar propuesta</button>
          )}
        </div>
      ))}
    </form>
  );
}

beforeEach(() => {
  pedir.mockReset();
  selectTenant('negocio-a');
});

it('descartar una propuesta solo actualiza el historial de la conversación', async () => {
  pedir.mockImplementation(async (_config, _sesion, _negocio, ruta) => {
    if (ruta === '/agente-general') {
      return {
        ...respuesta('Propuesta para revisar'),
        propuesta: {
          herramienta: 'prueba', descripcion: 'Propuesta de prueba', metodo: 'POST',
          ruta: '/de-prueba', permiso: null, argumentos: {},
        },
      } as never;
    }
    if (ruta === '/agente-general/hilos') return { id: 'hilo-guardado' } as never;
    throw new Error(`Solicitud inesperada: ${ruta}`);
  });
  render(<ProveedorAgente><ChatDePrueba /></ProveedorAgente>);

  fireEvent.change(screen.getByRole('textbox', { name: 'Consulta' }), { target: { value: 'Pide una propuesta' } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar consulta' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Descartar propuesta' }));
  expect(screen.queryByRole('button', { name: 'Descartar propuesta' })).toBeNull();
  expect(pedir.mock.calls.map(([, , , ruta]) => ruta)).toEqual([
    '/agente-general', '/agente-general/hilos', '/agente-general/hilos',
  ]);
  expect(JSON.parse(String(pedir.mock.calls[2][4]?.body))).toMatchObject({
    id: 'hilo-guardado',
    turnos: [{ content: 'Pide una propuesta' }, { content: 'Propuesta para revisar', resuelta: 'descartada' }],
  });
});

it('espera a abrir el hilo elegido antes de permitir una consulta en él', async () => {
  const contenidoAnterior = { turnosCompletos: [{ role: 'assistant', content: 'Contenido del historial' }] };
  let entregarHistorial!: (r: typeof contenidoAnterior) => void;
  const historial = new Promise<typeof contenidoAnterior>((resolver) => { entregarHistorial = resolver; });
  pedir.mockImplementation(async (_config, _sesion, _negocio, ruta) => {
    if (ruta === '/agente-general/hilos/anterior') return await historial as never;
    if (ruta === '/agente-general') return respuesta('Respuesta del hilo seleccionado') as never;
    if (ruta === '/agente-general/hilos') return { id: 'anterior' } as never;
    throw new Error(`Solicitud inesperada: ${ruta}`);
  });
  render(<ProveedorAgente><ChatDePrueba /></ProveedorAgente>);

  const consulta = screen.getByRole('textbox', { name: 'Consulta' });
  const enviar = screen.getByRole('button', { name: 'Enviar consulta' });
  fireEvent.change(consulta, { target: { value: 'Consulta del hilo abierto' } });
  fireEvent.click(screen.getByRole('button', { name: 'Abrir conversación anterior' }));
  fireEvent.click(enviar);
  expect(pedir.mock.calls.some(([, , , ruta]) => ruta === '/agente-general')).toBe(false);

  await act(async () => { entregarHistorial(contenidoAnterior); });
  fireEvent.change(consulta, { target: { value: 'Consulta del historial' } });
  fireEvent.click(enviar);
  expect(await screen.findByText('Respuesta del hilo seleccionado')).toBeTruthy();
  const guardado = pedir.mock.calls.find(([, , , ruta]) => ruta === '/agente-general/hilos');
  expect(JSON.parse(String(guardado?.[4]?.body))).toMatchObject({
    id: 'anterior',
    turnos: [{ content: 'Contenido del historial' }, { content: 'Consulta del historial' }, { content: 'Respuesta del hilo seleccionado' }],
  });
});

it('mantiene el borrador y las guardas de persistencia asociados al negocio de origen', async () => {
  let terminarPrimera!: (r: ReturnType<typeof respuesta>) => void;
  const pendiente = new Promise<ReturnType<typeof respuesta>>((resolver) => { terminarPrimera = resolver; });
  pedir.mockImplementation(async (_config, _sesion, negocio, ruta) => {
    if (ruta === '/agente-general') {
      return (negocio === 'negocio-a' ? await pendiente : respuesta('Respuesta del segundo negocio')) as never;
    }
    if (ruta === '/agente-general/hilos') return { id: 'hilo-del-segundo' } as never;
    throw new Error(`Solicitud inesperada: ${ruta}`);
  });
  render(<ProveedorAgente><ChatDePrueba /></ProveedorAgente>);

  const consulta = screen.getByRole('textbox', { name: 'Consulta' });
  const enviar = screen.getByRole('button', { name: 'Enviar consulta' });
  fireEvent.change(consulta, { target: { value: 'Consulta inicial' } });
  fireEvent.click(enviar);
  expect(await screen.findByText('Consulta inicial')).toBeTruthy();
  fireEvent.change(consulta, { target: { value: 'Borrador inicial' } });

  act(() => selectTenant('negocio-b'));
  expect((consulta as HTMLTextAreaElement).value).toBe('');
  expect(screen.queryByText('Consulta inicial')).toBeNull();
  fireEvent.change(consulta, { target: { value: 'Consulta nueva' } });
  fireEvent.click(enviar);
  expect(await screen.findByText('Respuesta del segundo negocio')).toBeTruthy();

  await act(async () => { terminarPrimera(respuesta('Respuesta anterior')); });
  expect(screen.queryByText('Respuesta anterior')).toBeNull();
  const guardados = pedir.mock.calls.filter(([, , , ruta]) => ruta === '/agente-general/hilos');
  expect(guardados).toHaveLength(1);
  expect(guardados[0][2]).toBe('negocio-b');
  expect(JSON.parse(String(guardados[0][4]?.body)).turnos.map(({ content }: { content: string }) => content)).toEqual([
    'Consulta nueva',
    'Respuesta del segundo negocio',
  ]);
});
