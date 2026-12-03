'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Badge, Button, EncabezadoDePagina, EstadoVacio, Skeleton, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from '../tenant-switcher';
import { apiFetch, avisoDe, type Aviso } from '../../lib/api';
import { AsistenteFijo } from '../selector-de-asistente';
import { QuePuedeHacer } from '../que-puede-hacer';
import { ModoAutonomo } from '../modo-autonomo';
import { LogroDelObjetivo } from '../logro-del-objetivo';
import { Evaluaciones } from '../evaluaciones';
import { ArchivarAsistente } from './archivar-asistente';
import { Historial } from './historial';
import { MarcaDelAsistente } from './marca-del-asistente';
import { QueAtiendaEste } from './que-atienda-este';
import {
  aQuienLeHabla,
  comoTrabaja,
  destinatarioDe,
  estaApagado,
  estadoDe,
  tituloDelObjetivo,
  type AsistenteDto,
  type ObjetivoDto,
} from './textos';

/**
 * La página de UN asistente (#1429): solo lo suyo.
 *
 * Los bloques son los mismos que vivían mezclados en `/ajustes/ia/detalle`
 * —qué puede hacer, cuándo contesta solo y cómo habla, su objetivo, si
 * mejoró o empeoró—, montados dentro de `AsistenteFijo`: ninguno se copia, y
 * ninguno muestra el selector, porque la página ya dice de quién es.
 */
export function FichaDelAsistente({ id }: { id: string }) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const router = useRouter();
  const [asistentes, setAsistentes] = useState<AsistenteDto[] | null>(null);
  const [objetivos, setObjetivos] = useState<ObjetivoDto[]>([]);
  const [error, setError] = useState<Aviso | null>(null);
  // Cambia cuando «Que atienda este» deja a otro atendiendo: los bloques de
  // abajo se vuelven a montar y leen el modo nuevo, no el de antes.
  const [version, setVersion] = useState(0);

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      const [lista, cat] = await Promise.all([
        apiFetch<AsistenteDto[]>(config, session, tenant, '/agents'),
        apiFetch<ObjetivoDto[]>(config, session, tenant, '/agents/objetivos').catch(() => []),
      ]);
      setAsistentes(lista);
      setObjetivos(cat);
      setError(null);
    } catch (err) {
      setError(avisoDe(err));
    }
  }, [config, session, tenant]);

  useEffect(() => void cargar(), [cargar]);

  const volver = (
    <Link
      href="/ajustes/asistentes"
      className="mb-4 inline-flex h-11 items-center gap-2 rounded-boton px-2 text-sm text-body transition-colors hover:bg-rest"
    >
      <ArrowLeft className="size-4" strokeWidth={1.5} aria-hidden />
      Tus asistentes
    </Link>
  );

  if (error && !asistentes) {
    return (
      <>
        {volver}
        <div role="alert" className="flex max-w-seccion flex-col items-start gap-3 rounded-tarjeta border border-bad-soft-br bg-bad-soft p-4">
          <p className="text-sm text-bad-text">
            No pudimos cargar este asistente. {error.texto}
            {error.rastro && <span className="dato mt-1 block break-all text-xs">{error.rastro}</span>}
          </p>
          <Button variant="secundario" size="chico" onClick={() => void cargar()}>
            Reintentar
          </Button>
        </div>
      </>
    );
  }

  if (!asistentes) {
    return (
      <>
        {volver}
        <div className="flex max-w-seccion flex-col gap-3" aria-hidden>
          <Skeleton className="h-14 w-72" />
          <Skeleton className="h-48 w-full rounded-tarjeta" />
        </div>
      </>
    );
  }

  const asistente = asistentes.find((a) => a.id === id);
  if (!asistente) {
    return (
      <>
        {volver}
        <EstadoVacio
          className="max-w-seccion"
          titulo="No encontramos ese asistente"
          descripcion="Puede que esté archivado o que sea de otro negocio. En tus asistentes están todos los de este."
          accion={{ etiqueta: 'Volver a tus asistentes', href: '/ajustes/asistentes' }}
        />
      </>
    );
  }

  const destinatario = destinatarioDe(asistente, objetivos);
  const estado = estadoDe(asistente, asistentes, destinatario);
  const objetivo = tituloDelObjetivo(asistente, objetivos);
  const puedeAtender = destinatario === 'cliente' && !asistente.atiende;

  return (
    <>
      {volver}
      {/* El título va en el encabezado de siempre (#1323); la marca va en la
          credencial de abajo, junto a lo que dice quién es. */}
      <EncabezadoDePagina
        rotulo="Asistente"
        titulo={asistente.name}
        apoyo={[objetivo, aQuienLeHabla(destinatario)].filter(Boolean).join(' · ')}
        accion={
          puedeAtender ? (
            <QueAtiendaEste
              asistente={asistente}
              todos={asistentes}
              variante="primario"
              onListo={() => {
                void cargar();
                setVersion((v) => v + 1);
              }}
            />
          ) : undefined
        }
      />
      <section aria-label={`Quién es ${asistente.name}`} className="mb-6 flex max-w-seccion flex-wrap items-start gap-5 rounded-tarjeta border border-line bg-raised p-5">
        <MarcaDelAsistente
          id={asistente.id}
          nombre={asistente.name}
          atiende={asistente.atiende}
          apagado={estaApagado(asistente)}
          size="grande"
        />
        <div className="flex min-w-0 flex-1 basis-56 flex-col gap-3">
          <dl className="grid gap-x-6 gap-y-2 text-dato sm:grid-cols-[8rem_1fr]">
            <dt className="text-muted">Estado</dt>
            <dd>
              <Badge role={estado.rol}>{estado.texto}</Badge>
            </dd>
            <dt className="text-muted">Cómo trabaja</dt>
            <dd className="text-ink">{comoTrabaja(asistente)}</dd>
            {asistente.objetivoDetalle && (
              <>
                <dt className="text-muted">Lo que busca</dt>
                <dd className="text-ink">{asistente.objetivoDetalle}</dd>
              </>
            )}
          </dl>
          <p className="text-dato text-body">
            Para cambiar cómo habla o qué sabe,{' '}
            <Link href="/ajustes/ia" className="font-medium text-action-text underline-offset-2 hover:underline">
              pídeselo a IAxTi
            </Link>
            .
          </p>
        </div>
        <ArchivarAsistente
          asistente={asistente}
          todos={asistentes}
          objetivos={objetivos}
          onListo={() => router.push('/ajustes/asistentes')}
        />
      </section>

      <Historial
        id={asistente.id}
        nombre={asistente.name}
        onVuelta={() => {
          void cargar();
          setVersion((v) => v + 1);
        }}
      />

      <AsistenteFijo key={version} id={asistente.id}>
        <QuePuedeHacer />
        <ModoAutonomo />
        <LogroDelObjetivo />
        <div className="mt-6">
          <Evaluaciones />
        </div>
      </AsistenteFijo>
    </>
  );
}
