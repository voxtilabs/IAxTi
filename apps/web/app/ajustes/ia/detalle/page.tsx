import { AppShell } from '../../../../components/app-shell';
import { navDesdeLaApi } from '../../../../lib/nav';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { ConsumoIA } from '../../../../components/consumo-ia';
import { Configurador } from '../../../../components/configurador';
import { AjustesDeIa } from '../../../../components/ajustes-de-ia';
import { PorQueLaIaNoTrabaja } from '../../../../components/por-que-la-ia-no-trabaja';
import { internalApiUrl, publicConfig } from '../../../../lib/config';
import { EncabezadoDePagina } from '@iaxti/ui/react';

export const dynamic = 'force-dynamic';

/**
 * Lo que quedó configurado (#1135).
 *
 * Estos paneles vivían debajo del chat. El dueño del producto los probó así y
 * dijo que eran demasiada información: lo que quiere es que «Tu asistente»
 * sea como abrir ChatGPT, y desde ahí configurar.
 *
 * No se borran, se mudan. El agente PROPONE y el humano decide (ADR-0025,
 * ADR-0017), así que sigue haciendo falta dónde ver qué quedó: un chat que
 * configura sin superficie que muestre el resultado no es auditable. Lo que
 * cambia es que dejan de competir con la conversación.
 *
 * El orden es el mismo que tenían, con sus motivos intactos: la causa antes
 * del gráfico en cero (#614), el proveedor antes del configurador (#536) y
 * el consumo al final.
 *
 * Lo de CADA asistente —qué puede hacer, su horario y su tono, su objetivo,
 * sus evaluaciones— se mudó a su propia página (#1429): acá se mezclaba con
 * el de los otros, y nada decía cuál le contestaba a los clientes. Esta
 * página se queda con lo del negocio entero.
 */
export default async function PaginaDetalleDelAsistente() {
  const nav = await navDesdeLaApi(internalApiUrl());
  return (
    <AppShell config={publicConfig()} nav={nav}>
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
        className="mt-6 flex max-w-seccion items-center gap-4 rounded-tarjeta border border-line bg-raised p-4 transition-colors hover:bg-rest"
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
    </AppShell>
  );
}
