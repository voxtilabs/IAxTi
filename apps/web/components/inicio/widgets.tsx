'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChartNoAxesColumn, ChevronRight, CircleCheck, Clock, Inbox, MessagesSquare } from 'lucide-react';
import { Badge, Skeleton, useSession } from '@iaxti/ui/react';
import { apiFetch, fmtClp, type DealCardDto } from '../../lib/api';
import { useSelectedTenant } from '../tenant-switcher';
import type { WidgetItem } from '../../lib/nav';
import estilos from '../puesta-en-marcha.module.css';

/**
 * Los widgets del inicio (#517).
 *
 * Los módulos los declaran en su `module.yaml` y `GET /modules/catalogo` los
 * entrega; acá viven los componentes. El `id` es el contrato entre las dos
 * mitades, y hay una prueba que las compara: un widget declarado sin
 * componente falla el PR, y un componente sin declarar también — sin estar en
 * el manifiesto no lo apaga el interruptor del módulo.
 *
 * Los permisos NO se comprueban acá, y es a propósito. No hay lista de
 * permisos en el cliente, y la que hubiera podría discrepar de la del
 * servidor: lo que hace cada widget es pedir sus datos a la ruta que ya exige
 * el permiso. Si no lo tienes, la petición falla y el widget no se dibuja. El
 * servidor sigue siendo el que manda, y no queda un hueco donde estaba.
 */

/**
 * Pide los datos de un widget. Si no se pueden pedir, no se dibuja: ni un
 * error en la portada, ni una caja vacía.
 *
 * Recibe la RUTA y no una función: una función es nueva en cada render, así
 * que habría que dejarla fuera de las dependencias del efecto y silenciar al
 * linter. Con un string, las dependencias son las de verdad y el efecto se
 * repite exactamente cuando cambia algo.
 */
function useDatos<T>(ruta: string) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [datos, setDatos] = useState<T | null>(null);
  const [cargando, setCargando] = useState(true);
  useEffect(() => {
    if (!session || !tenant) return;
    const controller = new AbortController();
    void apiFetch<T>(config, session, tenant, ruta, { signal: controller.signal })
      .then((d) => { if (!controller.signal.aborted) setDatos(d); })
      .catch(() => { if (!controller.signal.aborted) setDatos(null); })
      .finally(() => {
        if (!controller.signal.aborted) setCargando(false);
      });
    return () => controller.abort();
  }, [config, session, tenant, ruta]);
  return { datos, cargando };
}

const HORA = 3_600_000;

function haceCuanto(desde: string): string {
  const ms = Date.now() - new Date(desde).getTime();
  if (ms < HORA) return `${Math.max(1, Math.round(ms / 60_000))} min`;
  if (ms < 24 * HORA) return `${Math.round(ms / HORA)} h`;
  const dias = Math.round(ms / (24 * HORA));
  return `${dias} ${dias === 1 ? 'día' : 'días'}`;
}

interface ConversacionEsperando {
  id: string;
  contactName: string | null;
  lastMessageAt: string | null;
}

function extraerIniciales(nombre: string): string {
  const partes = nombre.split(/\s+/);
  if (partes.length >= 2) return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
  return nombre.slice(0, 2).toUpperCase();
}

/**
 * Quién está esperando respuesta, empezando por el que más lleva.
 *
 * Una LISTA y no un número: «3 esperando» dice que hay un problema, pero para
 * hacer algo igual tienes que ir a buscar cuáles. La bandeja ya ordena
 * `view=sin_responder` por la que más tiempo lleva, así que acá se muestran
 * las primeras y se entra directo.
 */
function SinResponder() {
  const { datos, cargando } = useDatos<{ items: ConversacionEsperando[] }>(
    '/conversations?view=sin_responder&limit=4',
  );
  if (cargando) return <Skeleton className={estilos.cargandoWidget} />;
  if (!datos) return null;
  const items = datos.items ?? [];

  return (
    <section aria-label="Esperando respuesta" className={estilos.widget}>
      <h3 className={estilos.widgetTitulo}><MessagesSquare aria-hidden="true" /> Esperando respuesta</h3>
      {items.length === 0 && (
        <div className={estilos.widgetEstado}><p><CircleCheck aria-hidden="true" /> Nadie espera respuesta</p></div>
      )}
      <div className={estilos.widgetFilas}>
        {items.map((c) => {
          const nombre = c.contactName?.trim() || 'Sin nombre';
          const tiempo = c.lastMessageAt ? haceCuanto(c.lastMessageAt) : null;
          const esDias = tiempo?.includes('día');
          return (
            <Link
              key={c.id}
              href={`/bandeja?conversationId=${c.id}`}
              className={estilos.widgetFila}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={estilos.avatarWidget}
                  aria-hidden="true"
                >
                  {extraerIniciales(nombre)}
                </span>
                <span className="truncate">{nombre}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {tiempo && (
                  <span className={`flex items-center gap-1.5 text-xs tabular-nums ${esDias ? 'text-warn-text' : 'text-muted'}`}>
                    <Clock className="size-3.5" aria-hidden="true" />
                    {tiempo}
                  </span>
                )}
                <ChevronRight className="size-3.5 text-muted" aria-hidden="true" />
              </div>
            </Link>
          );
        })}
      </div>
      <Link href="/bandeja" className={estilos.widgetEnlace}>
        <span><Inbox className="size-4" aria-hidden="true" /> Ir a la bandeja</span>
        <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
      </Link>
    </section>
  );
}

/**
 * Cómo va el embudo: cuánto hay abierto y cuánto está detenido.
 *
 * Lo detenido es el número por el que alguien hace algo hoy: una oportunidad
 * parada no se arregla sola. El total abierto va al lado para darle tamaño —
 * tres de cinco no es lo mismo que tres de doscientas.
 *
 * `stalled` lo marca el job `crm.stalled` de workers, una vez al día. Cuando
 * escribí esto dije que «el producto ya lo calcula» y era falso: la función
 * existía, su comentario decía que un job la llamaba, y ese job no existía
 * (#529). Este número era siempre cero.
 */
function ResumenDelEmbudo() {
  const { datos, cargando } = useDatos<{ items: DealCardDto[] }>('/deals?status=open&limit=100');
  if (cargando) return <Skeleton className={estilos.cargandoWidget} />;
  if (!datos) return null;
  const abiertas = datos.items ?? [];
  const detenidas = abiertas.filter((d) => d.stalled);
  const monto = abiertas.reduce((a, d) => a + (d.valueClp ?? 0), 0);

  return (
    <section aria-label="Tu embudo" className={estilos.widget}>
      <h3 className={estilos.widgetTitulo}><ChartNoAxesColumn aria-hidden="true" /> Tu embudo</h3>
      <dl className={estilos.widgetMetricas}>
        <div>
          <dt>Oportunidades abiertas</dt>
          <dd>{abiertas.length}</dd>
        </div>
        <div>
          <dt>Monto total</dt>
          <dd>{fmtClp(monto)}</dd>
        </div>
      </dl>
      <div className={estilos.widgetEstado}>
        {detenidas.length > 0 ? (
          <Badge role="warn">{detenidas.length} detenidas</Badge>
        ) : (
          <p><CircleCheck aria-hidden="true" /> Ninguna detenida</p>
        )}
      </div>
      <Link href="/oportunidades" className={estilos.widgetEnlace}>
        <span><ChartNoAxesColumn className="size-4" aria-hidden="true" /> Ver el embudo</span>
        <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
      </Link>
    </section>
  );
}

/**
 * De `id` del manifiesto a componente.
 *
 * Es la única lista, y por eso la prueba la compara contra los `module.yaml`:
 * un id declarado que no esté acá sería un widget que nadie dibuja —
 * exactamente lo que pasó con estos dos desde que se declararon.
 */
export const WIDGETS: Record<string, () => React.ReactElement | null> = {
  'conversations.sin_responder': SinResponder,
  'crm.resumen': ResumenDelEmbudo,
};

const PREFERRED_ORDER = ['conversations.sin_responder', 'crm.resumen'];

export function WidgetsDelInicio({ widgets }: { widgets: WidgetItem[] }) {
  const conocidos = widgets
    .filter((w) => w.id in WIDGETS)
    .sort((a, b) => {
      const idxA = PREFERRED_ORDER.indexOf(a.id);
      const idxB = PREFERRED_ORDER.indexOf(b.id);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return 0;
    });
  if (conocidos.length === 0) return null;
  return (
    <div>
      {conocidos.map((w) => {
        const Componente = WIDGETS[w.id];
        return <Componente key={w.id} />;
      })}
    </div>
  );
}

