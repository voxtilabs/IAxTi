// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sidebar, SidebarProvider, useSidebar } from '@iaxti/ui/react';
import { useLayoutEffect } from 'react';
import { AgenteGeneral, AgenteGeneralEnInicio, ProveedorAgenteGeneral } from '../components/agente-general';
import { PaletaComandos } from '../components/paleta-comandos';
import { usePublicarContextoVisualDelAsistente } from '../lib/contexto-visual-del-asistente';
import estilosInicio from '../components/puesta-en-marcha.module.css';

const datos = vi.hoisted(() => ({
  tenant: 'empresa-a', ruta: '/contactos/contacto-a',
  session: { access_token: 'fixture-token' }, config: { apiUrl: 'http://fixture.test' },
  apiFetch: vi.fn(), push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => datos.ruta,
  useRouter: () => ({ push: datos.push }),
}));
vi.mock('../components/tenant-switcher', () => ({
  useSelectedTenant: () => datos.tenant, selectedTenant: () => datos.tenant,
}));
vi.mock('../lib/api', async (original) => ({
  ...await original<typeof import('../lib/api')>(), apiFetch: datos.apiFetch,
}));
vi.mock('@iaxti/ui/react', async (original) => ({
  ...await original<typeof import('@iaxti/ui/react')>(),
  useSession: () => ({ session: datos.session, config: datos.config }),
}));

function ContactoVisible({ nombre }: { nombre: string }) {
  usePublicarContextoVisualDelAsistente({ tipo: 'Contacto', nombre });
  return null;
}

beforeEach(() => {
  datos.tenant = 'empresa-a';
  datos.ruta = '/contactos/contacto-a';
  datos.apiFetch.mockReset();
  datos.push.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  { area: 'Contactos', ruta: '/v1/contacts/{id}', descripcion: 'Actualizar el nombre del contacto', modulo: 'crm' },
  { area: 'Claves API', ruta: '/v1/apikeys', descripcion: 'Crear una clave de acceso', modulo: null },
])('muestra el área $area y la entidad local sin incluirla en el payload del asistente', async ({ area, ruta, descripcion, modulo }) => {
  datos.apiFetch.mockImplementation(async (_config, _session, _tenant, path) => {
    if (path.startsWith('/agente-general/sugerencias?')) return { sugerencias: [] };
    if (path !== '/agente-general') throw new Error(`Petición inesperada a ${path}`);
    return {
      texto: 'Preparé el cambio.',
      pasos: [{ herramienta: 'actualizar', modulo, ruta, metodo: 'PATCH', ok: true }],
      propuesta: { herramienta: 'actualizar', descripcion, ruta,
        argumentos: { nombre: 'Nombre propuesto' } },
    };
  });
  const user = userEvent.setup();
  render(<><AgenteGeneral /><ContactoVisible nombre="Contacto de ejemplo" /></>);
  await user.click(screen.getByRole('button', { name: 'Pedirle algo a IAxTi' }));
  expect(screen.getByText('Pantalla abierta')).toBeVisible();
  expect(screen.getByText('Contactos')).toBeVisible();
  expect(screen.getByText('Contacto de ejemplo')).toBeVisible();

  await user.type(screen.getByRole('textbox', { name: 'Pídele algo a IAxTi' }), 'Prepara un cambio');
  await user.click(screen.getByRole('button', { name: 'Pedir' }));
  const propuesta = await screen.findByRole('region', { name: 'Propuesta del asistente' });
  expect(within(propuesta).getByText(area)).toBeVisible();
  expect(within(propuesta).getByText(descripcion)).toBeVisible();
  expect(within(propuesta).getByText('Nombre propuesto')).toBeVisible();
  const solicitud = datos.apiFetch.mock.calls.find((call) => call[3] === '/agente-general');
  expect(JSON.parse(solicitud?.[4].body)).toEqual({ pantalla: 'contactos', turnos: [{ role: 'user', content: 'Prepara un cambio' }] });

  await user.click(within(propuesta).getByRole('button', { name: 'Descartar propuesta' }));
  expect(within(propuesta).getByText('Descartada')).toBeVisible();
  expect(datos.apiFetch.mock.calls.some((call) => call[3] === '/agente-general/aplicar')).toBe(false);
});

it('descarta la respuesta anterior al cambiar de negocio con una consulta pendiente', async () => {
  let terminar: (dato: unknown) => void = () => {};
  datos.apiFetch.mockImplementation((_config, _session, _tenant, path) => path === '/agente-general'
    ? new Promise((resolve) => { terminar = resolve; })
    : Promise.resolve({ sugerencias: [] }));
  const user = userEvent.setup();
  const vista = render(<><AgenteGeneral /><ContactoVisible nombre="Contacto A" /></>);
  await user.click(screen.getByRole('button', { name: 'Pedirle algo a IAxTi' }));
  await user.type(screen.getByRole('textbox', { name: 'Pídele algo a IAxTi' }), 'Consulta de prueba');
  await user.click(screen.getByRole('button', { name: 'Pedir' }));

  act(() => {
    datos.tenant = 'empresa-b';
    datos.ruta = '/agenda';
    window.dispatchEvent(new Event('iaxti-tenant-changed'));
  });
  vista.rerender(<AgenteGeneral />);
  await act(async () => terminar({ texto: 'Respuesta privada de A', pasos: [] }));
  await user.click(screen.getByRole('button', { name: 'Pedirle algo a IAxTi' }));
  expect(screen.getByText('Agenda')).toBeVisible();
  expect(screen.queryByText('Contacto A')).toBeNull();
  expect(screen.queryByText('Respuesta privada de A')).toBeNull();
});

it('comparte el borrador y el hilo entre Inicio y el diálogo sin duplicar la consulta', async () => {
  datos.ruta = '/';
  datos.apiFetch.mockImplementation(async (_config, _session, _tenant, path) => {
    if (path.startsWith('/agente-general/sugerencias?')) return { sugerencias: [] };
    if (path === '/agente-general') return { texto: 'Respuesta compartida', pasos: [], propuesta: null };
    throw new Error(`Petición inesperada a ${path}`);
  });
  const user = userEvent.setup();
  render(<ProveedorAgenteGeneral><AgenteGeneral /><AgenteGeneralEnInicio /></ProveedorAgenteGeneral>);
  const inicio = screen.getByRole('region', { name: 'Asistente de IAxTi' });
  await user.type(within(inicio).getByRole('textbox', { name: 'Pídele algo a IAxTi' }), 'Un único borrador');
  await user.keyboard('{Control>}i{/Control}');
  const dialogo = screen.getByRole('dialog', { name: 'Pídeselo a IAxTi' });
  expect(within(dialogo).getByRole('textbox', { name: 'Pídele algo a IAxTi' })).toHaveValue('Un único borrador');
  await user.click(within(dialogo).getByRole('button', { name: 'Pedir' }));
  expect(await within(dialogo).findByText('Respuesta compartida')).toBeVisible();
  expect(datos.apiFetch.mock.calls.filter((call) => call[3] === '/agente-general')).toHaveLength(1);

  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(within(inicio).getByText('Respuesta compartida')).toBeVisible();
  expect(within(inicio).getByRole('textbox', { name: 'Pídele algo a IAxTi' })).toHaveValue('');
});

it('mantiene abierto el asistente de escritorio al trabajar en la página y respeta el foco al cerrarlo', async () => {
  datos.apiFetch.mockResolvedValue({ sugerencias: [] });
  const clicEnPagina = vi.fn();
  const user = userEvent.setup();
  render(<><button type="button" onClick={clicEnPagina}>Acción de la página</button><AgenteGeneral /></>);

  const acceso = screen.getByRole('button', { name: 'Pedirle algo a IAxTi' });
  await user.click(acceso);
  const dialogo = screen.getByRole('dialog', { name: 'Pídeselo a IAxTi' });
  expect(dialogo).toHaveAttribute('aria-modal', 'false');
  expect(document.querySelector('.pulso-dialog-velo')).toBeNull();
  const campo = within(dialogo).getByRole('textbox', { name: 'Pídele algo a IAxTi' });
  await user.type(campo, 'Borrador local');

  const accion = screen.getByRole('button', { name: 'Acción de la página' });
  await user.click(accion);
  expect(clicEnPagina).toHaveBeenCalledOnce();
  expect(accion).toHaveFocus();
  expect(dialogo).toBeVisible();
  expect(campo).toHaveValue('Borrador local');

  await user.keyboard('{Control>}i{/Control}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(accion).toHaveFocus();
});

it('minimiza al destello y restaura el borrador y el foco con el icono o el atajo', async () => {
  datos.apiFetch.mockResolvedValue({ sugerencias: [] });
  const user = userEvent.setup();
  render(<AgenteGeneral />);
  const dialogo = () => screen.getByRole('dialog', { name: 'Pídeselo a IAxTi' });
  const campo = () => within(dialogo()).getByRole('textbox', { name: 'Pídele algo a IAxTi' });
  const minimizar = () => user.click(within(dialogo()).getByRole('button', { name: 'Minimizar asistente' }));

  await user.click(screen.getByRole('button', { name: 'Pedirle algo a IAxTi' }));
  await user.type(campo(), 'Borrador entre tamaños');
  await minimizar();
  expect(screen.queryByRole('dialog')).toBeNull();
  const destello = screen.getByRole('button', { name: 'Restaurar asistente' });
  expect(destello).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(campo()).toHaveFocus();
  expect(campo()).toHaveValue('Borrador entre tamaños');
  expect(screen.queryByRole('button', { name: 'Restaurar asistente' })).toBeNull();

  await minimizar();
  await user.keyboard('{Control>}i{/Control}');
  expect(campo()).toHaveFocus();
  expect(campo()).toHaveValue('Borrador entre tamaños');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Pedirle algo a IAxTi' })).toHaveFocus();
  expect(datos.apiFetch.mock.calls.some((call) => call[3] === '/agente-general')).toBe(false);
});

it('conserva el velo y el foco modal del asistente en móvil', async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  datos.apiFetch.mockResolvedValue({ sugerencias: [] });
  const user = userEvent.setup();
  render(<><button type="button">Acción de la página</button><AgenteGeneral /></>);
  const acceso = screen.getByRole('button', { name: 'Pedirle algo a IAxTi' });
  await user.click(acceso);

  const dialogo = screen.getByRole('dialog', { name: 'Pídeselo a IAxTi' });
  expect(dialogo).toHaveAttribute('aria-modal', 'true');
  expect(document.querySelector('.pulso-dialog-velo')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Acción de la página' })).toBeNull();
  expect(within(dialogo).queryByRole('group', { name: /Mover la ventana/ })).toBeNull();
  expect(within(dialogo).queryByRole('group', { name: 'Cambiar tamaño del asistente' })).toBeNull();
  expect(within(dialogo).queryByRole('button', { name: 'Minimizar asistente' })).toBeNull();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(acceso).toHaveFocus();
});

it('conserva la ventana y el foco al salir del menú móvil y cambiar de pantalla', async () => {
  vi.stubGlobal('innerWidth', 420);
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  datos.ruta = '/campanas';
  datos.apiFetch.mockResolvedValue({ sugerencias: [] });
  const user = userEvent.setup();
  function MenuDePrueba({ abierto }: { abierto: boolean }) {
    const { openMobile, setOpenMobile } = useSidebar();
    useLayoutEffect(() => setOpenMobile(abierto), [abierto, setOpenMobile]);
    return (
      <>
        <Sidebar>{openMobile && <AgenteGeneral />}</Sidebar>
        {!openMobile && <AgenteGeneral />}
      </>
    );
  }
  const vista = (menuAbierto: boolean) => (
    <ProveedorAgenteGeneral>
      <SidebarProvider><MenuDePrueba abierto={menuAbierto} /></SidebarProvider>
    </ProveedorAgenteGeneral>
  );
  const { container, rerender } = render(vista(true));
  await user.click(within(screen.getByRole('dialog', { name: 'Menú principal' })).getByRole('button', { name: 'Pedirle algo a IAxTi' }));
  const ventana = screen.getByRole('dialog', { name: 'Pídeselo a IAxTi' });
  const campo = within(ventana).getByRole('textbox', { name: 'Pídele algo a IAxTi' });
  await user.type(campo, 'Borrador local');

  datos.ruta = '/agenda';
  rerender(vista(false));
  expect(screen.getByRole('dialog', { name: 'Pídeselo a IAxTi' })).toBe(ventana);
  expect(within(ventana).getByText('Agenda')).toBeVisible();
  expect(campo).toHaveValue('Borrador local');
  expect(campo).toHaveFocus();

  const accesoNuevo = container.querySelector('button[aria-label="Pedirle algo a IAxTi"]');
  expect(accesoNuevo).toHaveAttribute('aria-controls', ventana.id);
  await user.keyboard('{Escape}');
  expect(accesoNuevo).toHaveFocus();
  expect(accesoNuevo).toHaveAttribute('aria-expanded', 'false');
  expect(datos.apiFetch.mock.calls.every((call) => call[3].startsWith('/agente-general/sugerencias?'))).toBe(true);
});

it.each(['escritorio', 'móvil'])('respeta el foco de la paleta con el atajo del asistente en %s', async (vista) => {
  if (vista === 'móvil') {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  }
  const user = userEvent.setup();
  render(<><AgenteGeneral /><PaletaComandos nav={[]} /></>);

  await user.keyboard('{Control>}k{/Control}');
  const paleta = screen.getByRole('dialog', { name: 'Buscar o ir a una pantalla' });
  const buscar = within(paleta).getByRole('combobox', { name: 'Buscar pantallas, contactos o conversaciones' });
  expect(buscar).toHaveFocus();

  await user.keyboard('{Control>}i{/Control}');
  expect(paleta).toBeVisible();
  expect(buscar).toHaveFocus();
  expect(screen.queryByRole('dialog', { name: 'Pídeselo a IAxTi' })).toBeNull();
});

it('muestra las consultas sugeridas al abrir Inicio y mantiene el foco al activar una con el teclado', async () => {
  datos.ruta = '/';
  const sugerencia = 'Creame un asistente que conteste mis mensajes';
  datos.apiFetch.mockImplementation(async (_config, _session, _tenant, path) => {
    if (path.startsWith('/agente-general/sugerencias?')) return { sugerencias: [sugerencia] };
    if (path === '/agente-general') return { texto: 'Respuesta de prueba', pasos: [], propuesta: null };
    throw new Error(`Petición inesperada a ${path}`);
  });
  const user = userEvent.setup();
  render(<ProveedorAgenteGeneral><AgenteGeneralEnInicio /></ProveedorAgenteGeneral>);
  const inicio = screen.getByRole('region', { name: 'Asistente de IAxTi' });
  const opcion = await within(inicio).findByRole('button', { name: 'Créame un asistente que conteste mis mensajes' });
  expect(opcion).toBeVisible();
  expect(datos.apiFetch.mock.calls.filter((call) => call[3] === '/agente-general')).toHaveLength(0);

  opcion.focus();
  await user.keyboard('{Enter}');
  expect(await within(inicio).findByText('Respuesta de prueba')).toBeVisible();
  const consultas = datos.apiFetch.mock.calls.filter((call) => call[3] === '/agente-general');
  expect(consultas).toHaveLength(1);
  expect(JSON.parse(consultas[0][4].body)).toMatchObject({ turnos: [{ role: 'user', content: sugerencia }] });
  expect(within(inicio).getByRole('textbox', { name: 'Pídele algo a IAxTi' })).toHaveFocus();
});

it('envía la consulta una sola vez desde el botón con icono de Inicio', async () => {
  datos.ruta = '/';
  datos.apiFetch.mockImplementation(async (_config, _session, _tenant, path) => {
    if (path === '/agente-general/sugerencias?pantalla=inicio') return { sugerencias: [] };
    if (path === '/agente-general') return { texto: 'Respuesta de prueba', pasos: [], propuesta: null };
    throw new Error(`Petición inesperada a ${path}`);
  });
  const user = userEvent.setup();
  render(<ProveedorAgenteGeneral><AgenteGeneralEnInicio /></ProveedorAgenteGeneral>);
  const inicio = within(screen.getByRole('region', { name: 'Asistente de IAxTi' }));
  const enviar = inicio.getByRole('button', { name: /^Enviar$/ });
  expect(enviar).toHaveTextContent(/^$/);
  expect(enviar).toBeDisabled();
  expect(inicio.queryByText(/Mayús/)).toBeNull();

  const campo = inicio.getByRole('textbox', { name: 'Pídele algo a IAxTi' });
  await user.type(campo, '¿Qué tareas tengo?');
  await user.keyboard('{Shift>}{Enter}{/Shift}');
  await user.type(campo, 'Para hoy');
  expect(campo).toHaveValue('¿Qué tareas tengo?\nPara hoy');
  expect(enviar).toBeEnabled();
  await user.click(enviar);
  expect(await inicio.findByText('Respuesta de prueba')).toBeVisible();
  const consultas = datos.apiFetch.mock.calls.filter((call) => call[3] === '/agente-general');
  expect(consultas).toHaveLength(1);
  expect(JSON.parse(consultas[0][4].body)).toMatchObject({
    turnos: [{ role: 'user', content: '¿Qué tareas tengo?\nPara hoy' }],
  });
});

const consultasDePrueba = ['Revisar la bandeja', 'Ver las tareas', 'Revisar reuniones', 'Ver los reportes'];

async function montarSugerenciasDeInicio(consultas = consultasDePrueba) {
  datos.ruta = '/';
  datos.apiFetch.mockImplementation(async (_config, _session, _tenant, path) => {
    if (path === '/agente-general/sugerencias?pantalla=inicio') return { sugerencias: consultas };
    throw new Error(`Petición inesperada a ${path}`);
  });
  await act(async () => {
    render(<ProveedorAgenteGeneral><AgenteGeneralEnInicio /><button type="button">Acción fuera de Inicio</button></ProveedorAgenteGeneral>);
  });
  return within(screen.getByRole('region', { name: 'Asistente de IAxTi' }));
}

async function adelantarReloj(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

async function esperarRotacion() {
  await adelantarReloj(16_000);
}

async function avanzarUnPaso() {
  await act(async () => { await vi.advanceTimersToNextTimerAsync(); });
}

async function esperarSiguienteSugerencia(boton: HTMLElement) {
  const nombre = boton.getAttribute('aria-label');
  for (let paso = 0; paso < 120 && boton.getAttribute('aria-label') === nombre; paso++) {
    await avanzarUnPaso();
  }
}

it('empieza los diez parpadeos al terminar de escribir y borra la frase antes de cambiar de idea', async () => {
  vi.useFakeTimers();
  const caracteres = ['V', 'e\u0301', ' ', '\u{1F469}\u200D\u{1F4BB}'];
  const consulta = caracteres.join('');
  const inicio = await montarSugerenciasDeInicio([consulta, '¿Qué sigue?']);
  expect(inicio.getByRole('heading', { name: '¿Por dónde partimos?' })).toBeVisible();
  const boton = inicio.getByRole('button', { name: consulta });
  const letras = boton.querySelector(`.${estilosInicio.letrasSugerenciaInicio}`)!;
  const punto = boton.querySelector(`.${estilosInicio.puntoSugerenciaInicio}`)!;
  expect(letras).toBeEmptyDOMElement();
  for (let cantidad = 1; cantidad <= caracteres.length; cantidad++) {
    expect(punto).not.toHaveAttribute('data-visible');
    await avanzarUnPaso();
    expect(letras.textContent).toBe(caracteres.slice(0, cantidad).join(''));
    expect(boton).toHaveAccessibleName(consulta);
  }

  expect(punto).toHaveTextContent('.');
  expect(punto).not.toHaveAttribute('data-visible');
  await adelantarReloj(42);
  expect(punto).toHaveAttribute('data-visible', 'true');
  for (let parpadeo = 0; parpadeo < 10; parpadeo++) {
    await adelantarReloj(220);
    expect(punto).not.toHaveAttribute('data-visible');
    await adelantarReloj(220);
    expect(punto).toHaveAttribute('data-visible', 'true');
    expect(letras.textContent).toBe(consulta);
  }

  await avanzarUnPaso();
  expect(punto).not.toHaveAttribute('data-visible');
  for (let cantidad = caracteres.length - 1; cantidad >= 0; cantidad--) {
    await avanzarUnPaso();
    expect(letras.textContent).toBe(caracteres.slice(0, cantidad).join(''));
    expect(punto).not.toHaveAttribute('data-visible');
    expect(boton).toHaveAccessibleName(consulta);
  }

  await avanzarUnPaso();
  expect(inicio.getByRole('button', { name: '¿Qué sigue?' })).toBe(boton);
  expect(letras).toBeEmptyDOMElement();
  await avanzarUnPaso();
  expect(letras).toHaveTextContent('¿');
  expect(datos.apiFetch.mock.calls.filter((call) => call[3] === '/agente-general')).toHaveLength(0);
});

it('al pausar en el tercer parpadeo conserva los siete que faltan', async () => {
  vi.useFakeTimers();
  const inicio = await montarSugerenciasDeInicio(['Hola', 'Adiós']);
  const boton = inicio.getByRole('button', { name: 'Hola' });
  const punto = boton.querySelector(`.${estilosInicio.puntoSugerenciaInicio}`)!;
  const letras = boton.querySelector(`.${estilosInicio.letrasSugerenciaInicio}`)!;
  for (let paso = 0; paso < 5; paso++) await avanzarUnPaso();
  for (let paso = 0; paso < 5; paso++) await avanzarUnPaso();
  expect(punto).not.toHaveAttribute('data-visible');

  act(() => boton.focus());
  await esperarRotacion();
  expect(punto).toHaveAttribute('data-visible', 'true');
  act(() => screen.getByRole('button', { name: 'Acción fuera de Inicio' }).focus());
  for (let parpadeo = 0; parpadeo < 7; parpadeo++) {
    await adelantarReloj(220);
    expect(punto).not.toHaveAttribute('data-visible');
    await adelantarReloj(220);
    expect(punto).toHaveAttribute('data-visible', 'true');
  }

  await adelantarReloj(220);
  expect(punto).not.toHaveAttribute('data-visible');
  await adelantarReloj(25);
  expect(letras.textContent).toBe('Hol');
});

it('muestra una sola idea y recorre las cuatro sin reemplazar el control', async () => {
  vi.useFakeTimers();
  const inicio = await montarSugerenciasDeInicio();
  const boton = inicio.getByRole('button', { name: consultasDePrueba[0] });
  expect(inicio.queryByRole('button', { name: /^(Ver otras sugerencias|Pausar rotación)$/ })).toBeNull();

  for (const nombre of [...consultasDePrueba.slice(1), consultasDePrueba[0]]) {
    await esperarSiguienteSugerencia(boton);
    expect(inicio.getByRole('button', { name: nombre })).toBe(boton);
    for (const otra of consultasDePrueba.filter((consulta) => consulta !== nombre)) {
      expect(inicio.queryByRole('button', { name: otra })).toBeNull();
    }
  }
  expect(datos.apiFetch.mock.calls.filter((call) => call[3] === '/agente-general')).toHaveLength(0);
});

it('mantiene la idea al interactuar, escribir u ocultar la pestaña', async () => {
  vi.useFakeTimers();
  const visibilidad = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const inicio = await montarSugerenciasDeInicio();
  const exterior = screen.getByRole('button', { name: 'Acción fuera de Inicio' });
  const primera = inicio.getByRole('button', { name: consultasDePrueba[0] });
  const sugerencias = primera.parentElement!;
  const letras = primera.querySelector(`.${estilosInicio.letrasSugerenciaInicio}`);

  await avanzarUnPaso();
  expect(letras).toHaveTextContent('R');
  act(() => primera.focus());
  expect(letras).toHaveTextContent(consultasDePrueba[0]);
  await esperarRotacion();
  expect(primera).toHaveFocus();
  expect(primera).toHaveAccessibleName(consultasDePrueba[0]);
  act(() => exterior.focus());

  fireEvent.pointerEnter(sugerencias);
  await esperarRotacion();
  expect(primera).toHaveAccessibleName(consultasDePrueba[0]);
  fireEvent.pointerLeave(sugerencias);

  const campo = inicio.getByRole('textbox', { name: 'Pídele algo a IAxTi' });
  fireEvent.change(campo, { target: { value: 'Un borrador' } });
  await esperarRotacion();
  expect(primera).toHaveAccessibleName(consultasDePrueba[0]);
  fireEvent.change(campo, { target: { value: '' } });

  visibilidad.mockReturnValue(true);
  fireEvent(document, new Event('visibilitychange'));
  await esperarRotacion();
  expect(primera).toHaveAccessibleName(consultasDePrueba[0]);
  visibilidad.mockReturnValue(false);
  fireEvent(document, new Event('visibilitychange'));

  await esperarSiguienteSugerencia(primera);
  expect(primera).toHaveAccessibleName(consultasDePrueba[1]);
});

it('permite recorrer las ideas con flechas cuando se prefiere reducir el movimiento', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', vi.fn((query) => ({
    matches: query === '(prefers-reduced-motion: reduce)', addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })));
  const inicio = await montarSugerenciasDeInicio();
  const boton = inicio.getByRole('button', { name: consultasDePrueba[0] });
  await esperarRotacion();
  expect(boton).toHaveAccessibleName(consultasDePrueba[0]);
  act(() => boton.focus());
  fireEvent.keyDown(boton, { key: 'ArrowLeft' });
  expect(boton).toHaveAccessibleName(consultasDePrueba[3]);
  fireEvent.keyDown(boton, { key: 'ArrowRight' });
  expect(boton).toHaveAccessibleName(consultasDePrueba[0]);
  expect(boton).toHaveFocus();
});

it('una consulta pendiente de un diálogo cerrado no roba el foco al regresar a Inicio', async () => {
  datos.ruta = '/';
  let terminar: (dato: unknown) => void = () => {};
  datos.apiFetch.mockImplementation(async (_config, _session, _tenant, path) => path === '/agente-general'
    ? new Promise((resolve) => { terminar = resolve; })
    : { sugerencias: [] });
  const user = userEvent.setup();
  render(
    <ProveedorAgenteGeneral>
      <AgenteGeneral />
      <AgenteGeneralEnInicio />
      <button type="button">Ver puesta en marcha</button>
    </ProveedorAgenteGeneral>,
  );
  await user.keyboard('{Control>}i{/Control}');
  const dialogo = screen.getByRole('dialog', { name: 'Pídeselo a IAxTi' });
  await user.type(within(dialogo).getByRole('textbox', { name: 'Pídele algo a IAxTi' }), 'Pregunta de prueba{Enter}');
  expect(datos.apiFetch.mock.calls.filter((call) => call[3] === '/agente-general')).toHaveLength(1);
  await user.keyboard('{Escape}');
  const puesta = screen.getByRole('button', { name: 'Ver puesta en marcha' });
  await user.click(puesta);

  await act(async () => terminar({ texto: 'Respuesta demoró', pasos: [], propuesta: null }));
  expect(within(screen.getByRole('region', { name: 'Asistente de IAxTi' })).getByText('Respuesta demoró')).toBeVisible();
  expect(puesta).toHaveFocus();
});

it('agrupa accesos autorizados y abre resultados identificados por nombre o teléfono', async () => {
  datos.apiFetch.mockImplementation(async (_config, _session, _tenant, path) => path.startsWith('/search?')
    ? [
        { kind: 'mensaje', conversationId: 'ana', contactName: 'Ana Prueba', contactPhone: '111', snippet: 'Una <b>cotización</b>' },
        { kind: 'nota', conversationId: 'telefono', contactName: null, contactPhone: '+56912345678', snippet: '<b>Cotización</b> interna' },
      ]
    : { items: [] });
  const user = userEvent.setup();
  render(<PaletaComandos nav={[{ path: '/agenda', label: 'Agenda' }, { path: '/contactos', label: 'Contactos' }]} />);
  await user.keyboard('{Control>}k{/Control}');
  const caja = screen.getByRole('combobox', { name: 'Buscar pantallas, contactos o conversaciones' });
  expect(caja).toHaveFocus();
  expect(within(screen.getByRole('group', { name: 'Accesos rápidos' })).getByRole('option', { name: 'Agenda' })).toBeVisible();
  expect(screen.queryByRole('option', { name: 'Canales' })).toBeNull();
  await user.type(caja, 'Cotización');
  const ana = await screen.findByRole('option', { name: /Abrir conversación con Ana Prueba\. Una cotización/ });
  expect(ana).toBeVisible();
  const telefono = screen.getByRole('option', { name: /\+56912345678\. Nota · Cotización interna/ });
  await user.keyboard('{ArrowDown}');
  expect(telefono).toHaveAttribute('aria-selected', 'true');
  await user.keyboard('{Enter}');
  expect(datos.push).toHaveBeenCalledWith('/bandeja?conversationId=telefono');
});
