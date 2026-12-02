'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bot, Check } from 'lucide-react';
import { Badge, Button, EncabezadoDePagina, EstadoVacio, Skeleton, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from '../tenant-switcher';
import { apiFetch, avisoDe, type Aviso } from '../../lib/api';
import { Asistente } from '../asistente';
import { ArchivarAsistente } from './archivar-asistente';
import { Archivados } from './archivados';
import { MarcaDelAsistente } from './marca-del-asistente';
import { QueAtiendaEste } from './que-atienda-este';
import {
  aQuienLeHabla,
  comoTrabaja,
  cuantasCosas,
  destinatarioDe,
  estaApagado,
  estadoDe,
  loQuePuede,
  tituloDelObjetivo,
  type AsistenteDto,
  type HerramientaDto,
  type ObjetivoDto,
} from './textos';

/**
 * «Tus asistentes» (#1429): quiénes trabajan en el negocio.
 *
 * Antes cada asistente vivía repartido en nueve bloques de una página de
 * 4.500 px, mezclado con los otros, y nada decía cuál le contestaba a los
 * clientes. En el demo había dos asistentes de clientes activos y el segundo
 * no le contestaba a nadie: el despacho toma el primero. Esta pantalla lo
 * dice con las palabras del servidor (`atiende`), separa a los que hablan con
 * clientes de los que trabajan para el dueño, y deja elegir quién atiende.
 *
 * El que atiende va primero y en grande, con su sello sobre el azul (#1435):
 * es lo que el dueño viene a ver, y lo único lleno de color. Lo
 * que puede hacer va escrito como una lista y no como etiquetas de colores.
 */

interface Datos {
  asistentes: AsistenteDto[];
  objetivos: ObjetivoDto[];
  herramientas: Record<string, HerramientaDto[]>;
}

/** Un enlace con cara de botón secundario chico (los `Button` son `<button>`). */
export const ENLACE_SECUNDARIO =
  'inline-flex h-11 items-center justify-center gap-2 rounded-boton border border-line-strong px-4 text-sm font-medium text-ink transition-colors hover:bg-rest';
const ENLACE_PRIMARIO =
  'inline-flex h-control items-center justify-center gap-2 rounded-boton bg-action px-6 text-cuerpo font-medium text-white transition-colors hover:bg-action-hover';
const ENLACE_CALLADO =
  'inline-flex h-11 items-center rounded-boton px-3 text-sm font-medium text-action-text transition-colors hover:bg-rest';

export function TusAsistentes() {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<Aviso | null>(null);
  // Sube con cada cambio: los archivados y el formulario de crear leen su
  // propia lista, y archivar a uno les cambia lo que muestran.
  const [version, setVersion] = useState(0);

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      const [asistentes, objetivos] = await Promise.all([
        apiFetch<AsistenteDto[]>(config, session, tenant, '/agents'),
        apiFetch<ObjetivoDto[]>(config, session, tenant, '/agents/objetivos').catch(() => []),
      ]);
      // Las herramientas de cada uno en paralelo. Si una falla, ese asistente
      // se muestra sin la lista: no se cae la pantalla por un dato secundario.
      const pares = await Promise.all(
        asistentes.map(async (a) => {
          try {
            const r = await apiFetch<{ herramientas: HerramientaDto[] }>(
              config,
              session,
              tenant,
              `/agents/${a.id}/herramientas`,
            );
            return [a.id, r.herramientas] as const;
          } catch {
            return [a.id, undefined] as const;
          }
        }),
      );
      const herramientas: Record<string, HerramientaDto[]> = {};
      for (const [id, lista] of pares) if (lista) herramientas[id] = lista;
      setDatos({ asistentes, objetivos, herramientas });
      setError(null);
    } catch (err) {
      setError(avisoDe(err));
    }
  }, [config, session, tenant]);

  useEffect(() => void cargar(), [cargar]);
  const recargar = () => {
    void cargar();
    setVersion((v) => v + 1);
  };

  return (
    <>
      <EncabezadoDePagina
        rotulo="Asistente"
        titulo="Tus asistentes"
        apoyo="Quién atiende a tus clientes, quién te ayuda a ti y qué puede hacer cada uno."
        accion={
          <a href="#crear-asistente" className={ENLACE_PRIMARIO}>
            Crear un asistente
          </a>
        }
      />
      <div className="flex max-w-5xl flex-col gap-10">
        {error && !datos && (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-tarjeta border border-bad-soft-br bg-bad-soft p-4">
            <p className="text-sm text-bad-text">
              No pudimos cargar tus asistentes. {error.texto}
              {error.rastro && <span className="dato mt-1 block break-all text-xs">{error.rastro}</span>}
            </p>
            <Button variant="secundario" size="chico" onClick={() => void cargar()}>
              Reintentar
            </Button>
          </div>
        )}
        {!datos && !error && <Esqueleto />}
        {datos && datos.asistentes.length === 0 && (
          <EstadoVacio
            titulo="Todavía no tienes asistentes"
            descripcion="Pídele a IAxTi que te arme uno: le cuentas a qué se dedica tu negocio y te lo propone."
            accion={{ etiqueta: 'Hablar con IAxTi', href: '/ajustes/ia' }}
          />
        )}
        {datos && datos.asistentes.length > 0 && <Secciones datos={datos} onCambio={recargar} />}
        <section id="crear-asistente" aria-labelledby="crear-asistente-titulo" className="scroll-mt-4">
          <h2 id="crear-asistente-titulo" className="font-display text-seccion text-ink">
            Crear un asistente
          </h2>
          <p className="mt-1 text-cuerpo text-body">
            ¿Qué tiene que lograr? También puedes pedírselo a IAxTi conversando.
          </p>
          <Asistente key={version} soloCrear onCreado={() => void cargar()} />
        </section>
        {datos && <Archivados version={version} onRestaurado={recargar} />}
      </div>
    </>
  );
}

interface PropsDeSecciones {
  datos: Datos;
  onCambio: () => void;
}

function Secciones({ datos, onCambio }: PropsDeSecciones) {
  const { asistentes, objetivos, herramientas } = datos;
  const deClientes = asistentes.filter((a) => destinatarioDe(a, objetivos) === 'cliente');
  const delDueno = asistentes.filter((a) => destinatarioDe(a, objetivos) === 'dueño');
  const atiende = deClientes.find((a) => a.atiende) ?? null;
  const otros = deClientes.filter((a) => a !== atiende);
  const archivar = (a: AsistenteDto) => (
    <ArchivarAsistente asistente={a} todos={asistentes} objetivos={objetivos} onListo={onCambio} />
  );

  return (
    <>
      <section aria-labelledby="atienden-titulo" className="flex flex-col gap-4">
        <div>
          <h2 id="atienden-titulo" className="font-display text-seccion text-ink">
            Atienden a tus clientes
          </h2>
          <p className="mt-1 text-cuerpo text-body">Atiende uno a la vez: el que elijas.</p>
        </div>
        {atiende && (
          <Portada
            asistente={atiende}
            objetivos={objetivos}
            herramientas={herramientas[atiende.id]}
            archivar={archivar(atiende)}
          />
        )}
        {!atiende && deClientes.length > 0 && (
          <p className="rounded-tarjeta border border-warn-soft-br bg-warn-soft px-4 py-3 text-sm text-warn-text">
            Ninguno le contesta hoy a tus clientes. Elige cuál con «Que atienda este».
          </p>
        )}
        {otros.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
            {otros.map((a) => (
              <Tarjeta
                key={a.id}
                asistente={a}
                todos={asistentes}
                objetivos={objetivos}
                herramientas={herramientas[a.id]}
                accion={<QueAtiendaEste asistente={a} todos={asistentes} onListo={onCambio} />}
                archivar={archivar(a)}
              />
            ))}
          </div>
        )}
        {deClientes.length === 0 && (
          <p className="text-cuerpo text-body">Ninguno de tus asistentes habla con clientes todavía.</p>
        )}
      </section>

      <section aria-labelledby="ayudan-titulo" className="flex flex-col gap-4">
        <div>
          <h2 id="ayudan-titulo" className="font-display text-seccion text-ink">
            Te ayudan a ti
          </h2>
          <p className="mt-1 text-cuerpo text-body">No hablan con tus clientes: trabajan para ti.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <TarjetaDeIaxti />
          {delDueno.map((a) => (
            <Tarjeta
              key={a.id}
              asistente={a}
              todos={asistentes}
              objetivos={objetivos}
              herramientas={herramientas[a.id]}
              archivar={archivar(a)}
            />
          ))}
        </div>
      </section>
    </>
  );
}

/**
 * El que atiende, en grande: su sello sobre el azul y, al lado, lo que el
 * dueño viene a saber. Es lo único lleno de color de la pantalla.
 */
function Portada({
  asistente,
  objetivos,
  herramientas,
  archivar,
}: {
  asistente: AsistenteDto;
  objetivos: ObjetivoDto[];
  herramientas: HerramientaDto[] | undefined;
  archivar: React.ReactNode;
}) {
  const objetivo = tituloDelObjetivo(asistente, objetivos);
  const puede = loQuePuede(herramientas);
  const grupos = [
    { titulo: 'Mirar', items: puede.filter((h) => !h.escribe) },
    { titulo: 'Dejar algo escrito', items: puede.filter((h) => h.escribe) },
  ].filter((g) => g.items.length > 0);
  const titulo = `asistente-${asistente.id}`;

  return (
    <article
      aria-labelledby={titulo}
      className="grid overflow-hidden rounded-bloque border border-line bg-raised md:grid-cols-[17rem_1fr]"
    >
      <div className="flex items-center justify-center bg-action p-6">
        <MarcaDelAsistente id={asistente.id} nombre={asistente.name} atiende size="portada" />
      </div>
      <div className="flex min-w-0 flex-col gap-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-48">
            <h3 id={titulo} className="break-words font-display text-2xl font-medium text-ink">
              {asistente.name}
            </h3>
            <p className="mt-1 text-cuerpo text-body">
              {[objetivo, aQuienLeHabla('cliente')].filter(Boolean).join(' · ')}
            </p>
          </div>
          <Badge role="good">Atiende a tus clientes</Badge>
        </div>

        <dl className="grid gap-x-6 gap-y-2 text-dato sm:grid-cols-[8rem_1fr]">
          <dt className="text-muted">Cómo trabaja</dt>
          <dd className="text-ink">{comoTrabaja(asistente)}</dd>
          {asistente.objetivoDetalle && (
            <>
              <dt className="text-muted">Lo que busca</dt>
              <dd className="break-words text-ink">{asistente.objetivoDetalle}</dd>
            </>
          )}
        </dl>

        <div className="border-t border-line pt-5">
          <h4 className="text-dato font-medium text-ink">Qué puede hacer</h4>
          {herramientas === undefined ? (
            <p className="mt-2 text-dato text-muted">No pudimos ver qué puede hacer. Revísalo en su página.</p>
          ) : grupos.length === 0 ? (
            <p className="mt-2 text-dato text-body">Todavía no puede hacer nada en el negocio: solo conversa.</p>
          ) : (
            <div className="mt-3 grid gap-5 sm:grid-cols-2">
              {grupos.map((g) => (
                <div key={g.titulo}>
                  <p className="text-rotulo text-muted">{g.titulo}</p>
                  <ul className="mt-2 flex flex-col gap-2">
                    {g.items.map((h) => (
                      <li key={h.nombre} className="flex items-start gap-2 text-dato text-ink">
                        <Check className="mt-0.5 size-4 shrink-0 text-muted" strokeWidth={1.5} aria-hidden />
                        {h.rotulo}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2">
          <Link href={`/ajustes/asistentes/${asistente.id}`} className={ENLACE_SECUNDARIO}>
            Ver y ajustar
          </Link>
          {archivar}
        </div>
      </div>
    </article>
  );
}

function Tarjeta({
  asistente,
  todos,
  objetivos,
  herramientas,
  accion,
  archivar,
}: {
  asistente: AsistenteDto;
  todos: AsistenteDto[];
  objetivos: ObjetivoDto[];
  herramientas: HerramientaDto[] | undefined;
  accion?: React.ReactNode;
  archivar: React.ReactNode;
}) {
  const destinatario = destinatarioDe(asistente, objetivos);
  const estado = estadoDe(asistente, todos, destinatario);
  const objetivo = tituloDelObjetivo(asistente, objetivos);
  const titulo = `asistente-${asistente.id}`;
  return (
    <article aria-labelledby={titulo} className="flex flex-col gap-4 rounded-tarjeta border border-line bg-raised p-5">
      <div className="flex items-start gap-4">
        <MarcaDelAsistente
          id={asistente.id}
          nombre={asistente.name}
          atiende={asistente.atiende}
          apagado={estaApagado(asistente)}
          size="grande"
        />
        <div className="min-w-0 flex-1">
          <h3 id={titulo} className="break-words text-lg font-medium text-ink">
            {asistente.name}
          </h3>
          <p className="text-dato text-body">
            {[objetivo, aQuienLeHabla(destinatario)].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge role={estado.rol}>{estado.texto}</Badge>
            {herramientas !== undefined && (
              <span className="text-dato text-muted">{cuantasCosas(loQuePuede(herramientas).length)}</span>
            )}
          </p>
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {accion}
        <Link href={`/ajustes/asistentes/${asistente.id}`} className={ENLACE_CALLADO}>
          Ver y ajustar
        </Link>
        <span className="sm:ml-auto">{archivar}</span>
      </div>
    </article>
  );
}

/**
 * IAxTi no es una fila de `agents`: es el Agente General, el que arma y
 * ajusta a los demás. Va acá porque es parte del equipo y el dueño tiene que
 * saber que existe; lleva el mismo dibujo que su entrada en el menú y no el
 * isotipo, que en Mesón es solo del marco (ADR-0034).
 */
function TarjetaDeIaxti() {
  return (
    <article aria-labelledby="asistente-iaxti" className="flex flex-col gap-4 rounded-tarjeta border border-line bg-raised p-5">
      <div className="flex items-start gap-4">
      <span
        aria-hidden
        className="flex size-20 shrink-0 items-center justify-center rounded-tarjeta border border-action-soft-br bg-action-soft text-action-text"
      >
        <Bot className="size-8" strokeWidth={1.5} />
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <h3 id="asistente-iaxti" className="text-lg font-medium text-ink">
          IAxTi
        </h3>
        <p className="text-dato text-body">Arma y ajusta tus asistentes cuando se lo pides conversando.</p>
      </div>
      </div>
      <div className="mt-auto border-t border-line pt-3">
        <Link href="/ajustes/ia" className={ENLACE_CALLADO}>
          Hablar con IAxTi
        </Link>
      </div>
    </article>
  );
}

function Esqueleto() {
  return (
    <div className="flex flex-col gap-3" aria-hidden>
      <Skeleton className="h-6 w-56" />
      <Skeleton className="h-72 w-full rounded-tarjeta" />
      <Skeleton className="h-24 w-full rounded-tarjeta" />
    </div>
  );
}
