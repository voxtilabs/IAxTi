'use client';

import { useEffect, useRef, useState } from 'react';
import { Paperclip } from 'lucide-react';

/**
 * Una foto o un sticker, a la vista en el mensaje (#1446).
 *
 * La URL se firma cuando el mensaje se acerca a la pantalla: abrir una
 * conversación larga no pide una firma por cada foto que nadie va a mirar. Si
 * no se puede mostrar, queda el «Abrir» de siempre.
 */
export function ImagenDelMensaje({
  nombre,
  sticker,
  pedirUrl,
  onAbrir,
}: {
  nombre: string;
  sticker: boolean;
  pedirUrl: () => Promise<string>;
  onAbrir: () => void;
}) {
  const caja = useRef<HTMLButtonElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  // La función llega nueva en cada dibujo: fuera de las dependencias, para no
  // pedir una firma por cada mensaje que entra.
  const pedir = useRef(pedirUrl);
  pedir.current = pedirUrl;

  useEffect(() => {
    let vivo = true;
    const traer = () =>
      pedir.current().then(
        (u) => vivo && setUrl(u),
        () => vivo && setFallo(true),
      );
    if (typeof IntersectionObserver === 'undefined' || !caja.current) {
      void traer();
      return () => {
        vivo = false;
      };
    }
    const observador = new IntersectionObserver(
      (entradas) => {
        if (!entradas.some((e) => e.isIntersecting)) return;
        observador.disconnect();
        void traer();
      },
      { rootMargin: '200px' },
    );
    observador.observe(caja.current);
    return () => {
      vivo = false;
      observador.disconnect();
    };
  }, []);

  if (fallo) {
    return (
      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-2 rounded-campo border border-line bg-rest px-3 text-left text-sm text-body hover:bg-raised"
        onClick={onAbrir}
      >
        <Paperclip aria-hidden className="size-4 shrink-0" />
        <span className="truncate">{nombre}</span>
        <span className="ml-auto shrink-0 text-rotulo text-muted">Abrir</span>
      </button>
    );
  }
  return (
    <button
      ref={caja}
      type="button"
      aria-label={sticker ? 'Abrir el sticker' : `Abrir la foto ${nombre}`}
      onClick={onAbrir}
      // El alto va puesto desde antes: si no, la foto empuja la conversación.
      className={sticker ? 'block size-36' : 'block h-56 w-64 max-w-full overflow-hidden rounded-campo bg-rest'}
    >
      {url && (
        <img
          src={url}
          alt={sticker ? 'Sticker' : nombre}
          className={sticker ? 'size-full object-contain' : 'size-full object-cover'}
          onError={() => setFallo(true)}
        />
      )}
    </button>
  );
}
