import { useEffect, useState } from 'react';

/**
 * La hora de ahora, que se renueva sola (#1458).
 *
 * «Hace 2 min» calculado una vez en el render se queda en 2 min para siempre
 * si no llega nada que vuelva a dibujar la pantalla. Cada `cadaMs` se vuelve a
 * leer el reloj; con la pestaña oculta no hace falta, y al volver se refresca.
 */
export function useAhora(cadaMs = 60_000): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const tic = () => setAhora(Date.now());
    const id = window.setInterval(tic, cadaMs);
    document.addEventListener('visibilitychange', tic);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tic);
    };
  }, [cadaMs]);
  return ahora;
}
