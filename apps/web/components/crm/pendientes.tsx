'use client';

import { useEffect, useState } from 'react';
import { Bot, CalendarClock, Check, ContactRound, Phone, StickyNote, UserRound, Users } from 'lucide-react';
import {
  AvisoResultado,
  Badge,
  Button,
  EncabezadoDePagina,
  EstadoVacio,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useSession,
} from '@iaxti/ui/react';
import { useSelectedTenant } from '../tenant-switcher';
import { apiFetch } from '../../lib/api';
import estilos from '../listado.module.css';

/**
 * Lo que hay que hacer (#454).
 *
 * Las actividades se creaban desde la ficha y también las crea el
 * asistente —`crm.create_activity` es una de las dos herramientas que la
 * ADR-0017 le permite escribir—, el barrido las marcaba vencidas y
 * publicaba el aviso… y no existía ninguna pantalla que las listara. La
 * única puerta era abrir la ficha del contacto exacto.
 *
 * «¿Qué tengo que hacer hoy?» no tenía respuesta en el producto.
 */
interface ActividadDto {
  id: string;
  contactId: string;
  contactName: string | null;
  contactPhone: string | null;
  type: 'llamada' | 'reunion' | 'tarea' | 'nota';
  title: string;
  body: string | null;
  dueAt: string | null;
  doneAt: string | null;
  createdByKind: string | null;
}

type Ambito = 'mias' | 'equipo';

type Lista =
  | { estado: 'cargando' }
  | { estado: 'error'; mensaje: string }
  | { estado: 'lista'; items: ActividadDto[] };

const ICONO = {
  llamada: Phone,
  reunion: Users,
  tarea: Check,
  nota: StickyNote,
} as const;

const TIPO = { llamada: 'Llamada', reunion: 'Reunión', tarea: 'Tarea', nota: 'Nota' } as const;

function cuando(iso: string | null): { texto: string; vencida: boolean } {
  if (!iso) return { texto: 'sin fecha', vencida: false };
  const fecha = new Date(iso);
  const hoy = new Date();
  const dias = Math.round((fecha.getTime() - hoy.getTime()) / 86_400_000);
  if (fecha < hoy) return { texto: dias === 0 ? 'vencida hoy' : `vencida hace ${Math.abs(dias)} d`, vencida: true };
  if (dias === 0) return { texto: 'hoy', vencida: false };
  if (dias === 1) return { texto: 'mañana', vencida: false };
  return { texto: fecha.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }), vencida: false };
}

export function Pendientes() {
  const tenant = useSelectedTenant();
  return (
    <section className={estilos.pagina} data-densidad="densa">
      <EncabezadoDePagina
        titulo="Qué hay que hacer"
        apoyo="Lo vencido primero. Incluye lo que dejó anotado el asistente."
        className={estilos.cabecera}
      />
      {tenant ? <PendientesDelNegocio key={tenant} tenant={tenant} /> : (
        <p className={estilos.nota}>Elige un negocio en el selector.</p>
      )}
    </section>
  );
}

function PendientesDelNegocio({ tenant }: { tenant: string }) {
  const { config, session } = useSession();
  const [hechas, setHechas] = useState<string[]>([]);
  const [marcando, setMarcando] = useState<string[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);

  async function marcarHecha(id: string) {
    if (!session || marcando.includes(id)) return;
    setAviso(null);
    setMarcando((actuales) => [...actuales, id]);
    try {
      await apiFetch(config, session, tenant, `/contacts/activities/${id}/done`, { method: 'POST' });
      // Una lectura que coincida con la confirmación no vuelve a mostrar la actividad.
      setHechas((actuales) => [...actuales, id]);
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setMarcando((actuales) => actuales.filter((actual) => actual !== id));
    }
  }

  return (
    <Tabs defaultValue="mias">
      <div className={estilos.herramientas}>
        <TabsList className={estilos.pestanas} aria-label="De quién">
          <TabsTrigger value="mias"><UserRound aria-hidden="true" />Mías</TabsTrigger>
          <TabsTrigger value="equipo"><Users aria-hidden="true" />Del equipo</TabsTrigger>
        </TabsList>
      </div>

      {aviso && <AvisoResultado tono="error" persistente>{aviso}</AvisoResultado>}

      {(['mias', 'equipo'] as const).map((ambito) => (
        <TabsContent key={ambito} value={ambito} className={estilos.resultados}>
          <ListaPendientes tenant={tenant} ambito={ambito} hechas={hechas} marcando={marcando} marcarHecha={marcarHecha} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

function ListaPendientes({ tenant, ambito, hechas, marcando, marcarHecha }: {
  tenant: string;
  ambito: Ambito;
  hechas: string[];
  marcando: string[];
  marcarHecha: (id: string) => Promise<void>;
}) {
  const { config, session } = useSession();
  const [lista, setLista] = useState<Lista>({ estado: 'cargando' });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!session) return;
    const solicitud = new AbortController();
    setLista({ estado: 'cargando' });
    const ruta = ambito === 'equipo' ? '/contacts/activities?todas=true' : '/contacts/activities';
    void apiFetch<ActividadDto[]>(config, session, tenant, ruta, { signal: solicitud.signal }).then(
      (items) => {
        if (!solicitud.signal.aborted) setLista({ estado: 'lista', items });
      },
      (error: Error) => {
        if (!solicitud.signal.aborted) setLista({ estado: 'error', mensaje: error.message });
      },
    );
    return () => solicitud.abort();
  }, [ambito, config, revision, session, tenant]);

  if (lista.estado === 'cargando') return (
    <div className={estilos.carga} role="status" aria-label="Cargando pendientes">
      <Skeleton className="h-3 w-40 max-w-full" />
      <Skeleton className="h-3 w-32 max-w-full" />
    </div>
  );

  if (lista.estado === 'error') return (
    <div className={estilos.error}>
      <p role="status">No pudimos cargar los pendientes. {lista.mensaje}</p>
      <Button className={estilos.accion} variant="fantasma" size="chico" onClick={() => setRevision((actual) => actual + 1)}>
        Reintentar
      </Button>
    </div>
  );

  const items = lista.items.filter((actividad) => !hechas.includes(actividad.id));
  if (!items.length) return (
    <EstadoVacio
      compacto
      className={estilos.vacio}
      titulo={ambito === 'mias' ? 'No tienes nada pendiente' : 'No hay pendientes del equipo'}
      descripcion={
        'Las tareas nacen en la ficha de un contacto, o las deja anotadas el asistente cuando ' +
        'algo queda por hacer después de una conversación.'
      }
      accion={{ etiqueta: 'Ir a contactos', href: '/contactos', icono: <ContactRound /> }}
    />
  );

  return (
    <ul className={estilos.lista} role="list">
      {items.map((a) => {
        const Icono = ICONO[a.type];
        const { texto, vencida } = cuando(a.dueAt);
        const guardando = marcando.includes(a.id);
        return (
          <li key={a.id} className={estilos.fila}>
            <div className={estilos.identidad}>
              <Icono aria-hidden="true" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2">
                  <h2 className={estilos.tituloFila}>{a.title}</h2>
                  {/* Lo que anotó el asistente se revisa distinto de lo que anotó uno mismo (#454). */}
                  {a.createdByKind === 'agent' && (
                    <span className="flex items-center gap-1 text-rotulo text-muted">
                      <Bot aria-hidden="true" className="size-3" /> del asistente
                    </span>
                  )}
                </div>
                <p className={estilos.detalleFila}>
                  {TIPO[a.type]} ·{' '}
                  <a className={estilos.contacto} href={`/contactos/${a.contactId}`}>
                    {a.contactName ?? a.contactPhone ?? 'un contacto'}
                  </a>
                  {a.body ? ` · ${a.body}` : ''}
                </p>
              </div>
            </div>
            <span className={estilos.datoFila}>
              <CalendarClock aria-hidden="true" className="size-3.5 text-faint" />
              {vencida ? <Badge role="warn">{texto}</Badge> : <span className="text-body">{texto}</span>}
            </span>
            <div className={estilos.accionesFila}>
              <Button
                variant="fantasma"
                size="chico"
                className={estilos.accion}
                disabled={guardando}
                aria-label={`${guardando ? 'Marcando' : 'Marcar como hecha'}: ${a.title}`}
                onClick={() => void marcarHecha(a.id)}
              >
                <Check aria-hidden="true" />{guardando ? '…' : 'Hecha'}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
