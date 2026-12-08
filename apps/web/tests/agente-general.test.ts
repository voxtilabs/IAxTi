import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * IAxTi presente en toda la app (#493, ADR-0025).
 *
 * El popup no es una pantalla más: es la vía de configuración. Por eso vive
 * en la barra del shell y no en una ruta suya — configurar conversando solo
 * sirve si está donde estás.
 */
/**
 * La fuente del Agente General, LOS TRES archivos (#1129).
 *
 * Era uno solo de 505 líneas. Al incrustar la conversación en «Tu asistente»
 * se partió en tres —el popup, el hilo y la UI— y estas nueve guardas se
 * pusieron rojas de golpe. Tenían razón: lo que vigilan —que lo irreversible
 * se apruebe, que al servidor no le viajen los pasos, que cambiar de negocio
 * corte el hilo— sigue siendo verdad y sigue teniendo que estarlo, solo que
 * ahora vive en otro archivo.
 *
 * Se concatenan en vez de apuntar cada aserción a su archivo a propósito: lo
 * que importa es que el invariante exista en el Agente General, no en cuál de
 * sus piezas. Partirlo otra vez no debería volver a poner nueve pruebas en
 * rojo por mudanza.
 */
const AGENTE = [
  'agente-general.tsx',
  join('agente', 'estado.tsx'),
  join('agente', 'conversacion.tsx'),
  // La tarjeta de la propuesta vive aparte desde #1388.
  join('agente', 'propuesta.tsx'),
]
  .map((f) => readFileSync(join(__dirname, '..', 'components', f), 'utf8'))
  .join('\n');
const SHELL = readFileSync(join(__dirname, '..', 'components', 'app-shell.tsx'), 'utf8');

describe('está presente en toda la app', () => {
  it('vive en la barra del shell, no en una pantalla', () => {
    expect(SHELL).toContain('<AgenteGeneral soloDisparador />');
    expect(SHELL.match(/<AgenteGeneral soloDialogo\s*\/>/g)).toHaveLength(1);
    expect(SHELL).toContain('<ProveedorAgente>');
  });

  it('va antes de buscar: pedir es lo que se hace más seguido', () => {
    // Desde Mesón (#1346) se dibujan en dos lugares —la barra lateral en
    // escritorio, la cabecera en el celular— y en los dos va primero pedir.
    const pedir = [...SHELL.matchAll(/<AgenteGeneral\b[^>]*\bsoloDisparador\b/g)].map((m) => m.index!);
    const buscar = [...SHELL.matchAll(/<PaletaComandos\b/g)].map((m) => m.index!);
    expect(pedir.length).toBe(buscar.length);
    pedir.forEach((i, n) => expect(i).toBeLessThan(buscar[n]));
  });

  it('se abre con un atajo desde cualquier pantalla', () => {
    expect(AGENTE).toContain("aria-keyshortcuts=\"Control+i Meta+i\"");
    expect(AGENTE).toMatch(/e\.key\.toLowerCase\(\) === 'i'/);
  });
});

describe('los componentes son los de siempre, no unos nuevos', () => {
  it('la conversación son los AI Elements del AI SDK', () => {
    // Traerlos hechos evita el clásico: el auto-scroll que se pega cuando
    // el usuario está leyendo más arriba.
    for (const c of ['Conversation', 'ConversationContent', 'ConversationScrollButton', 'Message', 'MessageContent', 'Loader']) {
      expect(AGENTE, c).toContain(c);
    }
  });

  it('el popup es el Dialog de shadcn que ya usa la paleta', () => {
    expect(AGENTE).toContain('DialogContent');
  });
});

describe('lo irreversible se aprueba, no se ejecuta solo', () => {
  it('la propuesta se muestra con sus datos', () => {
    expect(AGENTE).toContain('propuesta.argumentos');
    expect(AGENTE).toContain('Necesito tu visto bueno');
  });

  it('aplicar pasa por su propia puerta', () => {
    expect(AGENTE).toContain("'/agente-general/aplicar'");
  });

  it('descartar no llama a nada', () => {
    const i = AGENTE.indexOf('if (!aplicar)');
    expect(i).toBeGreaterThan(0);
    expect(AGENTE.slice(i, i + 200)).toContain("resuelta: 'descartada'");
  });

  it('resuelta, la propuesta queda como registro y sin botones', () => {
    expect(AGENTE).toContain('{!resuelta && (');
  });
});

describe('el hilo', () => {
  it('al servidor solo van los turnos, no los pasos', () => {
    // Devolverle al modelo lo que él mismo generó es pagar tokens de más.
    expect(AGENTE).toContain('mios.map(({ role, content }) => ({ role, content }))');
  });

  it('cambiar de negocio corta la conversación', () => {
    // Seguirla con otro negocio sería configurarlo con el contexto ajeno.
    expect(AGENTE).toContain("window.addEventListener('iaxti-tenant-changed', cambio)");
  });

  it('una respuesta cortada se dice', () => {
    expect(AGENTE).toContain('r.truncada');
  });
});

/**
 * Varios asistentes por negocio (#494).
 *
 * Tres pantallas tomaban `agentes[0]`: el modo autónomo, las evaluaciones y
 * el logro del objetivo. Quien tenía dos configuraba siempre el primero
 * creyendo que configuraba el que estaba mirando — y el modo autónomo es el
 * ajuste donde equivocarse se nota en la cara de un cliente.
 */
const SELECTOR = readFileSync(join(__dirname, '..', 'components', 'selector-de-asistente.tsx'), 'utf8');
const MODO = readFileSync(join(__dirname, '..', 'components', 'modo-autonomo.tsx'), 'utf8');
const EVALS = readFileSync(join(__dirname, '..', 'components', 'evaluaciones.tsx'), 'utf8');
const LOGRO_MULTI = readFileSync(join(__dirname, '..', 'components', 'logro-del-objetivo.tsx'), 'utf8');

describe('varios asistentes', () => {
  it('ninguna pantalla toma el primero de la lista', () => {
    for (const [nombre, fuente] of [['modo', MODO], ['evals', EVALS], ['logro', LOGRO_MULTI]] as const) {
      expect(fuente, nombre).not.toContain('agentes[0]');
      expect(fuente, nombre).not.toContain('lista[0]');
      expect(fuente, nombre).toContain('useAsistenteElegido');
    }
  });

  it('con UNO solo el selector no se dibuja', () => {
    // Un desplegable de una opción es ruido, y ocupa el lugar donde debería
    // estar el nombre.
    expect(SELECTOR).toContain('asistentes.length < 2) return null');
  });

  it('recargar no te devuelve al primero', () => {
    // Guardar el modo autónomo y volver al asistente de arriba sería el
    // mismo bug con otro disfraz.
    expect(SELECTOR).toContain('lista.some((a) => a.id === actual)');
  });

  it('el Agente General sabe que puede crear varios, y de dónde saca los objetivos', () => {
    // Un objetivo inventado deja al asistente sin herramientas: nace y no
    // sirve para nada.
    const AG = readFileSync(
      join(__dirname, '..', '..', '..', 'packages', 'modules', 'agents', 'application', 'agente-general.ts'),
      'utf8',
    );
    // Los consulta él con la herramienta y elige de ahí. La redacción vieja
    // —«pide la lista de objetivos»— el modelo la leía como «pídesela a la
    // dueña», y respondía con un cuestionario (#1389).
    expect(AG).toContain('Los objetivos posibles los consultas TÚ con buscar_herramienta');
    expect(AG).toContain('No se los pidas a la persona');
    expect(AG).toContain('Si inventas un objetivo');
    expect(AG).toContain('No pidas el');
  });
});
