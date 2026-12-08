// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sesion = vi.hoisted(() => ({ access_token: 'sesion-sintetica' }));
const config = vi.hoisted(() => ({ apiUrl: 'http://127.0.0.1:4050' }));
const entorno = vi.hoisted(() => ({
  tenant: 'negocio-a', permisos: [] as string[],
  consulta: vi.fn(),
}));
const modulos = [
  { id: 'channels', nav: [{ path: '/ajustes/canales', permission: 'channels.manage' }] },
  { id: 'whatsapp', nav: [] },
  { id: 'webchat', nav: [] },
  { id: 'calendar', nav: [{ path: '/agenda', permission: 'calendar.read' }] },
  { id: 'payments', nav: [{ path: '/ajustes/pagos', permission: 'payments.manage_providers' }] },
  { id: 'integrations', nav: [{ path: '/ajustes/webhooks', permission: 'webhooks.manage' }] },
  { id: 'authorization', nav: [{ path: '/ajustes/api', permission: 'apikeys.manage' }] },
];
vi.mock('@iaxti/ui/react', async (original) => ({ ...await original<object>(), useSession: () => ({ config, session: sesion }) }));
vi.mock('../components/tenant-switcher', () => ({ useSelectedTenant: () => entorno.tenant }));
vi.mock('../components/arranque', () => ({ useArranque: () => ({ arranque: {
  permisos: entorno.permisos, modulos, acceso: { estado: 'ok', dato: [{ id: 'integrations', acceso: 'solo_lectura' }] },
} }) }));
import { CentroIntegraciones } from '../components/centro-integraciones';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const soloCalendario = ['tenant.read', 'calendar.read'];
const tarjeta = (nombre: string) => within(screen.getByRole('heading', { name: nombre }).closest('li')!);
const calendario = (status: string) => ({ configured: true, status, pushActive: true, calendarId: 'calendario-privado' });

beforeEach(() => {
  entorno.tenant = 'negocio-a';
  sesion.access_token = 'sesion-sintetica';
  entorno.permisos = ['tenant.read', 'channels.read', 'channels.manage', 'webchat.manage',
    'calendar.read', 'payments.manage_providers', 'webhooks.manage', 'apikeys.manage'];
  entorno.consulta.mockReset();
  vi.stubGlobal('fetch', entorno.consulta);
});
afterEach(() => vi.unstubAllGlobals());

describe('Centro de integraciones', () => {
  it('usa estados confirmados, conserva solo lectura y filtra categorías sin cargar secretos', async () => {
    entorno.consulta.mockImplementation((url: string) => {
      const respuestas: Record<string, unknown> = {
        '/v1/channels': [
          { kind: 'whatsapp', state: 'active', credentialRef: 'referencia-privada' },
          { kind: 'instagram', state: 'degraded' },
        ],
        '/v1/webchat/widgets': [{ active: true }],
        '/v1/agenda/google': calendario('reauth_required'),
        '/v1/payments/providers': [{ active: true, mode: 'test', credentialRef: 'referencia-privada' }],
        '/v1/apikeys': [{ revokedAt: null, expiresAt: null, name: 'nombre-interno' }],
      };
      return Promise.resolve(json(respuestas[new URL(url).pathname]));
    });
    render(<CentroIntegraciones />);

    expect(await tarjeta('WhatsApp').findByText('Conectada')).toBeInTheDocument();
    expect(tarjeta('Instagram').getByText('Requiere atención')).toBeInTheDocument();
    expect(tarjeta('Messenger').getByText('Disponible')).toBeInTheDocument();
    expect(tarjeta('Chat web').getByText('Conectada')).toBeInTheDocument();
    expect(tarjeta('Google Calendar').getByText('Requiere atención')).toBeInTheDocument();
    expect(tarjeta('Proveedores de pago').getByText('Modo de prueba')).toBeInTheDocument();
    expect(tarjeta('API de IAxTi').getByText('Configurada')).toBeInTheDocument();
    expect(tarjeta('Webhooks salientes').getByText('Solo lectura')).toBeInTheDocument();
    expect(tarjeta('Webhooks salientes').getByRole('link')).toHaveAttribute('href', '/ajustes/webhooks');
    expect(document.body.textContent).not.toMatch(/referencia-privada|calendario-privado|nombre-interno/);
    expect(entorno.consulta.mock.calls.map(([url]) => new URL(url).pathname).sort()).toEqual([
      '/v1/agenda/google', '/v1/apikeys', '/v1/channels', '/v1/payments/providers', '/v1/webchat/widgets',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Desarrollo' }));
    expect(screen.getByRole('button', { name: 'Desarrollo' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('heading', { name: 'WhatsApp' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'API de IAxTi' })).toBeInTheDocument();
    expect(entorno.consulta).toHaveBeenCalledTimes(5);
  });

  it('solo ofrece destinos que autoriza el catálogo y diferencia un 403 de una conexión disponible', async () => {
    entorno.permisos = soloCalendario;
    entorno.consulta.mockResolvedValue(json({ code: 'PERMISSION_DENIED' }, 403));
    render(<CentroIntegraciones />);

    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Abrir Agenda/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'WhatsApp' })).not.toBeInTheDocument();
    expect(entorno.consulta).toHaveBeenCalledTimes(1);
  });

  it('permite reintentar un fallo de lectura y mantiene un mensaje de resultado', async () => {
    entorno.permisos = soloCalendario;
    entorno.consulta.mockResolvedValueOnce(json({ code: 'SERVICE_DOWN' }, 503))
      .mockResolvedValueOnce(json(calendario('disconnected')));
    render(<CentroIntegraciones />);

    expect(await screen.findByText('Por verificar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar estados' }));
    expect(await screen.findByText('Disponible')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Terminamos de consultar las conexiones.');
  });

  it('no presenta llaves vencidas como configuración vigente', async () => {
    entorno.permisos = ['tenant.read', 'apikeys.manage'];
    entorno.consulta.mockResolvedValue(json([{ revokedAt: null, expiresAt: '2001-01-01T00:00:00Z' }]));
    render(<CentroIntegraciones />);

    expect(await screen.findByText('Requiere atención')).toBeInTheDocument();
    expect(screen.queryByText('Configurada')).not.toBeInTheDocument();
    expect(entorno.consulta).toHaveBeenCalledTimes(1);
  });

  it('oculta las lecturas de la sesión anterior antes de terminar una consulta nueva', async () => {
    entorno.permisos = soloCalendario;
    let resolverActual!: (response: Response) => void;
    entorno.consulta.mockResolvedValueOnce(json(calendario('active')))
      .mockImplementationOnce(() => new Promise((resolve) => { resolverActual = resolve; }));
    const vista = render(<CentroIntegraciones />);
    await screen.findByText('Conectada');

    sesion.access_token = 'sesion-renovada';
    vista.rerender(<CentroIntegraciones />);
    expect(screen.queryByText('Conectada')).not.toBeInTheDocument();
    expect(screen.getByText('Verificando')).toBeInTheDocument();
    await act(async () => resolverActual(json(calendario('disconnected'))));
    expect(screen.getByText('Disponible')).toBeInTheDocument();
  });

  it('descarta el estado anterior si cambia el negocio mientras Google responde', async () => {
    entorno.permisos = soloCalendario;
    let resolverAnterior!: (response: Response) => void;
    entorno.consulta.mockImplementationOnce(() => new Promise((resolve) => { resolverAnterior = resolve; }))
      .mockResolvedValueOnce(json(calendario('disconnected')));
    const vista = render(<CentroIntegraciones />);
    entorno.tenant = 'negocio-b';
    vista.rerender(<CentroIntegraciones />);

    await screen.findByText('Disponible');
    await act(async () => resolverAnterior(json(calendario('active'))));
    expect(screen.queryByText('Conectada')).not.toBeInTheDocument();
    expect(screen.getByText('Disponible')).toBeInTheDocument();
  });
});
