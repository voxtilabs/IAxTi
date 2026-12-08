import { EncabezadoDePagina } from '@iaxti/ui/react';
import { Activity, ChartNoAxesColumn, Settings2 } from 'lucide-react';
import estilos from '../app/(negocio)/ajustes/ia/inteligencia.module.css';
import { AjustesDeIa } from './ajustes-de-ia';
import { Asistente } from './asistente';
import { Configurador } from './configurador';
import { ConsumoIA } from './consumo-ia';
import { Evaluaciones } from './evaluaciones';
import { LogroDelObjetivo } from './logro-del-objetivo';
import { ModoAutonomo } from './modo-autonomo';
import { PorQueLaIaNoTrabaja } from './por-que-la-ia-no-trabaja';
import operacion from './ajustes-de-operacion.module.css';

export function ContenidoAjustesIa() {
  return (
    <div className={`${estilos.pagina} ${operacion.operacion} ${operacion.inteligencia}`}>
      <EncabezadoDePagina titulo="Inteligencia" apoyo="Revisa el estado de la IA, configura a tus asistentes y consulta sus resultados." />
      <nav aria-label="Secciones de Inteligencia" className={estilos.atajos}>
        <a href="#estado-ia"><Activity aria-hidden="true" /> Estado y consumo</a>
        <a href="#configuracion-ia"><Settings2 aria-hidden="true" /> Configuración</a>
        <a href="#resultados-ia"><ChartNoAxesColumn aria-hidden="true" /> Resultados</a>
      </nav>

      <section id="estado-ia" aria-labelledby="titulo-estado-ia" tabIndex={-1} className={estilos.bloque}>
        <h2 id="titulo-estado-ia" className="sr-only">Estado y consumo</h2>
        <div className={`${estilos.rejilla} ${estilos.estado}`}>
          <PorQueLaIaNoTrabaja />
          <ConsumoIA />
        </div>
      </section>
      <section id="configuracion-ia" aria-labelledby="titulo-configuracion-ia" tabIndex={-1} className={estilos.bloque}>
        <h2 id="titulo-configuracion-ia">Proveedor y asistentes</h2>
        <div className={estilos.rejilla}>
          <AjustesDeIa />
          <Configurador />
          <Asistente />
          <ModoAutonomo />
        </div>
      </section>
      <section id="resultados-ia" aria-labelledby="titulo-resultados-ia" tabIndex={-1} className={estilos.bloque}>
        <h2 id="titulo-resultados-ia">Resultados y evaluaciones</h2>
        <div className={estilos.rejilla}>
          <LogroDelObjetivo />
          <Evaluaciones />
        </div>
      </section>
    </div>
  );
}
