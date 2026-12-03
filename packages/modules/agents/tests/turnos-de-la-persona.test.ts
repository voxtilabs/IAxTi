import { describe, expect, it } from 'vitest';
import { abreSinPreguntar, esperaParaTerminar, noPideRespuesta } from '../domain/turnos-de-la-persona';

const E = { base: 12_000, tope: 30_000 };
const espera = (t: string | null, tipo = 'texto') => esperaParaTerminar(t, tipo, E);

describe('cuánto esperar (#1447)', () => {
  it('más si saluda, si va a medias o si manda una foto o un audio', () => {
    for (const t of ['Hola', 'Buenas tardes!', 'mire, le cuento', 'tengo una peluquería y', 'quería saber...', '']) expect(espera(t), t).toBe(24_000);
    expect(espera(null, 'imagen')).toBe(24_000);
    expect(espera('una nota', 'audio')).toBe(24_000);
  });
  it('menos con una pregunta terminada, y lo normal en el resto', () => {
    expect(espera('¿cuánto sale el plan?')).toBe(9_000);
    expect(espera('Tengo una peluquería en Ñuñoa')).toBe(12_000);
    // «??» no es una pregunta terminada: es impaciencia sin contenido.
    expect(espera('??')).toBe(12_000);
  });
  it('nunca pasa del tope', () => {
    expect(esperaParaTerminar('hola', 'texto', { base: 40_000, tope: 30_000 })).toBe(30_000);
  });
});

describe('cuándo no hace falta contestar', () => {
  const AFIRMA = 'Le aviso a Lino para que le escriba por aquí.';
  it('una cortesía o un emoji después de una afirmación', () => {
    for (const t of ['Gracias!', 'muchas gracias 🙏', 'ok', 'Ya', 'dale', '👍', 'dame un minuto', 'Ya va', 'lo veo y le aviso', 'Buenas noches']) expect(noPideRespuesta(t, AFIRMA), t).toBe(true);
  });
  it('después de una pregunta, «ya» y «ok» SON la respuesta', () => {
    for (const t of ['ya', 'ok', 'dale', '👍']) expect(noPideRespuesta(t, '¿Le gustaría partir?'), t).toBe(false);
  });
  it('cualquier cosa con contenido se contesta', () => {
    for (const t of ['ok pero cuánto sale', 'gracias, y tienen hora mañana?', 'ya no quiero', 'si', 'no', '??', 'ok necesito hablar con alguien']) expect(noPideRespuesta(t, AFIRMA), t).toBe(false);
  });
  it('si todavía no le hemos dicho nada, se contesta', () => {
    expect(noPideRespuesta('buenas noches', null)).toBe(false);
  });
});

describe('abrir sin preguntar nada concreto (#1452)', () => {
  it('saludos y el texto que escribe el anuncio', () => {
    for (const t of ['Hola. ¿Puedo obtener más información sobre esto?', 'Hola', 'Buenas tardes!', 'hola buenas noches', 'Más información', 'info', 'Hola, quiero más información', 'Hola quisiera información por favor', 'Hola, ¿cómo está?', 'Me pueden dar información']) expect(abreSinPreguntar([t]), t).toBe(true);
    expect(abreSinPreguntar(['Hola', 'quiero información'])).toBe(true);
  });
  it('ante cualquier cosa concreta, o la duda, contesta la IA', () => {
    for (const t of ['hola cuanto sale?', 'Hola! se conecta con mi Shopify?', 'quiero hablar con una persona', 'Planes/precios?', 'si', '', '??', 'hola tengo una peluquería', 'más información de los precios', 'ok', null]) expect(abreSinPreguntar([t]), String(t)).toBe(false);
    expect(abreSinPreguntar(['Hola', 'cuánto sale'])).toBe(false);
    expect(abreSinPreguntar([])).toBe(false);
  });
  it('no se cuelga con un texto hecho para colgarlo', () => {
    const t0 = performance.now();
    abreSinPreguntar(['hola '.repeat(5000) + 'x', 'hola hola hola hola hola hola hola hola hola hola hola hola hola hola hola hola x']);
    expect(performance.now() - t0).toBeLessThan(200);
  });
});
