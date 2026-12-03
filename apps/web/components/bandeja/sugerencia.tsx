'use client';

import { useState, type ReactNode } from 'react';
import { Bot, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Button, Formulario, IconoChevronAbajo, Input, cn } from '@iaxti/ui/react';
import type { SugerenciaDto } from '../../lib/api';

/** Qué se hace con una sugerencia. Vive acá y no en `chat`, que la usa: al
 *  revés sería un ciclo. */
export type OnSugerencia = (
  accion: 'send' | 'dismiss' | 'feedback' | 'accion',
  extra?: Record<string, unknown>,
) => Promise<void>;

/**
 * La sugerencia del asistente, sin tapar el chat (#1443).
 *
 * Cerrada es una línea, con lo que propone (#1452). «Enviar» aparece recién
 * con el texto entero a la vista: no se puede mandar algo que no se leyó.
 * Abierta tiene su propio scroll y nunca pasa del 40 % de la pantalla.
 *
 * `apoyoBreve` queda a la vista al abrir, que es cuando se decide (#717): no es
 * lo mismo firmar algo consultado que algo dicho de memoria.
 */
export function Sugerencia({
  sugerencia,
  apoyoBreve,
  apoyo,
  onSugerencia,
  onEditar,
  onCrearOportunidad,
}: {
  sugerencia: SugerenciaDto;
  apoyoBreve: string | null;
  apoyo: ReactNode;
  onSugerencia: OnSugerencia;
  onEditar: (texto: string) => void;
  onCrearOportunidad: () => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const [noSirvio, setNoSirvio] = useState(false);
  const [motivo, setMotivo] = useState('');
  // Sin texto no hay nada que enviar (#1030): el asistente ya respondió solo y
  // lo único pendiente es la acción.
  const conTexto = sugerencia.text.trim() !== '';
  const rotulo = !conTexto
    ? 'El asistente respondió solo — esto quedó esperando tu visto bueno'
    : ['Sugerencia', sugerencia.confidence !== null ? `${Math.round(sugerencia.confidence * 100)} %` : null, apoyoBreve]
        .filter(Boolean)
        .join(' · ');

  const enUnaLinea = conTexto ? sugerencia.text.replace(/\s+/g, ' ') : (sugerencia.accionEnPalabras ?? rotulo);

  return (
    <section
      aria-label="Sugerencia del asistente"
      className="mx-4 mb-2 flex shrink-0 flex-col rounded-campo border border-action-soft-br bg-action-soft"
    >
      {/* Cerrada es UNA línea: la conversación es lo que se está mirando. */}
      <div className="flex items-center">
        <button
          type="button"
          aria-expanded={abierta}
          aria-label={abierta ? 'Cerrar la sugerencia' : 'Ver la sugerencia'}
          onClick={() => setAbierta((v) => !v)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-campo px-3 text-left sm:min-h-9"
        >
          <Bot className="size-4 shrink-0 text-action-text" strokeWidth={1.5} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-sm text-ink">
            {abierta ? <span className="text-muted">{rotulo}</span> : enUnaLinea}
          </span>
          <IconoChevronAbajo className={cn('size-4 shrink-0 text-muted', !abierta && 'rotate-180')} />
        </button>
        <Button variant="fantasma" size="icono" aria-label="Descartar" onClick={() => void onSugerencia('dismiss')}>
          <X className="size-4" strokeWidth={1.5} aria-hidden />
        </Button>
      </div>

      {abierta && (
        <div className="flex max-h-[40vh] flex-col gap-2 overflow-y-auto px-3 pb-2">
          {conTexto && <p className="whitespace-pre-wrap text-sm text-ink">{sugerencia.text}</p>}

          {/* La acción que el asistente dejó propuesta (#1000). Dice «propone»,
              nunca «hizo»: hasta que alguien aprieta, no pasó nada. */}
          {sugerencia.accionEnPalabras && (
            <div className="flex flex-wrap items-center gap-2 rounded-campo border border-line bg-raised px-2 py-1">
              <p className="min-w-0 flex-1 basis-40 text-sm text-ink">
                <span className="text-muted">Propone: </span>
                {sugerencia.accionEnPalabras}
              </p>
              <Button variant="soft" size="chico" data-testid="confirmar-accion" onClick={() => void onSugerencia('accion')}>
                Confirmar
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1">
            {conTexto && (
              <>
                <Button
                  size="chico"
                  aria-label="Enviar sugerencia"
                  data-testid="enviar-sugerencia"
                  onClick={() => void onSugerencia('send')}
                >
                  Enviar
                </Button>
                <Button variant="fantasma" size="chico" onClick={() => onEditar(sugerencia.text)}>
                  Editar
                </Button>
              </>
            )}
            <span className="ml-auto flex items-center">
              <Button
                variant="fantasma"
                size="icono"
                aria-label="La sugerencia sirvió"
                onClick={() => void onSugerencia('feedback', { feedback: 'up' })}
              >
                <ThumbsUp className="size-4" aria-hidden />
              </Button>
              <Button
                variant="fantasma"
                size="icono"
                aria-label="La sugerencia no sirvió"
                onClick={() => setNoSirvio((v) => !v)}
              >
                <ThumbsDown className="size-4" aria-hidden />
              </Button>
            </span>
          </div>
          {apoyo}
          {sugerencia.suggestDeal && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-action-text">
              Parece que quiere cotizar
              <Button variant="soft" size="chico" onClick={onCrearOportunidad}>
                Crear la oportunidad
              </Button>
            </p>
          )}
          {noSirvio && (
            <Formulario
              className="mt-2 flex gap-2"
              onSubmit={() =>
                void onSugerencia('feedback', { feedback: 'down', reason: motivo.trim() || undefined }).then(() => {
                  setNoSirvio(false);
                  setMotivo('');
                })
              }
            >
              <Input
                aria-label="Qué estuvo mal"
                placeholder="¿Qué estuvo mal? (opcional)"
                className="h-9 text-sm"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
              <Button type="submit" variant="secundario" size="chico">
                Enviar
              </Button>
            </Formulario>
          )}
        </div>
      )}
    </section>
  );
}
