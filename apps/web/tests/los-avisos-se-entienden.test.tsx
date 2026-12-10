// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/**
 * Los canales se identifican por su nombre y cada casilla incluye el aviso
 * correspondiente en su nombre accesible.
 */
const contexto = vi.hoisted(() => ({ tenant: 'negocio-a' }));
vi.mock('@iaxti/ui/react', async (original) => ({
  ...(await original<typeof import('@iaxti/ui/react')>()),
  useSession: () => ({
    config: { apiUrl: 'http://api.local' },
    session: { access_token: 'sesion-a' },
  }),
}));
vi.mock('../components/tenant-switcher', () => ({ useSelectedTenant: () => contexto.tenant }));
vi.mock('../lib/api', async (original) => ({
  ...(await original<typeof import('../lib/api')>()),
  apiFetch: vi.fn(),
}));
import { apiFetch } from '../lib/api';
import { PreferenciasAvisos } from '../components/preferencias-avisos';

const pedir = vi.mocked(apiFetch);
const PREFS = [
  { type: 'conversacion_sin_dueno', campana: true, correo: true, push: true, whatsapp: false, bloqueada: false, whatsappNoAplica: true },
  { type: 'calidad_numero', campana: true, correo: true, push: true, whatsapp: false, bloqueada: true, whatsappNoAplica: false },
];

beforeEach(() => pedir.mockReset());

describe('la pantalla de avisos', () => {
  it('nombra las columnas y las casillas de los cuatro canales', async () => {
    pedir.mockResolvedValue(PREFS as never);
    render(<PreferenciasAvisos />);
    await screen.findByText('Conversación nueva sin dueño');
    // «Campana» se fue de la pantalla: si vuelve, aquí se ve.
    expect(screen.queryByText('Campana')).toBeNull();
    const fila = screen.getByRole('row', { name: /Calidad del número de WhatsApp/ });
    for (const nombre of ['Aviso', 'Correo', 'Celular', 'WhatsApp']) {
      expect(screen.getByRole('columnheader', { name: nombre })).toBeTruthy();
      expect(within(fila).getByRole('checkbox', { name: `${nombre} para Calidad del número de WhatsApp` })).toBeTruthy();
    }
  });

  it('la explicación nombra los cuatro canales y qué hace cada uno', async () => {
    pedir.mockResolvedValue(PREFS as never);
    render(<PreferenciasAvisos />);
    const texto = (await screen.findByText(/Elige dónde te enteras/)).textContent ?? '';
    expect(texto).toContain('Celular');
    expect(texto).toContain('WhatsApp');
  });

  it('apagar una casilla guarda ese tipo con ese canal', async () => {
    pedir.mockResolvedValue(PREFS as never);
    render(<PreferenciasAvisos />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Aviso para Conversación nueva sin dueño' }));
    await waitFor(() => expect(pedir).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'negocio-a', '/notifications/preferences', expect.objectContaining({ method: 'PUT' })));
    const put = pedir.mock.calls.find((c) => c[4] && (c[4] as { method?: string }).method === 'PUT')!;
    const cuerpo = JSON.parse(String(put[4]!.body));
    expect(cuerpo.type).toBe('conversacion_sin_dueno');
    expect(cuerpo.campana).toBe(false);
  });
});
