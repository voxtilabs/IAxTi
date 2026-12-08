// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConversacionItem, NotaDto } from '../lib/api';

const sesion = vi.hoisted(() => ({
  session: { access_token: 'token-sintetico', user: { id: 'persona-de-prueba' } },
  config: { apiUrl: 'http://api.local' },
  supabase: {
    realtime: { setAuth: vi.fn() },
    channel: () => ({ on: () => ({ subscribe: vi.fn() }) }),
    removeChannel: vi.fn(),
  },
}));

vi.mock('@iaxti/ui/react', async (original) => ({
  ...(await original<typeof import('@iaxti/ui/react')>()),
  useSession: () => sesion,
}));
vi.mock('../components/tenant-switcher', () => ({ useSelectedTenant: () => 'negocio-de-prueba' }));
vi.mock('../components/arranque', () => ({
  useArranque: () => ({ arranque: { permisos: [] } }),
  usePieza: () => ({ dato: null, puedeVerla: false }),
}));
vi.mock('../components/bandeja/chat', () => ({
  Chat: ({ detalle }: { detalle: ConversacionItem | null }) => <div>{detalle?.lastMessagePreview}</div>,
}));
vi.mock('../components/bandeja/ficha', () => ({
  Ficha: ({ notas }: { notas: NotaDto[] }) => <p>{notas[0]?.body ?? ''}</p>,
}));
vi.mock('../lib/api', async (original) => ({
  ...(await original<typeof import('../lib/api')>()),
  apiFetch: vi.fn(),
}));

import { Bandeja } from '../components/bandeja/bandeja';
import { apiFetch } from '../lib/api';

const pedir = vi.mocked(apiFetch);
const contacto = (id: string, nombre: string): ConversacionItem => ({
  id, contactId: id, contactName: nombre, contactPhone: null, channel: 'simulador',
  state: 'new', ownerId: null, lastInboundAt: null, lastMessageAt: null,
  unansweredSeconds: null, snoozedUntil: null, priority: 'normal',
});
const ana = contacto('a', 'Ana de prueba');
const beto = contacto('b', 'Beto de prueba');
const urgente = (item: ConversacionItem, texto: string) => ({
  conversacion: { ...item, lastMessagePreview: texto },
  mensajes: { estado: 'ok', dato: [] },
});
const ficha = (body: string) => ({
  notas: { estado: 'ok', dato: [{ id: 'nota', authorId: 'autora', body, mentions: [], createdAt: '2026-12-08' } satisfies NotaDto] },
  sugerencia: { estado: 'sin-permiso' },
  analisis: { estado: 'sin-permiso' },
  contacto: { estado: 'sin-permiso' },
  etiquetasDelContacto: { estado: 'sin-permiso' },
  inscripciones: { estado: 'sin-permiso' },
});

const despues = <T,>(ms: number, dato: T) => new Promise<T>((resuelve) => setTimeout(() => resuelve(dato), ms));
const avanzar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('respaldo de Bandeja con solicitudes superpuestas', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
    pedir.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('muestra la lista, el hilo y la ficha aunque cada consulta dure más que el intervalo', async () => {
    pedir.mockImplementation((_config, _sesion, _tenant, ruta) => {
      if (ruta === '/conversations') return despues(5_000, { items: [ana] }) as never;
      if (ruta === '/conversations/a/arranque') return despues(5_000, urgente(ana, 'Mensaje de Ana')) as never;
      if (ruta === '/conversations/a/arranque/ficha') return despues(5_000, ficha('Nota de Ana')) as never;
      throw new Error(`Petición inesperada: ${ruta}`);
    });
    render(<Bandeja />);
    await avanzar(5_000);
    expect(pedir.mock.calls.filter(([, , , ruta]) => ruta === '/conversations')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /Ana de prueba/ }));
    await avanzar(5_000);
    expect(pedir.mock.calls.filter(([, , , ruta]) => ruta.endsWith('/arranque/ficha'))).toHaveLength(2);
    expect(screen.getByText('Mensaje de Ana')).toBeInTheDocument();
    expect(screen.getByText('Nota de Ana')).toBeInTheDocument();
  });

  it('conserva la ficha reciente al abrir A, B y regresar a A', async () => {
    let vecesAna = 0;
    pedir.mockImplementation(async (_config, _sesion, _tenant, ruta) => {
      if (ruta === '/conversations') return { items: [ana, beto] } as never;
      if (ruta === '/conversations/a/arranque') return urgente(ana, 'Mensaje de Ana') as never;
      if (ruta === '/conversations/b/arranque') return urgente(beto, 'Mensaje de Beto') as never;
      if (ruta === '/conversations/a/arranque/ficha') {
        vecesAna++;
        return (vecesAna === 1 ? await despues(300, ficha('Nota anterior de Ana')) : ficha('Nota actual de Ana')) as never;
      }
      if (ruta === '/conversations/b/arranque/ficha') return await despues(250, ficha('Nota de Beto')) as never;
      throw new Error(`Petición inesperada: ${ruta}`);
    });
    render(<Bandeja />);
    await avanzar(0);
    for (const nombre of [/Ana de prueba/, /Beto de prueba/, /Ana de prueba/]) {
      fireEvent.click(screen.getByRole('button', { name: nombre }));
      await avanzar(0);
    }
    expect(screen.getByText('Nota actual de Ana')).toBeInTheDocument();
    await avanzar(400);
    expect(screen.getByText('Nota actual de Ana')).toBeInTheDocument();
    expect(screen.queryByText('Nota de Beto')).not.toBeInTheDocument();
    expect(screen.queryByText('Nota anterior de Ana')).not.toBeInTheDocument();
  });
});
