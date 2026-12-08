'use client';

import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, ListOrdered } from 'lucide-react';
import {
  AvisoResultado,
  Badge,
  Button,
  EncabezadoDePagina,
  EstadoVacio,
  Input,
  Skeleton,
  useSession,
} from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { AvisoDeCarga } from './aviso-de-carga';
import { useCarga } from './use-carga';
import { apiFetch, type PipelineDto, type StageDto } from '../lib/api';
import estilos from './ajustes-de-operacion.module.css';

/**
 * Embudos y etapas (#460).
 *
 * Renombrar el embudo, agregar una etapa, reordenarlas, cambiarles el
 * nombre o los días esperados y borrar una vacía: las cinco rutas existen
 * desde #35 y no las llamaba ninguna pantalla. El tablero de oportunidades
 * dibujaba las etapas sembradas y no había forma de tocarlas — un embudo
 * que no es el del negocio se usa igual, torcido, y después los números
 * dicen cualquier cosa.
 *
 * Borrar una etapa CON oportunidades se rechaza en el servidor a propósito:
 * moverlas —¿se ganaron?, ¿se perdieron?— es una decisión del negocio.
 */
const TIPO: Record<StageDto['type'], string> = {
  open: 'Abierta',
  won: 'Ganada',
  lost: 'Perdida',
};

export function Embudos() {
  const tenant = useSelectedTenant();
  return <EmbudosDelNegocio key={tenant} tenant={tenant} />;
}

function EmbudosDelNegocio({ tenant }: { tenant: string | null }) {
  const { config, session } = useSession();
  const { carga, recargando, reintentar } = useCarga<PipelineDto[]>('/pipelines');
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [nombres, setNombres] = useState<Record<string, string>>({});
  const [nueva, setNueva] = useState<Record<string, string>>({});


  async function llamar(clave: string, path: string, init: RequestInit) {
    if (!session || !tenant || ocupado || recargando) return false;
    setOcupado(clave);
    try {
      await apiFetch(config, session, tenant, path, init);
      setAviso(null);
      reintentar();
      return true;
    } catch (err) {
      // El servidor explica por qué no se puede borrar una etapa con
      // oportunidades adentro; repetirlo acá sería que un día dejen de
      // coincidir.
      setAviso((err as Error).message);
      return false;
    } finally {
      setOcupado(null);
    }
  }

  /** Mueve una etapa abierta un lugar. El orden que viaja es el completo. */
  function mover(p: PipelineDto, stage: StageDto, delta: number) {
    const abiertas = p.stages.filter((s) => s.type === 'open');
    const i = abiertas.findIndex((s) => s.id === stage.id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= abiertas.length) return;
    const orden = abiertas.map((s) => s.id);
    [orden[i], orden[j]] = [orden[j], orden[i]];
    void llamar(stage.id, `/pipelines/${p.id}/orden`, {
      method: 'PUT',
      body: JSON.stringify({ stageIds: orden }),
    });
  }

  async function agregar(e: FormEvent, p: PipelineDto) {
    e.preventDefault();
    const nombre = (nueva[p.id] ?? '').trim();
    if (!nombre) return;
    const agregada = await llamar(`nueva-${p.id}`, `/pipelines/${p.id}/etapas`, {
      method: 'POST',
      body: JSON.stringify({ name: nombre }),
    });
    if (agregada) {
      setNueva((actual) => actual[p.id] === nueva[p.id] ? { ...actual, [p.id]: '' } : actual);
    }
  }

  const pipelines = carga.estado === 'ok' ? carga.dato : null;

  return (
    <section className={`${estilos.vista} ${estilos.operacion}`} aria-busy={recargando}>
      <EncabezadoDePagina
        className={estilos.encabezado}
        titulo="Embudos y etapas"
        apoyo="Por dónde pasa una oportunidad hasta cerrarse. Las etapas de acá son las columnas del tablero, así que conviene que se llamen como las llama tu equipo."
      />

      {!tenant && <p className="text-muted">Elige un negocio en el selector.</p>}
      {tenant && (carga.estado === 'nada-que-pedir' || carga.estado === 'cargando') && (
        <div className={estilos.panel} role="status" aria-label="Cargando embudos">
          <Skeleton className="h-32 w-full" />
        </div>
      )}
      <AvisoDeCarga carga={carga} onReintentar={reintentar} sinPermiso="Necesitas permiso para administrar los embudos." />
      {aviso && <AvisoResultado tono="error" persistente>{aviso}</AvisoResultado>}

      {/*
        Con cero embudos esta pantalla era un callejon (#588).

        Se veia el titulo, el apoyo, y nada mas: el formulario de «Agregar una
        etapa» vive DENTRO de cada tarjeta de embudo, asi que sin embudos no
        hay nada que apretar. Ni una via para crear el primero.

        Y es alcanzable, medido: los embudos los crea el configurador
        (`configurator.ts`) o el seed. Un negocio nuevo que entre aca antes de
        terminar el setup ve la nada — el peor momento posible para un
        callejon, porque son sus primeros cinco minutos.

        La accion es pedirselo al Agente General, y no por comodidad: es la via
        del producto para esto (ADR-0025), el agente tiene la herramienta
        (`deals.pipelines`), y «Arma un embudo para arriendos» es literalmente
        una de las sugerencias que esa pantalla le ofrece (#584).
      */}
      {pipelines?.length === 0 ? (
        <EstadoVacio
          compacto className={estilos.vacioOperacion}
          titulo="Todavía no tienes embudos"
          descripcion={
            'Un embudo son las etapas por las que pasa una oportunidad hasta cerrarse, y son las ' +
            'columnas de tu tablero. Cuando tengas uno, acá podrás renombrar sus etapas y agregar ' +
            'las que te falten.'
          }
          accion={{ etiqueta: 'Ver el tablero', href: '/oportunidades' }}
          pideleAIAxTi="Arma un embudo para arriendos"
        />
      ) : null}

      {pipelines?.map((p) => (
        <div key={p.id} className={`${estilos.panel} ${estilos.grupo}`}>
          <form
            className={estilos.enLinea}
            onSubmit={(e) => {
              e.preventDefault();
              void llamar(p.id, `/pipelines/${p.id}`, {
                method: 'PUT',
                body: JSON.stringify({ name: nombres[p.id] ?? p.name }),
              });
            }}
          >
            <label className={`${estilos.campoFlexible} flex flex-col gap-1 text-sm font-medium text-ink`}>
              Nombre del embudo
              <Input
                value={nombres[p.id] ?? p.name}
                onChange={(e) => setNombres({ ...nombres, [p.id]: e.target.value })}
              />
            </label>
            <Button type="submit" variant="secundario" disabled={ocupado !== null || recargando}>
              {ocupado === p.id ? 'Guardando…' : 'Renombrar'}
            </Button>
          </form>

          <h2 className={estilos.titulo}><ListOrdered aria-hidden="true" /> Etapas</h2>
          <ul className="flex flex-col gap-2" aria-label={`Etapas de ${p.name}`}>
            {p.stages.map((s) => (
              <li key={s.id} className={estilos.etapa}>
                <Input
                  aria-label={`Nombre de la etapa ${s.name}`}
                  className="min-w-0"
                  value={nombres[s.id] ?? s.name}
                  onChange={(e) => setNombres({ ...nombres, [s.id]: e.target.value })}
                />
                <span><Badge role={s.type === 'won' ? 'good' : s.type === 'lost' ? 'bad' : 'neutral'}>{TIPO[s.type]}</Badge></span>
                {/* Ganada y perdida son el cierre: no se mueven ni se
                    borran, porque el tablero las necesita para saber qué
                    terminó bien y qué no. */}
                <div className={estilos.acciones}>
                  <span className="flex gap-1">
                    {s.type === 'open' && (
                      <>
                        <Button
                          variant="fantasma"
                          size="chico"
                          className={estilos.botonOrden}
                          aria-label={`Subir ${s.name}`}
                          disabled={ocupado !== null || recargando}
                          onClick={() => mover(p, s, -1)}
                        >
                          <ArrowUp aria-hidden="true" className="size-4" />
                        </Button>
                        <Button
                          variant="fantasma"
                          size="chico"
                          className={estilos.botonOrden}
                          aria-label={`Bajar ${s.name}`}
                          disabled={ocupado !== null || recargando}
                          onClick={() => mover(p, s, 1)}
                        >
                          <ArrowDown aria-hidden="true" className="size-4" />
                        </Button>
                      </>
                    )}
                  </span>
                  <span className="ml-auto flex gap-1">
                    <Button
                      variant="secundario"
                      size="chico"
                      aria-label={`Guardar etapa ${s.name}`}
                      disabled={ocupado !== null || recargando || (nombres[s.id] ?? s.name) === s.name}
                      onClick={() =>
                        void llamar(s.id, `/etapas/${s.id}`, {
                          method: 'PUT',
                          body: JSON.stringify({ name: nombres[s.id] ?? s.name }),
                        })
                      }
                    >
                      Guardar
                    </Button>
                    {s.type === 'open' && (
                      <Button
                        variant="fantasma"
                        size="chico"
                        aria-label={`Borrar etapa ${s.name}`}
                        disabled={ocupado !== null || recargando}
                        onClick={() => void llamar(s.id, `/etapas/${s.id}`, { method: 'DELETE' })}
                      >
                        Borrar
                      </Button>
                    )}
                  </span>
                </div>
              </li>
            ))}
          </ul>

          <form onSubmit={(e) => void agregar(e, p)} className={estilos.enLinea}>
            <label className={`${estilos.campoFlexible} flex flex-col gap-1 text-sm font-medium text-ink`}>
              Agregar una etapa
              <Input
                value={nueva[p.id] ?? ''}
                onChange={(e) => setNueva({ ...nueva, [p.id]: e.target.value })}
                placeholder="Visita agendada"
              />
            </label>
            <Button type="submit" disabled={ocupado !== null || recargando}>
              {ocupado === `nueva-${p.id}` ? 'Agregando…' : 'Agregar'}
            </Button>
            <span className="w-full text-xs text-muted">
              Entra antes del cierre: ganada y perdida siempre quedan al final.
            </span>
          </form>
        </div>
      ))}
    </section>
  );
}
