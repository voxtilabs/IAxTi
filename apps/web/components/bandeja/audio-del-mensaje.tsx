'use client';

import { useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { Button } from '@iaxti/ui/react';

/**
 * Un audio que se escucha, o un video que se ve, en el mensaje (#1444, #1446).
 * Los GIF de WhatsApp llegan como video MP4.
 *
 * Con el reproductor del navegador y sin librería: trae pausa, avance y
 * teclado, y cada uno lo conoce. La URL se firma al tocar —una conversación
 * con treinta audios no pide treinta firmas— y dura 15 minutos: si venció, se
 * pide otra UNA vez antes de darse por vencido.
 *
 * Los audios de WhatsApp son OGG/Opus y hay navegadores que no lo tocan: ahí
 * se dice y se ofrece abrirlo aparte, que es como era antes.
 */
export function AudioDelMensaje({
  nombre,
  video = false,
  pedirUrl,
  onAbrirAparte,
}: {
  nombre: string;
  video?: boolean;
  pedirUrl: () => Promise<string>;
  onAbrirAparte: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const reintentado = useRef(false);

  const cargar = async () => {
    setCargando(true);
    setFallo(false);
    try {
      setUrl(await pedirUrl());
    } catch {
      setUrl(null);
      setFallo(true);
    } finally {
      setCargando(false);
    }
  };

  if (fallo) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-body">
        <p>No pudimos reproducir este {video ? 'video' : 'audio'} aquí.</p>
        <Button variant="secundario" size="chico" onClick={onAbrirAparte}>
          Abrirlo aparte
        </Button>
        <Button
          variant="fantasma"
          size="chico"
          onClick={() => {
            reintentado.current = false;
            void cargar();
          }}
        >
          Reintentar
        </Button>
      </div>
    );
  }
  if (!url) {
    return (
      <Button variant="secundario" size="chico" disabled={cargando} aria-label={`${video ? 'Ver' : 'Escuchar'} ${nombre}`} onClick={() => void cargar()}>
        <Play className="size-4" strokeWidth={1.5} aria-hidden /> {cargando ? 'Cargando' : video ? 'Ver el video' : 'Escuchar'}
      </Button>
    );
  }
  const Medio = video ? 'video' : 'audio';
  return (
    // La transcripción, si la hay, va escrita debajo del mensaje.
    <Medio
      key={url}
      controls
      autoPlay
      src={url}
      aria-label={nombre}
      className={video ? 'max-h-72 w-64 max-w-full rounded-campo' : 'h-11 w-64 max-w-full'}
      onPlaying={() => {
        reintentado.current = false;
      }}
      onError={() => {
        if (reintentado.current) {
          setUrl(null);
          setFallo(true);
          return;
        }
        reintentado.current = true;
        void cargar();
      }}
    />
  );
}
