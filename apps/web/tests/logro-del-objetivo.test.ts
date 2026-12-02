import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Si el asistente está logrando su objetivo (#460).
 *
 * `GET /agents/:id/objetivo` existe desde #319 y no la llamaba nadie. Cada
 * conversación deja un intento con su desenlace y su ATRIBUCIÓN —lo logró
 * él, ayudó, o lo terminó una persona—, y todo eso se medía sin que nadie
 * pudiera verlo.
 */
const LOGRO = readFileSync(join(__dirname, '..', 'components', 'logro-del-objetivo.tsx'), 'utf8');
// Los paneles de configuración se mudaron a `/ajustes/ia/detalle` (#1135) y
// después, los de CADA asistente, a su propia página (#1429). Lo que estas
// guardas vigilan —el ORDEN en que se leen, y que vivan donde se cambia el
// asistente— sigue valiendo igual; lo que cambió es en qué archivo.
const PAGINA = readFileSync(
  join(__dirname, '..', 'components', 'asistentes', 'ficha-del-asistente.tsx'),
  'utf8',
);

describe('logro del objetivo', () => {
  it('llama a la ruta que ya medía, del asistente ELEGIDO', () => {
    // Era `agentes[0]`: el que vende y el que responde números no se miden
    // con la misma vara, y mostrar la tasa de uno bajo el nombre del otro es
    // peor que no mostrarla (#494).
    expect(LOGRO).toContain('`/agents/${agente.id}/objetivo`');
    expect(LOGRO).toContain('useAsistenteElegido');
  });

  it('va antes de «¿mejoró o empeoró?»', () => {
    // Primero si sirve para lo suyo; después si la última configuración lo
    // hizo mejor o peor.
    // Los dos índices, comprobados antes de compararlos (#838): `indexOf` da
    // -1 cuando no encuentra y -1 es menor que cualquier índice válido, así
    // que borrar `<LogroDelObjetivo />` de la página dejaba esto verde. Las
    // otras cuatro pruebas de este archivo leen el COMPONENTE, que seguiría
    // existiendo huérfano — y éste es el archivo que vino a cerrar justo eso:
    // «`GET /agents/:id/objetivo` existe desde #319 y no la llamaba nadie».
    const iLogro = PAGINA.indexOf('<LogroDelObjetivo />');
    const iEvaluaciones = PAGINA.indexOf('<Evaluaciones />');
    expect(iLogro, '`<LogroDelObjetivo />` no está en la página del asistente').toBeGreaterThan(-1);
    expect(iEvaluaciones, '`<Evaluaciones />` no está en la página del asistente').toBeGreaterThan(-1);
    expect(iLogro).toBeLessThan(iEvaluaciones);
  });

  it('sin conversaciones terminadas no muestra un 0%', () => {
    // "Todavía no se sabe" y "le va pésimo" se ven igual si se redondea.
    expect(LOGRO).toContain('tasa.cerrados === 0');
    expect(LOGRO).toContain('Todavía ninguna terminó');
  });

  it('muestra las DOS tasas, no una', () => {
    // «45% él, 72% con ayuda» dice que sirve pero no solo; «70% y 71%»
    // dice que el equipo casi no está interviniendo.
    expect(LOGRO).toContain('tasa.tasaDelAgente');
    expect(LOGRO).toContain('tasa.tasaConAsistencia');
  });

  it('sin objetivo medido, la sección no aparece', () => {
    expect(LOGRO).toContain('tasa.objetivo === null) return null');
  });
});
