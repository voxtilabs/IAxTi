const ARCHIVOS = {
  whatsapp: '/marca/integraciones/whatsapp.svg',
  instagram: '/marca/integraciones/instagram.png',
  messenger: '/marca/integraciones/messenger.svg',
  'google-calendar': '/marca/integraciones/google-calendar.svg',
} as const;

export type ServicioDeMarca = keyof typeof ARCHIVOS;

export function IconoDeMarca({ servicio, className }: { servicio: ServicioDeMarca; className?: string }) {
  // Los archivos de marca se sirven localmente y se muestran junto a su etiqueta.
  return <img src={ARCHIVOS[servicio]} alt="" aria-hidden="true" width={20} height={20} className={className} />;
}
