// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { CampaignListItem } from '@iaxti/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Campanas } from '../components/campanas';

const contexto = vi.hoisted(() => ({
  negocio: 'negocio-a',
  config: { apiUrl: 'https://api.example.test' },
  session: { access_token: 'token-inicial', user: { id: 'usuario-a' } },
}));
vi.mock('@iaxti/ui/react', async (original) => ({
  ...await original<typeof import('@iaxti/ui/react')>(),
  useSession: () => contexto,
}));
vi.mock('../components/tenant-switcher', () => ({ useSelectedTenant: () => contexto.negocio }));

const LISTADO = '/v1/campanas';
const ACCESO = '/v1/me/modules/acceso';
const VISTA_PREVIA = '/v1/campanas/campana-a/vista-previa';
const DETENER = '/v1/campanas/campana-a/detener';
const CONTAR = '/v1/campanas/segmentos/vista-previa';
const previa = { total: 3, muestra: [] };
const fetcher = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function diferida() {
  let resolver!: (respuesta: Response) => void;
  const promesa = new Promise<Response>((resolve) => { resolver = resolve; });
  return { promesa, resolver };
}

function campana(name: string, status: CampaignListItem['status'] = 'draft'): CampaignListItem {
  return {
    id: 'campana-a', name, status, templateId: 'plantilla-a', filters: {}, values: [],
    creadaPor: null, plannedTotal: null, stopReason: null, detenidaPor: null, stopRequestedAt: null,
    createdAt: '2026-12-01T12:00:00Z', startedAt: null, finishedAt: null,
    destinatarios: { encolados: 0, saltados: 0, fallados: 0, noEntregados: 0 },
  };
}

/** Las pruebas controlan el orden de llegada en el límite HTTP del SDK. */
function servir(respuesta: (ruta: string, token: string | null, negocio: string | null) => Response | Promise<Response> | undefined) {
  fetcher.mockImplementation(async (url, init) => {
    const ruta = new URL(String(url)).pathname;
    const headers = new Headers(init?.headers);
    const especifica = respuesta(ruta, headers.get('Authorization'), headers.get('X-Tenant-Id'));
    if (especifica) return especifica;
    if (ruta === ACCESO) return json([{ id: 'automations', acceso: 'completo' }]);
    if (ruta === LISTADO) return json({ campanas: [], truncado: false });
    if (ruta === CONTAR || ruta === VISTA_PREVIA) return json(previa);
    if (['/v1/plantillas', '/v1/campanas/segmentos', '/v1/tags', '/v1/channels'].includes(ruta)) return json([]);
    throw new Error(`Petición inesperada: ${ruta}`);
  });
}

function peticiones(ruta: string) {
  return fetcher.mock.calls.filter(([url]) => new URL(String(url)).pathname === ruta);
}

async function abrirFormulario() {
  const crear = screen.getByRole('button', { name: 'Crear campaña' });
  await waitFor(() => expect(crear).toBeEnabled());
  fireEvent.click(crear);
  return screen.findByRole('textbox', { name: 'Nombre de la campaña' });
}

function renovarToken() {
  contexto.session = { ...contexto.session, access_token: 'token-renovado' };
}

beforeEach(() => {
  contexto.session = { access_token: 'token-inicial', user: { id: 'usuario-a' } };
  contexto.negocio = 'negocio-a';
  fetcher.mockReset();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => vi.unstubAllGlobals());

describe('sesión de Campañas', () => {
  it('al renovar token conserva los campos y su foco, y vuelve a leer con la credencial nueva', async () => {
    servir(() => undefined);
    const vista = render(<Campanas />);
    const nombre = await abrirFormulario();
    const dias = screen.getByRole('spinbutton', { name: /Sin actividad/ });
    fireEvent.change(nombre, { target: { value: 'Novedades de diciembre' } });
    fireEvent.change(dias, { target: { value: '14' } });
    nombre.focus();

    renovarToken();
    await act(async () => vista.rerender(<Campanas />));

    expect(screen.getByRole('textbox', { name: 'Nombre de la campaña' })).toBe(nombre);
    expect(nombre).toHaveValue('Novedades de diciembre');
    expect(nombre).toHaveFocus();
    expect(dias).toHaveValue(14);
    for (const ruta of [LISTADO, ACCESO]) {
      expect(peticiones(ruta).map(([, init]) => new Headers(init?.headers).get('Authorization')))
        .toEqual(['Bearer token-inicial', 'Bearer token-renovado']);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Ver a cuántos alcanza' }));
    await screen.findByText('contactos');
    const [[, init]] = peticiones(CONTAR);
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-renovado');
    expect(JSON.parse(String(init?.body))).toEqual({ filtros: { sinActividadDias: 14 } });
  });

  it('la recarga que dispara una acción pendiente toma el token renovado', async () => {
    const detener = diferida();
    let estado: CampaignListItem['status'] = 'sending';
    servir((ruta) => {
      if (ruta === LISTADO) return json({ campanas: [campana('Envío del negocio A', estado)], truncado: false });
      if (ruta === DETENER) return detener.promesa;
    });
    const vista = render(<Campanas />);
    fireEvent.click(await screen.findByRole('button', { name: 'Detener' }));

    renovarToken();
    await act(async () => vista.rerender(<Campanas />));
    estado = 'cancelled';
    await act(async () => detener.resolver(json({ aviso: 'Campaña detenida' })));

    expect(screen.getByText('Detenida')).toBeVisible();
    expect(peticiones(LISTADO).map(([, init]) => new Headers(init?.headers).get('Authorization')))
      .toEqual(['Bearer token-inicial', 'Bearer token-renovado', 'Bearer token-renovado']);
  });

  it('una lectura tardía del token anterior no reemplaza el listado ni el acceso renovado', async () => {
    const vieja = diferida();
    servir((ruta, token) => {
      if (ruta !== LISTADO) return;
      if (token === 'Bearer token-inicial') return vieja.promesa;
      return json({ campanas: [campana('Listado vigente')], truncado: false });
    });
    const vista = render(<Campanas />);
    renovarToken();
    vista.rerender(<Campanas />);
    await screen.findByRole('heading', { name: 'Listado vigente' });

    await act(async () => vieja.resolver(json({ code: 'FORBIDDEN', message: 'Respondió la lectura anterior.' }, 403)));

    expect(screen.getByRole('heading', { name: 'Listado vigente' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Crear campaña' })).toBeEnabled();
  });

  it.each(['usuario', 'negocio'] as const)('otro %s reinicia la vista y descarta una vista previa tardía', async (cambio) => {
    const vieja = diferida();
    servir((ruta, token, negocio) => {
      if (ruta === VISTA_PREVIA) return vieja.promesa;
      if (ruta !== LISTADO) return;
      const anterior = token === 'Bearer token-inicial' && negocio === 'negocio-a';
      return json({ campanas: [campana(anterior ? 'Borrador anterior' : 'Campaña vigente')], truncado: false });
    });
    const vista = render(<Campanas />);
    fireEvent.click(await screen.findByRole('button', { name: 'Revisar borrador' }));
    expect(screen.getByRole('region', { name: 'Vista previa de la campaña' })).toHaveTextContent('Borrador anterior');

    if (cambio === 'usuario') {
      contexto.session = { access_token: 'token-de-b', user: { id: 'usuario-b' } };
    } else contexto.negocio = 'negocio-b';
    vista.rerender(<Campanas />);

    expect(screen.queryByRole('region', { name: 'Vista previa de la campaña' })).not.toBeInTheDocument();
    await screen.findByRole('heading', { name: 'Campaña vigente' });
    await act(async () => vieja.resolver(json({ total: 1, muestra: [{ id: 'contacto-a', name: 'Destinatario anterior', phone: null }] })));

    expect(screen.getByRole('heading', { name: 'Campaña vigente' })).toBeVisible();
    expect(screen.queryByText('Borrador anterior')).not.toBeInTheDocument();
    expect(screen.queryByText('Destinatario anterior')).not.toBeInTheDocument();
    for (const ruta of [LISTADO, ACCESO]) {
      const headers = new Headers(peticiones(ruta).at(-1)?.[1]?.headers);
      expect(headers.get('Authorization')).toBe(`Bearer ${contexto.session.access_token}`);
      expect(headers.get('X-Tenant-Id')).toBe(contexto.negocio);
    }
  });
});
