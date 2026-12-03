/**
 * El ritmo de quien escribe (#1447): cuánto esperar antes de contestar y
 * cuándo no hace falta. Sin modelo: es gratis, igual siempre y se puede probar.
 */

const limpiar = (t: string) =>
  t.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ').trim();

const SALUDO = /^(hola+|buenas|buen[oa]s? (dia|dias|tarde|tardes|noche|noches)|alo|que tal|holi)[\s!.,¡]*$/;
/** Termina como quien todavía no termina. */
const A_MEDIAS = /(,|\.\.\.|…|:|\b(y|e|o|pero|porque|que|para|con|de|ademas|entonces|es que|te cuento|le cuento))$/;

export interface EsperasMs {
  /** Lo normal. */
  base: number;
  /** Lo que más se puede esperar por un mensaje. */
  tope: number;
}

/**
 * Cuánto esperar por SI viene otro mensaje. Cada mensaje encola lo suyo y el
 * que corre se salta si llegó otro después (#1223), así que esto es silencio
 * desde el ÚLTIMO mensaje: escribir de nuevo reinicia la espera sola.
 */
export function esperaParaTerminar(texto: string | null | undefined, tipo: string | undefined, { base, tope }: EsperasMs): number {
  const t = limpiar(texto ?? '');
  // Una foto o un audio casi siempre traen una explicación detrás.
  if (tipo && tipo !== 'texto') return Math.min(tope, base * 2);
  if (!t || SALUDO.test(t) || A_MEDIAS.test(t)) return Math.min(tope, base * 2);
  // Una pregunta terminada ya dijo lo que quería.
  if (/\?$/.test(t) && t.length > 12) return Math.min(tope, Math.round(base * 0.75));
  return Math.min(tope, base);
}

const CORTESIA =
  /^((muchas |mil )?gracias( a (ti|usted))?|ok+(ey)?|oka?y?|vale|dale|listo|perfecto|genial|buenisimo|entendido|ya( gracias)?|de nada|igualmente|un momento|dame un (minuto|momento|segundo)|deme un (minuto|momento|segundo)|ya va|espera(me)?|espereme|despues (le|te) (aviso|escribo)|lo (reviso|veo|pienso) y (le|te) aviso|chao+|adios|buenas noches|que este bien)([\s!.,¡]|\p{Extended_Pictographic}|️)*$/u;
const SOLO_EMOJI = /^(\p{Extended_Pictographic}|️|‍|[\u{1F3FB}-\u{1F3FF}]|\s)+$/u;

/**
 * ¿Este mensaje cierra y no pide respuesta?
 *
 * Solo si lo último que se le dijo NO era una pregunta: «ya» después de
 * «¿quiere partir?» es un sí, y callarse ahí sería perder al cliente.
 */
export function noPideRespuesta(entrante: string | null | undefined, ultimoNuestro: string | null | undefined): boolean {
  if (!ultimoNuestro || ultimoNuestro.includes('?')) return false;
  const t = limpiar(entrante ?? '');
  return t !== '' && (CORTESIA.test(t) || SOLO_EMOJI.test(t));
}

const ABRE_SIN_PREGUNTAR =
  /^((hola+|buenas|buen[oa]s? (dia|dias|tarde|tardes|noche|noches)|alo|que tal|holi|como (esta|estas|estan))[\s!?.,¡¿]*)*((¿?\s*(me )?(puedo|podria|puede|podrian|pueden|quiero|quisiera|me gustaria|necesito|deseo)?\s*(obtener|tener|recibir|saber|pedir|dar|darme|solicitar)?\s*(mas )?(info|informacion)( (sobre|de|acerca de) (esto|el anuncio|ustedes|iaxti))?\s*(por favor|porfa)?)[\s?!.]*)?$/;

/**
 * ¿La persona abrió la conversación sin preguntar nada concreto? (#1452)
 *
 * Un saludo, o el «¿Puedo obtener más información sobre esto?» que el anuncio
 * escribe solo. Ante la duda, NO: contesta la IA, como siempre.
 */
export function abreSinPreguntar(mensajes: Array<string | null | undefined>): boolean {
  return (
    mensajes.length > 0 &&
    mensajes.every((m) => {
      const t = limpiar(m ?? '');
      return t !== '' && t.length <= 120 && ABRE_SIN_PREGUNTAR.test(t);
    })
  );
}
