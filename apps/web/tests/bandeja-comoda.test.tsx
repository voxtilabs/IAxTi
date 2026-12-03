// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Chat } from '../components/bandeja/chat';
import { AudioDelMensaje } from '../components/bandeja/audio-del-mensaje';
import { PilotoAutomatico } from '../components/bandeja/piloto-automatico';
import { useFichaVisible } from '../components/bandeja/ficha-visible';

/** La bandeja con la sugerencia compacta, el piloto a la vista y la ficha
 *  oculta (#1443), y los audios que se escuchan ahí mismo (#1444). */
beforeAll(() => {
  Element.prototype.scrollIntoView = () => {};
});

const SUGERENCIA = {
  id: 's1', text: 'Hola Rosa, sí tenemos horas el jueves.', confidence: 0.9, intent: 'agendar',
  suggestDeal: true, accionEnPalabras: null, herramientas: [], fuentes: [],
};
const props = (extra: object = {}) =>
  ({
    detalle: { id: 'c1', contactName: 'Rosa', contactPhone: '+56955550101', state: 'open', channel: 'whatsapp', windowOpen: true, ventana24h: { abierta: true, cierraEn: null } },
    mensajes: [], atajos: [], sugerencia: SUGERENCIA, sinSugerencia: null, modo: 'assist', miId: 'u1', aviso: null, limitesDeAdjunto: null,
    onVolver: vi.fn(), onVerFicha: vi.fn(), onResponder: vi.fn(async () => true), onAsignar: vi.fn(), onEstado: vi.fn(), onPrioridad: vi.fn(),
    onSugerencia: vi.fn(async () => {}), onModo: vi.fn(async () => {}), onCobrar: vi.fn(), onCrearOportunidad: vi.fn(),
    plantillas: [], onCargarPlantillas: vi.fn(), onEnviarPlantilla: vi.fn(), onAbrirAdjunto: vi.fn(), onAlternarFicha: vi.fn(),
    ...extra,
  }) as unknown as Parameters<typeof Chat>[0];

describe('la sugerencia no tapa el chat', () => {
  it('cerrada es una línea, sin Enviar; abierta trae todo lo que hace falta para decidir (#1452)', async () => {
    const usuario = userEvent.setup();
    render(<Chat {...props()} />);
    const s = screen.getByRole('region', { name: 'Sugerencia del asistente' });
    expect(within(s).getByText(SUGERENCIA.text)).toBeTruthy();
    // No se puede mandar algo que no se leyó entero.
    expect(within(s).queryByTestId('enviar-sugerencia')).toBeNull();
    await usuario.click(within(s).getByRole('button', { name: 'Ver la sugerencia' }));
    expect(within(s).getByText(/90 % · sin consultar nada/)).toBeTruthy();
    expect(within(s).getByTestId('enviar-sugerencia')).toBeTruthy();
    expect(within(s).getByText('Crear la oportunidad')).toBeTruthy();
    expect(within(s).getByRole('button', { name: 'La sugerencia sirvió' })).toBeTruthy();
  });

  it('no quedan botones de pausa junto al campo: lo dice el propio campo', () => {
    render(<Chat {...props({ modo: 'autonomous', sugerencia: null })} />);
    expect(screen.queryByText(/hasta que la vuelvas a prender/)).toBeNull();
    expect(screen.getByPlaceholderText('Si escribes, la IA se calla una hora')).toBeTruthy();
  });

  it('editar la lleva al campo sin pisar lo escrito, y deja de ofrecerla', async () => {
    const usuario = userEvent.setup();
    const p = props();
    render(<Chat {...p} />);
    const campo = screen.getByLabelText('Mensaje') as HTMLTextAreaElement;
    await usuario.type(campo, 'Hola');
    await usuario.click(screen.getByRole('button', { name: 'Ver la sugerencia' }));
    await usuario.click(screen.getByRole('button', { name: 'Editar' }));
    expect(campo.value).toBe(`Hola\n${SUGERENCIA.text}`);
    expect(p.onSugerencia).toHaveBeenCalledWith('dismiss');
    expect(p.onResponder).not.toHaveBeenCalled();
  });
});

describe('el piloto automático siempre se ve', () => {
  const montar = (modo: 'assist' | 'autonomous' | 'off' | null, marca: 'off' | null = null) => {
    const onModo = vi.fn(async () => {});
    render(
      <PilotoAutomatico modo={modo} marcaManual={marca && { mode: marca, puestoPor: null, puestoEl: '' }} onModo={onModo} testId="piloto" />,
    );
    return onModo;
  };
  it('apagado y encendido dicen su estado y se cambian', async () => {
    const onModo = montar('assist');
    const b = screen.getByRole('button', { name: 'Piloto automático apagado' });
    expect(b.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(b);
    expect(onModo).toHaveBeenCalledWith('autonomous');
  });
  it('apagada a mano en esta conversación: se prende acá, en «sugiere», nunca sola', async () => {
    const onModo = montar('off', 'off');
    await userEvent.click(screen.getByRole('button', { name: /IA apagada aquí/ }));
    expect(onModo).toHaveBeenCalledWith('assist');
  });
  it('sin asistente que atienda: lleva a elegir uno', () => {
    montar('off');
    expect(screen.getByRole('link', { name: /Ningún asistente atiende/ }).getAttribute('href')).toBe('/ajustes/asistentes');
  });
});

describe('la ficha', () => {
  beforeEach(() => window.localStorage.clear());
  it('parte oculta y recuerda lo que se elige', () => {
    const { result } = renderHook(() => useFichaVisible());
    expect(result.current[0]).toBe(false);
    act(() => result.current[1]());
    expect(result.current[0]).toBe(true);
    expect(renderHook(() => useFichaVisible()).result.current[0]).toBe(true);
  });
  it('sin almacenamiento igual se puede mostrar', () => {
    const leer = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
    const escribir = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    const { result } = renderHook(() => useFichaVisible());
    act(() => result.current[1]());
    expect(result.current[0]).toBe(true);
    leer.mockRestore();
    escribir.mockRestore();
  });
  it('el botón dice qué va a hacer', async () => {
    const p = props({ fichaVisible: false });
    render(<Chat {...p} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ver ficha' }));
    expect(p.onAlternarFicha).toHaveBeenCalled();
  });
});

describe('los audios', () => {
  it('la URL se pide al tocar, no antes', async () => {
    const pedirUrl = vi.fn(async () => 'https://r2.local/a.ogg');
    const { container } = render(<AudioDelMensaje nombre="audio.ogg" pedirUrl={pedirUrl} onAbrirAparte={vi.fn()} />);
    expect(pedirUrl).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Escuchar audio.ogg' }));
    expect(container.querySelector('audio')?.getAttribute('src')).toBe('https://r2.local/a.ogg');
  });
  it('si falla pide otra URL una vez; si vuelve a fallar, ofrece abrirlo aparte', async () => {
    let n = 0;
    const pedirUrl = vi.fn(async () => `https://r2.local/${n++}`);
    const aparte = vi.fn();
    const { container } = render(<AudioDelMensaje nombre="a" pedirUrl={pedirUrl} onAbrirAparte={aparte} />);
    await userEvent.click(screen.getByRole('button', { name: 'Escuchar a' }));
    await act(async () => void fireEvent.error(container.querySelector('audio')!));
    expect(container.querySelector('audio')?.getAttribute('src')).toBe('https://r2.local/1');
    await act(async () => void fireEvent.error(container.querySelector('audio')!));
    expect(pedirUrl).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole('button', { name: 'Abrirlo aparte' }));
    expect(aparte).toHaveBeenCalled();
  });
  it('los stickers y las fotos se ven; el video se toca; si falla, queda «Abrir» (#1446)', async () => {
    const msg = (id: string, contentType: string) => ({
      id, direction: 'in', type: 'imagen', body: null, deliveryStatus: null, authorKind: 'contact',
      attachments: [{ key: `t/${id}`, name: id, contentType }], createdAt: '2026-12-02T15:00:00Z', seq: 1,
    });
    const onPedirUrl = vi.fn(async (k: string) => `https://r2.local/${k}`);
    render(<Chat {...props({ sugerencia: null, onPedirUrl, mensajes: [msg('st', 'image/webp'), msg('foto', 'image/jpeg'), msg('gif', 'video/mp4')] })} />);
    const sticker = await screen.findByAltText('Sticker');
    expect(sticker.getAttribute('src')).toBe('https://r2.local/t/st');
    expect(screen.getByAltText('foto')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver gif' })).toBeTruthy();
    expect(onPedirUrl).not.toHaveBeenCalledWith('t/gif');
    fireEvent.error(sticker);
    expect(screen.getByRole('button', { name: /^st/ })).toBeTruthy();
  });
  it('en el chat: el audio se escucha y se lee; lo demás se abre como antes', () => {
    const msg = (id: string, contentType: string, extra: object = {}) => ({
      id, direction: 'in', type: 'audio', body: null, deliveryStatus: null, authorKind: 'contact',
      attachments: [{ key: `t/${id}`, name: `${id}.bin`, contentType }], createdAt: '2026-12-02T15:00:00Z', seq: 1, ...extra,
    });
    render(
      <Chat
        {...props({
          sugerencia: null,
          onPedirUrl: vi.fn(),
          mensajes: [msg('voz', 'audio/ogg; codecs=opus', { transcription: '¿A cuánto el corte?' }), msg('pdf', 'application/pdf')],
        })}
      />,
    );
    expect(screen.getByRole('button', { name: 'Escuchar voz.bin' })).toBeTruthy();
    expect(screen.getByText('¿A cuánto el corte?')).toBeTruthy();
    expect(screen.getByRole('button', { name: /pdf\.bin/ })).toBeTruthy();
  });
});
