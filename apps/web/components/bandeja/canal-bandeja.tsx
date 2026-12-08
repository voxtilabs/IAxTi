import { CanalChip, nombreCanal } from '@iaxti/ui/react';
import { IconoDeMarca } from '../icono-de-marca';
import styles from './bandeja.module.css';

export function CanalBandeja({ canal, soloIcono }: { canal: string; soloIcono?: boolean }) {
  if (canal !== 'whatsapp' && canal !== 'instagram' && canal !== 'messenger') {
    return <CanalChip canal={canal} soloIcono={soloIcono} />;
  }

  const nombre = nombreCanal(canal);
  return (
    <span className={styles.canal} title={nombre}>
      <IconoDeMarca servicio={canal} className={styles.iconoCanal} />
      <span className={soloIcono ? 'sr-only' : undefined}>{nombre}</span>
    </span>
  );
}
