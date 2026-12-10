'use client';

import Link from 'next/link';
import { Bot, UserRoundCheck } from 'lucide-react';
import { Button, cn } from '@iaxti/ui/react';
import styles from './chat-detalles.module.css';
import type { AnalisisDto } from '../../lib/api';

type Modo = AnalisisDto['mode'];

/**
 * El piloto automático de una conversación (#1443), el mismo en la cabecera del
 * chat y en la ficha.
 *
 * Siempre se ve y dice su estado. Antes, apagado se llamaba «Copiloto» y con
 * la IA apagada desaparecía: quien lo buscaba creía que lo habían sacado.
 *
 * Apagada hay dos casos y se arreglan distinto: esta conversación se apagó a
 * mano (se prende acá) o ningún asistente atiende (se elige en su pantalla).
 * `null` es «todavía no se sabe» o el módulo apagado: ahí no se dibuja.
 */
export function PilotoAutomatico({
  modo,
  marcaManual,
  onModo,
  testId,
  variante,
  pendiente = false,
}: {
  modo: Modo | null;
  marcaManual: AnalisisDto['marcaManual'] | undefined;
  onModo: (modo: 'assist' | 'autonomous') => Promise<void>;
  testId: string;
  variante?: 'cabecera' | 'detalles' | 'agente';
  pendiente?: boolean;
}) {
  if (modo === null) return null;

  const clase = variante === 'agente' ? styles.controlAgente : variante ? styles.modoChat : undefined;
  if (modo === 'off') {
    if (marcaManual?.mode === 'off') {
      return (
        <Button
          variant="secundario"
          size="chico"
          data-testid={testId}
          className={clase}
          disabled={pendiente}
          title="La IA está apagada en esta conversación. Toca para que vuelva a sugerir."
          onClick={() => void onModo('assist')}
        >
          <Bot className="size-3.5" aria-hidden /> IA apagada aquí
        </Button>
      );
    }
    return (
      <Link
        href="/ajustes/asistentes"
        data-testid={testId}
        title="Ningún asistente atiende a tus clientes. Elige uno en Tus asistentes."
        className={cn("inline-flex items-center gap-2 rounded-boton border border-line px-4 text-sm text-muted transition-colors hover:bg-rest", variante ? clase : "min-h-11 sm:min-h-0 sm:py-2")}
      >
        <Bot className="size-3.5" aria-hidden /> Ningún asistente atiende
      </Link>
    );
  }

  const encendido = modo === 'autonomous';
  return (
    <Button
      // Un interruptor, no la acción de la vista (Mesón): encendido se marca
      // con el suave del acento, y el azul lleno queda para Enviar.
      variant={variante ? 'fantasma' : 'secundario'}
      className={cn(clase, !variante && encendido && 'border-action-soft-br bg-action-soft text-action-text hover:bg-action-soft')}
      disabled={pendiente}
      size="chico"
      data-testid={testId}
      aria-pressed={encendido}
      aria-label={variante !== 'agente' ? `Piloto automático ${encendido ? 'encendido' : 'apagado'}` : undefined}
      title={
        encendido
          ? 'La IA responde sola en esta conversación. Toca para retomar el control.'
          : 'La IA solo sugiere. Toca para dejarla responder sola en esta conversación.'
      }
      onClick={() => void onModo(encendido ? 'assist' : 'autonomous')}
    >
      {variante === 'agente' && encendido
        ? <UserRoundCheck className={styles.iconoAccion} aria-hidden />
        : variante !== 'detalles' && <Bot className={styles.iconoDato} aria-hidden />}
      <span>{pendiente ? 'Cambiando…' : variante === 'agente'
        ? (encendido ? 'Tomar el control' : 'Activar piloto automático')
        : variante ? 'Piloto automático'
        : `Piloto automático: ${encendido ? 'sí' : 'no'}`}</span>
      {variante === 'detalles' && <span className={styles.indicadorPiloto} aria-hidden />}
    </Button>
  );
}
