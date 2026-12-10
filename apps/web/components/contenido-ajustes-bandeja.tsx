import { AjustesBandeja } from './ajustes-bandeja';
import { AtajosDeRespuesta } from './atajos-de-respuesta';
import { RetencionDelNegocio } from './retencion-del-negocio';
import estilos from './ajustes-de-operacion.module.css';

export function ContenidoAjustesBandeja() {
  return (
    <div className={estilos.vista}>
      <AjustesBandeja />
      <AtajosDeRespuesta />
      <RetencionDelNegocio />
    </div>
  );
}
