import { cn } from '@iaxti/ui/react';

/**
 * La marca de un asistente (#1429): su primera letra en un cuadrado.
 *
 * Lleno en el azul de VoxTi cuando está atendiendo, suave cuando no: la
 * diferencia entre el que trabaja y los demás se ve sin leer. Las personas
 * usan `Avatar` (dos iniciales en azul suave); un asistente lleva UNA letra,
 * para que en la bandeja no se confunda con un cliente.
 *
 * Va con `aria-hidden`: al lado siempre está el nombre escrito.
 */
const TAMANOS = {
  chica: 'h-8 w-8 text-sm',
  normal: 'h-10 w-10 text-base',
  grande: 'h-14 w-14 text-2xl',
} as const;

export function MarcaDelAsistente({
  nombre,
  atiende,
  size = 'normal',
  className,
}: {
  nombre: string;
  atiende: boolean;
  size?: keyof typeof TAMANOS;
  className?: string;
}) {
  const letra = nombre.trim().charAt(0).toLocaleUpperCase('es-CL') || '·';
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 select-none items-center justify-center rounded-boton font-display font-semibold',
        atiende ? 'bg-action text-white' : 'border border-action-soft-br bg-action-soft text-action-text',
        TAMANOS[size],
        className,
      )}
    >
      {letra}
    </span>
  );
}
