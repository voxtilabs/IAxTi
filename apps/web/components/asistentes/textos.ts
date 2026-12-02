/**
 * Las palabras con que la app habla de un asistente (#1429).
 *
 * Viven acá y no en cada pantalla porque el gestor, la página del asistente
 * y (después) la bandeja tienen que decir lo MISMO del mismo asistente: si
 * una dice «Responde solo» y otra «Autónomo», el dueño cree que son dos
 * cosas distintas.
 */

export interface AsistenteDto {
  id: string;
  name: string;
  objetivo: string | null;
  objetivoDetalle: string | null;
  defaultMode: 'assist' | 'autonomous' | 'off';
  active: boolean;
  /** El único que hoy le contesta a los clientes; lo decide el servidor con
   *  la misma regla del despacho (`quienAtiende`). */
  atiende: boolean;
}

export type Destinatario = 'cliente' | 'dueño';

export interface ObjetivoDto {
  id: string;
  titulo: string;
  destinatario: Destinatario;
}

export interface HerramientaDto {
  nombre: string;
  rotulo: string;
  escribe: boolean;
  marcada: boolean;
  disponible: boolean;
}

/** Sin objetivo, el asistente atiende clientes: así funcionaban todos antes
 *  de que existieran los objetivos (igual que `atiendeClientes`). */
export function destinatarioDe(a: Pick<AsistenteDto, 'objetivo'>, objetivos: ObjetivoDto[]): Destinatario {
  if (!a.objetivo) return 'cliente';
  return objetivos.find((o) => o.id === a.objetivo)?.destinatario ?? 'cliente';
}

export function tituloDelObjetivo(a: Pick<AsistenteDto, 'objetivo'>, objetivos: ObjetivoDto[]): string | null {
  if (!a.objetivo) return null;
  return objetivos.find((o) => o.id === a.objetivo)?.titulo ?? null;
}

export function estaApagado(a: Pick<AsistenteDto, 'active' | 'defaultMode'>): boolean {
  return !a.active || a.defaultMode === 'off';
}

/** Las mismas palabras de la tarjeta de propuesta (`agente/propuesta.tsx`). */
export function comoTrabaja(a: Pick<AsistenteDto, 'active' | 'defaultMode'>): string {
  if (estaApagado(a)) return 'Apagado';
  return a.defaultMode === 'autonomous' ? 'Responde solo' : 'Te propone y tú confirmas';
}

export function aQuienLeHabla(destinatario: Destinatario): string {
  return destinatario === 'cliente' ? 'Habla con tus clientes' : 'Te ayuda a ti';
}

export interface Estado {
  texto: string;
  rol: 'good' | 'neutral' | 'warn';
}

/**
 * Lo que de verdad pasa con este asistente. El caso que motivó todo esto es
 * el tercero: un asistente de clientes activo que NO contesta, porque atiende
 * otro. Antes la app no lo decía en ninguna parte.
 */
export function estadoDe(a: AsistenteDto, todos: AsistenteDto[], destinatario: Destinatario): Estado {
  if (a.atiende) return { texto: 'Atiende a tus clientes', rol: 'good' };
  if (estaApagado(a)) return { texto: 'Apagado', rol: 'neutral' };
  if (destinatario === 'dueño') return { texto: 'Te ayuda a ti', rol: 'neutral' };
  const quien = todos.find((x) => x.atiende);
  return { texto: quien ? `No atiende: hoy atiende ${quien.name}` : 'No atiende', rol: 'warn' };
}

/** Lo que el asistente PUEDE hacer: lo marcado que además está disponible. */
export function loQuePuede(herramientas: HerramientaDto[] | undefined): HerramientaDto[] {
  return (herramientas ?? []).filter((h) => h.marcada && h.disponible);
}

export function cuantasCosas(n: number): string {
  if (n === 0) return 'Todavía solo conversa';
  return n === 1 ? 'Puede hacer 1 cosa' : `Puede hacer ${n} cosas`;
}

/**
 * Qué les pasa a los clientes si se archiva este (#1435). El despacho toma el
 * PRIMERO prendido que atiende clientes, así que archivar al que atiende puede
 * poner a contestar a otro sin que nadie lo haya elegido: se dice con nombre.
 * La lista llega en el orden del servidor, que es el del despacho.
 */
export function loQuePasaAlArchivar(a: AsistenteDto, todos: AsistenteDto[], objetivos: ObjetivoDto[]): string {
  if (!a.atiende) return 'Sale de tu lista y deja de trabajar.';
  const sigue = todos.find((x) => x.id !== a.id && !estaApagado(x) && destinatarioDe(x, objetivos) === 'cliente');
  return sigue
    ? `Deja de atender a tus clientes y desde ahora les contesta ${sigue.name}.`
    : 'Deja de atender a tus clientes y nadie más les contesta: quedan para ti en la bandeja.';
}
