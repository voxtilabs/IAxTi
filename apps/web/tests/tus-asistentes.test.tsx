// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

/**
 * «Tus asistentes» (#1429).
 *
 * El defecto que motivó la pantalla no estaba en ningún archivo: dos
 * asistentes de clientes activos, y el segundo no le contestaba a nadie
 * porque el despacho toma el primero. La app no lo decía. Estas pruebas
 * montan el gestor con ese mismo caso y miran lo que se LEE: quién atiende,
 * qué dice el que no, a quién se llama al elegir, y dónde va cada uno.
 */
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
vi.mock('next/link', () => ({
  default: ({ href, children, ...resto }: { href: string; children: ReactNode }) => (
    <a href={href} {...resto}>
      {children}
    </a>
  ),
}));

import { apiFetch } from '../lib/api';
import { loQuePasaAlArchivar } from '../components/asistentes/textos';
import { trazosDelSello } from '../components/asistentes/sello';
import { TusAsistentes } from '../components/asistentes/tus-asistentes';
import {
  AsistenteFijo,
  SelectorDeAsistente,
  useAsistenteElegido,
} from '../components/selector-de-asistente';

const pedir = vi.mocked(apiFetch);

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
});

const SOFIA = {
  id: 'sofia',
  name: 'Sofía',
  objetivo: 'agendar',
  objetivoDetalle: 'una hora en el salón',
  defaultMode: 'autonomous',
  active: true,
  atiende: true,
};
const PRECIOS = {
  id: 'precios',
  name: 'Precios',
  objetivo: 'informar',
  objetivoDetalle: null,
  defaultMode: 'assist',
  active: true,
  atiende: false,
};
const NUMEROS = {
  id: 'numeros',
  name: 'Números',
  objetivo: 'estadisticas',
  objetivoDetalle: null,
  defaultMode: 'assist',
  active: true,
  atiende: false,
};
const OBJETIVOS = [
  { id: 'agendar', titulo: 'Agendar', destinatario: 'cliente' },
  { id: 'informar', titulo: 'Entregar información', destinatario: 'cliente' },
  { id: 'estadisticas', titulo: 'Responder sobre los números', destinatario: 'dueño' },
];
const herramienta = (nombre: string, rotulo: string, escribe: boolean) => ({
  nombre,
  rotulo,
  escribe,
  marcada: true,
  disponible: true,
  obligatoria: false,
});

let asistentes = [SOFIA, PRECIOS, NUMEROS];
let archivados: Array<{ id: string; name: string; archivedAt: string }> = [];

beforeEach(() => {
  asistentes = [SOFIA, PRECIOS, NUMEROS];
  archivados = [];
  pedir.mockReset();
  pedir.mockImplementation(async (_c, _s, _t, ruta: string, init?: RequestInit) => {
    if (ruta === '/agents') return asistentes as never;
    if (ruta === '/agents/archivados') return archivados as never;
    if (ruta === '/agents/sofia/archivar' && init?.method === 'POST') {
      archivados = [{ id: 'sofia', name: 'Sofía', archivedAt: '2026-12-02T15:00:00Z' }];
      asistentes = [{ ...PRECIOS, atiende: true }, NUMEROS];
      return SOFIA as never;
    }
    if (ruta === '/agents/sofia/restaurar' && init?.method === 'POST') {
      archivados = [];
      asistentes = [{ ...SOFIA, active: false, atiende: false }, { ...PRECIOS, atiende: true }, NUMEROS];
      return SOFIA as never;
    }
    if (ruta === '/agents/objetivos') return OBJETIVOS.map((o) => ({ ...o, disponible: true, faltan: [], requiere: [], datosMinimos: [], detallePorDefecto: '', mide: false })) as never;
    if (ruta === '/agents/sofia/herramientas') {
      return {
        destinatario: 'cliente',
        herramientas: [
          herramienta('calendar.horarios', 'Ver los horarios libres de la agenda', false),
          herramienta('calendar.tomar', 'Tomar una hora en la agenda', true),
          { ...herramienta('crm.deal', 'Abrir una oportunidad de venta', true), marcada: false },
        ],
      } as never;
    }
    if (ruta.endsWith('/herramientas')) return { destinatario: 'cliente', herramientas: [] } as never;
    if (ruta === '/agents/precios/atender' && init?.method === 'POST') {
      asistentes = [{ ...SOFIA, active: false, atiende: false }, { ...PRECIOS, atiende: true }, NUMEROS];
      return { ...PRECIOS, atiende: true } as never;
    }
    throw new Error(`ruta no esperada en la prueba: ${ruta}`);
  });
});

describe('Tus asistentes (#1429)', () => {
  it('el que atiende dice que atiende y lista lo que puede hacer, por su nombre', async () => {
    render(<TusAsistentes />);
    const sofia = await screen.findByRole('article', { name: 'Sofía' });
    expect(within(sofia).getByText('Atiende a tus clientes')).toBeTruthy();
    expect(within(sofia).getByText('Ver los horarios libres de la agenda')).toBeTruthy();
    expect(within(sofia).getByText('Tomar una hora en la agenda')).toBeTruthy();
    // Lo que no está marcado no lo hace: no se lista como si pudiera.
    expect(within(sofia).queryByText('Abrir una oportunidad de venta')).toBeNull();
    expect(within(sofia).getByText('Responde solo')).toBeTruthy();
  });

  it('el que no atiende lo dice y nombra al que sí', async () => {
    render(<TusAsistentes />);
    const precios = await screen.findByRole('article', { name: 'Precios' });
    expect(within(precios).getByText('No atiende: hoy atiende Sofía')).toBeTruthy();
    expect(within(precios).getByRole('button', { name: 'Que atienda este' })).toBeTruthy();
  });

  it('elegir a otro confirma nombrando a los dos y llama a la ruta de ese asistente', async () => {
    const usuario = userEvent.setup();
    render(<TusAsistentes />);
    const precios = await screen.findByRole('article', { name: 'Precios' });
    await usuario.click(within(precios).getByRole('button', { name: 'Que atienda este' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText(/Sofía deja de atender a tus clientes/)).toBeTruthy();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Que atienda Precios' }));
    await waitFor(() =>
      expect(pedir).toHaveBeenCalledWith(contexto.config, contexto.session, contexto.tenant, '/agents/precios/atender', {
        method: 'POST',
      }),
    );
    // La lista se recarga: ahora Precios es la tarjeta del que atiende.
    const ahora = await screen.findByRole('article', { name: 'Precios' });
    await waitFor(() => expect(within(ahora).getByText('Atiende a tus clientes')).toBeTruthy());
  });

  it('el del dueño va en «Te ayudan a ti», sin «Que atienda este»; IAxTi también está ahí', async () => {
    render(<TusAsistentes />);
    const ayudan = await screen.findByRole('region', { name: 'Te ayudan a ti' });
    const numeros = await within(ayudan).findByRole('article', { name: 'Números' });
    expect(within(numeros).queryByRole('button', { name: 'Que atienda este' })).toBeNull();
    expect(within(ayudan).getByRole('article', { name: 'IAxTi' })).toBeTruthy();
    const atienden = screen.getByRole('region', { name: 'Atienden a tus clientes' });
    expect(within(atienden).queryByRole('article', { name: 'Números' })).toBeNull();
  });
});

describe('archivar un asistente (#1435)', () => {
  it('archivar al que atiende nombra a quien va a contestar, y después aparece en archivados', async () => {
    const usuario = userEvent.setup();
    render(<TusAsistentes />);
    const sofia = await screen.findByRole('article', { name: 'Sofía' });
    await usuario.click(within(sofia).getByRole('button', { name: 'Archivar' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText(/desde ahora les contesta Precios/)).toBeTruthy();
    // Abrir el diálogo no archiva nada.
    expect(pedir.mock.calls.some(([, , , r]) => String(r).endsWith('/archivar'))).toBe(false);
    await usuario.click(within(dialogo).getByRole('button', { name: 'Archivar Sofía' }));
    const seccion = await screen.findByRole('region', { name: 'Asistentes archivados' });
    expect(within(seccion).getByText('Sofía')).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Sofía' })).toBeNull();
  });

  it('cancelar no llama a nadie', async () => {
    const usuario = userEvent.setup();
    render(<TusAsistentes />);
    const precios = await screen.findByRole('article', { name: 'Precios' });
    await usuario.click(within(precios).getByRole('button', { name: 'Archivar' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText(/Sale de tu lista y deja de trabajar/)).toBeTruthy();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(pedir.mock.calls.some(([, , , r]) => String(r).endsWith('/archivar'))).toBe(false);
  });

  it('restaurar lo devuelve a la lista, apagado', async () => {
    archivados = [{ id: 'sofia', name: 'Sofía', archivedAt: '2026-12-02T15:00:00Z' }];
    asistentes = [{ ...PRECIOS, atiende: true }, NUMEROS];
    const usuario = userEvent.setup();
    render(<TusAsistentes />);
    const seccion = await screen.findByRole('region', { name: 'Asistentes archivados' });
    await usuario.click(within(seccion).getByText('Archivados'));
    await usuario.click(within(seccion).getByRole('button', { name: 'Restaurar' }));
    const sofia = await screen.findByRole('article', { name: 'Sofía' });
    expect(within(sofia).getByText('Apagado')).toBeTruthy();
  });

  it('sin otro que conteste, lo dice: nadie más les contesta', () => {
    const objetivos = OBJETIVOS as never;
    expect(loQuePasaAlArchivar(SOFIA as never, [SOFIA, { ...PRECIOS, active: false }, NUMEROS] as never, objetivos)).toMatch(/nadie más les contesta/);
  });

  it('el sello es estable para el mismo asistente y distinto entre dos', () => {
    expect(trazosDelSello('sofia', 4)).toEqual(trazosDelSello('sofia', 4));
    expect(trazosDelSello('sofia', 4)).not.toEqual(trazosDelSello('precios', 4));
  });
});

describe('la página de un asistente fija de quién es (#1429)', () => {
  const lista = [
    { id: 'a', name: 'Sofía' },
    { id: 'b', name: 'Precios' },
  ];

  it('dentro de AsistenteFijo el elegido es ese aunque no sea el primero, y no hay selector', async () => {
    pedir.mockImplementation(async () => lista as never);
    const envoltura = ({ children }: { children: ReactNode }) => <AsistenteFijo id="b">{children}</AsistenteFijo>;
    const { result } = renderHook(() => useAsistenteElegido<{ id: string; name: string }>(), { wrapper: envoltura });
    await waitFor(() => expect(result.current.elegido?.id).toBe('b'));
    // Pedir otro no lo cambia: la página dice de quién es.
    result.current.elegir('a');
    await waitFor(() => expect(result.current.elegido?.id).toBe('b'));

    const { container } = render(
      <AsistenteFijo id="b">
        <SelectorDeAsistente asistentes={lista} elegidoId="b" onElegir={() => {}} />
      </AsistenteFijo>,
    );
    expect(container.innerHTML).toBe('');
  });

  it('fuera de AsistenteFijo todo sigue como antes: el primero, y con selector si hay dos', async () => {
    pedir.mockImplementation(async () => lista as never);
    const { result } = renderHook(() => useAsistenteElegido<{ id: string; name: string }>());
    await waitFor(() => expect(result.current.elegido?.id).toBe('a'));
    render(<SelectorDeAsistente asistentes={lista} elegidoId="a" onElegir={() => {}} />);
    expect(screen.getByRole('combobox', { name: 'De qué asistente' })).toBeTruthy();
  });
});
