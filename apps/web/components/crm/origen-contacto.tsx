import { nombreCanal } from '@iaxti/ui/react';
import { IconoDeMarca } from '../icono-de-marca';
import estilos from './contactos.module.css';

export function OrigenContacto({ origen }: { origen: string }) {
  const rotulo = origen === 'manual' ? 'Agregado manualmente' : origen === 'importado' ? 'Importación' : nombreCanal(origen);

  if (origen === 'whatsapp' || origen === 'instagram' || origen === 'messenger') {
    return (
      <span className={estilos.origenMarca} title={rotulo}>
        <IconoDeMarca servicio={origen} className={origen === 'whatsapp' ? estilos.iconoWhatsApp : undefined} />
        <span className="sr-only">{rotulo}</span>
      </span>
    );
  }

  return <span className={estilos.origen}>{rotulo}</span>;
}
