import { AjustesBandeja } from './ajustes-bandeja';
import { AtajosDeRespuesta } from './atajos-de-respuesta';
import { RetencionDelNegocio } from './retencion-del-negocio';
import estilos from './ajustes-de-operacion.module.css';

export function ContenidoAjustesBandeja() {
  return (
    <div className={`${estilos.vista} ${estilos.operacion}`}>
      <AjustesBandeja />
      {/* Los atajos van acá y no en su propia pantalla: se escriben el
          mismo día en que se configura cómo se atiende (#460). */}
      <AtajosDeRespuesta />
      {/* Cuánto se guarda va al final: es la decisión que BORRA, y no
          conviene que sea la primera que se encuentra (#480). */}
      <RetencionDelNegocio />
    </div>
  );
}
