'use client';

import { useCallback, useEffect, useState } from 'react';

const CLAVE = 'iaxti-bandeja-ficha';

/**
 * Si la ficha se ve en escritorio (#1443). Parte oculta, y lo que la persona
 * elige se recuerda en SU navegador: es comodidad, no configuración del
 * negocio. Sin almacenamiento, queda oculta y funciona igual.
 */
export function useFichaVisible(): [boolean, () => void] {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try {
      setVisible(window.localStorage.getItem(CLAVE) === '1');
    } catch {
      // Sin almacenamiento: oculta.
    }
  }, []);
  const alternar = useCallback(() => {
    setVisible((v) => {
      try {
        window.localStorage.setItem(CLAVE, v ? '0' : '1');
      } catch {
        // No se recuerda, pero cambia.
      }
      return !v;
    });
  }, []);
  return [visible, alternar];
}
