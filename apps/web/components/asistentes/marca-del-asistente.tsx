import { cn } from '@iaxti/ui/react';
import { trazosDelSello } from './sello';

/**
 * La marca de un asistente (#1429, #1435): su sello, con la inicial al medio.
 *
 * Lleno en el azul de VoxTi cuando está atendiendo, suave cuando no y gris
 * cuando está apagado: la diferencia se ve sin leer. Las personas usan
 * `Avatar` (dos iniciales); un asistente lleva UNA y su roseta, para que en la
 * bandeja no se confunda con un cliente.
 *
 * Va con `aria-hidden`: al lado siempre está el nombre escrito.
 */
const TAMANOS = {
  normal: { caja: 'size-14 rounded-boton', letra: 'text-base', vueltas: 4, trazo: 1.4 },
  grande: { caja: 'size-20 rounded-tarjeta', letra: 'text-2xl', vueltas: 6, trazo: 1 },
  portada: { caja: 'size-44 sm:size-52', letra: 'text-4xl', vueltas: 12, trazo: 0.5 },
} as const;

export function MarcaDelAsistente({
  id,
  nombre,
  atiende,
  apagado = false,
  size = 'normal',
  className,
}: {
  id: string;
  nombre: string;
  atiende: boolean;
  apagado?: boolean;
  size?: keyof typeof TAMANOS;
  className?: string;
}) {
  const { caja, letra, vueltas, trazo } = TAMANOS[size];
  const inicial = nombre.trim().charAt(0).toLocaleUpperCase('es-CL') || '·';
  return (
    <span
      aria-hidden
      className={cn(
        'relative flex shrink-0 select-none items-center justify-center overflow-hidden',
        atiende
          ? 'bg-action text-white'
          : apagado
            ? 'border border-line bg-rest text-muted'
            : 'border border-action-soft-br bg-action-soft text-action-text',
        caja,
        className,
      )}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" fill="none" stroke="currentColor" strokeWidth={trazo}>
        {trazosDelSello(id, vueltas).map((d, i) => (
          <path key={i} d={d} />
        ))}
      </svg>
      <span className={cn('relative font-display font-semibold', letra)}>{inicial}</span>
    </span>
  );
}
