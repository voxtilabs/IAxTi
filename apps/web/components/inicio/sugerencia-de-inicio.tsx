'use client';

import { useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@iaxti/ui/react';
import estilos from './portada-conversacional.module.css';

const MOVIMIENTO_REDUCIDO = '(prefers-reduced-motion: reduce)';
const MEDIO_PARPADEO = 220;
const PARPADEOS = 10;
const segmentador = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('es', { granularity: 'grapheme' }) : null;

const titulos = new Map([
  ['Creame un asistente que conteste mis mensajes', 'Créame un asistente que conteste mis mensajes'],
  ['Dejame el CRM listo para mi rubro', 'Déjame el CRM listo para mi rubro'],
]);

interface Cuadro {
  letras: number;
  punto: boolean;
  duracion: number;
}

function cuadrosDeUnaFrase(longitud: number): Cuadro[] {
  const escribir = Array.from({ length: longitud + 1 }, (_, letras) => ({ letras, punto: false, duracion: 42 }));
  const punto = { letras: longitud, punto: true, duracion: MEDIO_PARPADEO };
  const parpadear = Array.from({ length: PARPADEOS }, () => [{ ...punto, punto: false }, punto]).flat();
  const borrar = Array.from({ length: longitud + 1 }, (_, indice) => ({
    letras: longitud - indice, punto: false, duracion: indice === longitud ? 160 : 25,
  }));
  return [...escribir, punto, ...parpadear, ...borrar];
}

/** El texto animado es visual. El botón siempre anuncia y envía la sugerencia completa. */
export function SugerenciaDeInicio({ sugerencias, pausa, onElegir }: {
  sugerencias: string[];
  pausa: boolean;
  onElegir: (pregunta: string) => void;
}) {
  const frases = useMemo(() => sugerencias.map((pregunta) => {
    const titulo = titulos.get(pregunta) ?? pregunta;
    const cuerpo = titulo.endsWith('.') ? titulo.slice(0, -1) : titulo;
    const caracteres = segmentador
      ? Array.from(segmentador.segment(cuerpo), ({ segment }) => segment)
      : Array.from(cuerpo);
    const cierre = /[?!…]$/.test(cuerpo) ? '\u202f.' : '.';
    return { pregunta, titulo, cuerpo, caracteres, cierre, cuadros: cuadrosDeUnaFrase(caracteres.length) };
  }), [sugerencias]);

  const [posicion, setPosicion] = useState({ frase: 0, cuadro: 0 });
  const [punteroDentro, setPunteroDentro] = useState(false);
  const [anuncio, setAnuncio] = useState('');
  const [animacionPermitida, setAnimacionPermitida] = useState(false);
  const indice = posicion.frase % frases.length;
  const frase = frases[indice];
  const cuadro = frase?.cuadros[posicion.cuadro] ?? frase?.cuadros[0];
  const animando = animacionPermitida && frases.length > 1 && !pausa && !punteroDentro;

  useEffect(() => {
    const preferencia = window.matchMedia?.(MOVIMIENTO_REDUCIDO);
    const actualizar = () => setAnimacionPermitida(!document.hidden && !preferencia?.matches);
    actualizar();
    preferencia?.addEventListener('change', actualizar);
    document.addEventListener('visibilitychange', actualizar);
    return () => {
      preferencia?.removeEventListener('change', actualizar);
      document.removeEventListener('visibilitychange', actualizar);
    };
  }, []);

  useEffect(() => {
    if (!animando || !frase || !cuadro) return;
    const reloj = window.setTimeout(() => {
      setPosicion(posicion.cuadro + 1 < frase.cuadros.length
        ? { frase: indice, cuadro: posicion.cuadro + 1 }
        : { frase: (indice + 1) % frases.length, cuadro: 0 });
    }, cuadro.duracion);
    return () => window.clearTimeout(reloj);
  }, [animando, cuadro, frase, frases.length, indice, posicion.cuadro]);

  if (!frase || !cuadro) return null;
  const letras = animando ? cuadro.letras : frase.caracteres.length;

  return (
    <div className={estilos.sugerencias} onPointerEnter={() => setPunteroDentro(true)} onPointerLeave={() => setPunteroDentro(false)}>
      <Button
        variant="fantasma"
        size="chico"
        className={estilos.sugerencia}
        aria-label={frase.titulo}
        aria-keyshortcuts={frases.length > 1 ? 'ArrowLeft ArrowRight' : undefined}
        onBlur={() => setAnuncio('')}
        onKeyDown={(evento) => {
          if (frases.length < 2 || (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight')) return;
          evento.preventDefault();
          const siguiente = (indice + frases.length + (evento.key === 'ArrowRight' ? 1 : -1)) % frases.length;
          setPosicion({ frase: siguiente, cuadro: 0 });
          setAnuncio(frases[siguiente].titulo);
        }}
        onClick={() => onElegir(frase.pregunta)}
      >
        <Sparkles aria-hidden="true" className="iaxti-asistente-destello" />
        <span aria-hidden="true" className={estilos.textoSugerencia}>
          {frases.map((opcion) => (
            <span key={opcion.pregunta} className={estilos.reservaSugerencia}>{opcion.cuerpo}{opcion.cierre}</span>
          ))}
          <span>
            {frase.caracteres.slice(0, letras).join('')}
            <span className={estilos.reservaSugerencia}>{frase.caracteres.slice(letras).join('')}</span>
            <span className={estilos.puntoSugerencia} data-visible={!animando || cuadro.punto || undefined}>{frase.cierre}</span>
          </span>
        </span>
      </Button>
      <span className="sr-only" aria-live="polite" aria-atomic="true">{anuncio}</span>
    </div>
  );
}
