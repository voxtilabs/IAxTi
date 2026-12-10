import { CanalChip, cn, nombreCanal } from '@iaxti/ui/react';
import { AppWindow, MessageSquareText } from 'lucide-react';
import { IconoDeMarca } from '../icono-de-marca';
import styles from './bandeja.module.css';

export function CanalBandeja({ canal, soloIcono }: { canal: string; soloIcono?: boolean }) {
  const deMarca = canal === 'whatsapp' || canal === 'instagram' || canal === 'messenger';
  const Icono = canal === 'simulador' ? MessageSquareText : canal === 'webchat' ? AppWindow : null;
  if (!deMarca && !Icono) {
    return <CanalChip canal={canal} soloIcono={soloIcono} />;
  }

  const nombre = nombreCanal(canal);
  return (
    <span className={styles.canalDeBandeja} title={nombre}>
      {deMarca ? (
        <IconoDeMarca
          servicio={canal}
          className={cn(styles.iconoDeCanal, styles.iconoDeMarca, canal === 'whatsapp' && styles.iconoWhatsApp)}
        />
      ) : Icono && (
        <Icono className={styles.iconoDeCanal} size={16} strokeWidth={1.35} absoluteStrokeWidth aria-hidden="true" />
      )}
      <span className={soloIcono ? 'sr-only' : styles.nombreCanal}>{nombre}</span>
    </span>
  );
}
