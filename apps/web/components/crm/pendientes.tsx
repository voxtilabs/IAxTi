'use client';

import { useState } from 'react';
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
import { SinPermiso } from '../sin-permiso';
import { useCarga } from '../use-carga';
import { apiFetch, avisoDe, type Aviso } from '../../lib/api';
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
      <EncabezadoDePagina titulo="Qué hay que hacer" className={estilos.cabecera} apoyo="Lo vencido primero. Incluye lo que dejó anotado el asistente." />
      {tenant ? <PendientesDelNegocio key={tenant} tenant={tenant} /> : (
        <p className={estilos.nota}>Elige un negocio en el selector.</p>
      )}
    </section>
  );
}

function PendientesDelNegocio({ tenant }: { tenant: string }) {
  const { config, session } = useSession();
  const [ambito, setAmbito] = useState<'mias' | 'equipo'>('mias');
  const [hechas, setHechas] = useState<string[]>([]);
  const [marcando, setMarcando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);

  const marcarHecha = async (id: string) => {
    if (!session || marcando) return;
    setAviso(null);
    setMarcando(id);
    try {
      await apiFetch(config, session, tenant, `/contacts/activities/${id}/done`, { method: 'POST' });
      // Se saca de la lista en vez de recargar entera: lo que se acaba de
      // hacer desaparece, y lo demás no se mueve debajo del cursor.
      setHechas((anteriores) => [...anteriores, id]);
    } catch (e) {
      setAviso(avisoDe(e));
    } finally {
      setMarcando(null);
    }
  };

  return (
    <Tabs value={ambito} onValueChange={(v) => setAmbito(v as 'mias' | 'equipo')}>
      <div className={estilos.herramientas}>
        <TabsList aria-label="De quién" className={estilos.pestanas}>
          <TabsTrigger value="mias"><UserRound aria-hidden="true" /> Mías</TabsTrigger>
          <TabsTrigger value="equipo"><Users aria-hidden="true" /> Del equipo</TabsTrigger>
        </TabsList>
      </div>
      {aviso && <AvisoResultado tono="error" persistente>
        {aviso.texto}
        {aviso.rastro && <p className="dato text-rotulo text-muted">{aviso.rastro}</p>}
      </AvisoResultado>}
      <TabsContent key={ambito} value={ambito} className={estilos.resultados}>
        <ListaPendientes ambito={ambito} hechas={hechas} marcando={marcando} marcarHecha={marcarHecha} />
      </TabsContent>
    </Tabs>
  );
}

function ListaPendientes({ ambito, hechas, marcando, marcarHecha }: {
  ambito: 'mias' | 'equipo';
  hechas: string[];
  marcando: string | null;
  marcarHecha: (id: string) => Promise<void>;
}) {
  const { carga, reintentar } = useCarga<ActividadDto[]>(`/contacts/activities${ambito === 'equipo' ? '?todas=true' : ''}`);

  if (carga.estado === 'sin-permiso') return <SinPermiso />;
  if (carga.estado === 'falla') return (
    <div className={estilos.error}>
      <AvisoResultado tono="error">
        {carga.aviso.texto}
        {carga.aviso.rastro && <p className="dato text-rotulo text-muted">{carga.aviso.rastro}</p>}
      </AvisoResultado>
      <Button variant="fantasma" size="chico" className={estilos.accion} onClick={reintentar}>Reintentar</Button>
    </div>
  );
  if (carga.estado !== 'ok') return (
    <div className={estilos.carga} role="status">
      <span className="sr-only">Cargando pendientes</span>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );

  const items = carga.dato.filter((a) => !hechas.includes(a.id));
  return items.length === 0 ? (
        <EstadoVacio
          compacto
          conMarca
          className={estilos.vacio}
          titulo={ambito === 'mias' ? 'No tienes nada pendiente' : 'El equipo está al día'}
          descripcion="Las tareas nacen en la ficha de un contacto, o las deja anotadas el asistente después de una conversación."
          accion={{ etiqueta: 'Ir a contactos', href: '/contactos', icono: <ContactRound aria-hidden="true" /> }}
        />
      ) : (
        <ul className={estilos.lista}>
          {items.map((a) => {
            const Icono = ICONO[a.type];
            const { texto, vencida } = cuando(a.dueAt);
            return (
              <li
                key={a.id}
                className={estilos.fila}
              >
                <div className={estilos.identidad}>
                <Icono aria-hidden className="size-4 shrink-0 text-muted" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className={estilos.tituloFila}>{a.title}</h2>
                    {/* Lo que anotó el asistente se revisa distinto de lo
                        que anotó uno mismo (#454). */}
                    {a.createdByKind === 'agent' && (
                      <span className="flex items-center gap-1 text-rotulo text-muted">
                        <Bot aria-hidden className="size-3" /> del asistente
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
                  <CalendarClock aria-hidden className="size-3.5 text-faint" />
                  {vencida ? (
                    <Badge role="warn">{texto}</Badge>
                  ) : (
                    <span className="text-sm text-body">{texto}</span>
                  )}
                </span>
                <div className={estilos.accionesFila}><Button
                  variant="fantasma"
                  size="chico"
                  className={estilos.accion}
                  disabled={marcando !== null}
                  aria-label={`Marcar como hecha: ${a.title}`}
                  onClick={() => void marcarHecha(a.id)}
                >
                  <Check aria-hidden="true" /> {marcando === a.id ? 'Marcando…' : 'Hecha'}
                </Button></div>
              </li>
            );
          })}
        </ul>
      );
}
