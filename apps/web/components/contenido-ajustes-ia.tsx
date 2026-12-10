import Link from 'next/link';
import { Activity, ArrowRight, ChartNoAxesColumn, Settings2 } from 'lucide-react';
import { EncabezadoDePagina } from '@iaxti/ui/react';
import { ConsumoIA } from './consumo-ia';
import { Configurador } from './configurador';
import { AjustesDeIa } from './ajustes-de-ia';
import { PorQueLaIaNoTrabaja } from './por-que-la-ia-no-trabaja';
import estilos from './contenido-ajustes-ia.module.css';

export function ContenidoAjustesIa() {
  return (
    <div>
      <EncabezadoDePagina
        titulo="Inteligencia"
        apoyo="Revisa el estado y el consumo de la IA, ajusta el proveedor y consulta los resultados de tus asistentes."
      />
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
        <h2 id="titulo-configuracion-ia">Proveedor y CRM</h2>
        <div className={estilos.rejilla}>
          <AjustesDeIa />
          <Configurador />
        </div>
      </section>

      <section id="resultados-ia" aria-labelledby="titulo-resultados-ia" tabIndex={-1} className={estilos.bloque}>
        <h2 id="titulo-resultados-ia">Resultados y evaluaciones</h2>
        <Link
          href="/ajustes/asistentes"
          aria-labelledby="ia-enlace-asistentes"
          aria-describedby="ia-resultados-asistentes"
          className="flex max-w-seccion items-center gap-4 rounded-tarjeta border border-line bg-raised p-4 transition-colors hover:bg-rest"
        >
          <span className="min-w-0 flex-1">
            <span id="ia-enlace-asistentes" className="block text-cuerpo font-medium text-ink">Tus asistentes</span>
            <span id="ia-resultados-asistentes" className="block text-dato text-body">
              Abre la ficha de un asistente para ver el logro de su objetivo y sus evaluaciones.
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-muted" strokeWidth={1.5} aria-hidden />
        </Link>
      </section>
    </div>
  );
}
