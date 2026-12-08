import { AjustesBandeja } from './ajustes-bandeja';
import { AtajosDeRespuesta } from './atajos-de-respuesta';
import { RetencionDelNegocio } from './retencion-del-negocio';

export function ContenidoAjustesBandeja() {
  return (
    <div className="grid gap-4">
      <AjustesBandeja />
      <AtajosDeRespuesta />
      <RetencionDelNegocio />
    </div>
  );
}
