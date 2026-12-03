/**
 * Cómo se MUESTRA un adjunto que ya llegó. No es qué se puede mandar: eso lo
 * dice la tabla del módulo `channels` (#560) y se pide a la API.
 *
 * WhatsApp manda los stickers en WebP —las fotos, no— y los GIF como video.
 */
export type ClaseDeLlegada = 'sticker' | 'foto' | 'audio' | 'video' | 'archivo';

export function claseDeLlegada(contentType: string | undefined): ClaseDeLlegada {
  const tipo = (contentType ?? '').split(';')[0].trim().toLowerCase();
  if (tipo === 'image/webp') return 'sticker';
  if (tipo.startsWith('image/')) return 'foto';
  if (tipo.startsWith('audio/')) return 'audio';
  if (tipo.startsWith('video/')) return 'video';
  return 'archivo';
}
