import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { EncabezadoDePagina } from '@iaxti/ui/react';
import { ConsumoIA } from './consumo-ia';
import { Configurador } from './configurador';
import { AjustesDeIa } from './ajustes-de-ia';
import { PorQueLaIaNoTrabaja } from './por-que-la-ia-no-trabaja';

export function ContenidoAjustesIa() {
  return (
    <div className="grid gap-4">
      <EncabezadoDePagina
        rotulo="Asistente"
        titulo="Lo que quedó configurado"
        apoyo="Lo que tiene puesto hoy. Para cambiarlo, pídeselo conversando."
      />
      <PorQueLaIaNoTrabaja />
      <AjustesDeIa />
      <Configurador />
      <Link
        href="/ajustes/asistentes"
        className="flex max-w-seccion items-center gap-4 rounded-tarjeta border border-line bg-raised p-4 transition-colors hover:bg-rest"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-cuerpo font-medium text-ink">Tus asistentes</span>
          <span className="block text-dato text-body">
            Lo que hace cada asistente, su horario y su tono están en su propia página.
          </span>
        </span>
        <ArrowRight className="size-4 shrink-0 text-muted" strokeWidth={1.5} aria-hidden />
      </Link>
      <ConsumoIA />
    </div>
  );
}
