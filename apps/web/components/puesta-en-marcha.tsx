'use client';

import { mensajeDeError } from '../lib/api';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, EncabezadoDePagina, Skeleton, type BadgeRole, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { getOnboarding, type OnboardingProgress } from '@iaxti/sdk';
import { WidgetsDelInicio } from './inicio/widgets';
import { PortadaConversacional } from './inicio/portada-conversacional';
import type { WidgetItem } from '../lib/nav';
import { RegistroInicial } from './registro-inicial';
import { OnboardingCostos } from './onboarding-costos';

// La puesta en marcha (#56, SPEC §7).
//
// El estado ya se calculaba entero —cada paso lo responde su módulo, con lo
// que hay HOY y no solo con lo que la columna recuerda— y moría en un JSON
// que no consumía nadie. La portada mostraba un estado vacío fijo que decía
// lo mismo sin importar cómo iba el negocio.
//
// Lo que más importa mostrar es `desfase`: la columna no retrocede por
// diseño, así que un paso marcado de más se queda marcado para siempre. El
// servidor ya detecta cuándo eso pasa; sin pantalla, el negocio cree que
// tiene WhatsApp conectado porque alguna vez lo estuvo.

type PasoDto = OnboardingProgress['pasos'][number];

function etiquetaDe(p: PasoDto): { texto: string; rol: BadgeRole } {
  if (p.bloqueado) return { texto: 'No aplica', rol: 'neutral' };
  if (p.hecho) return { texto: 'Listo', rol: 'good' };
  if (p.opcional) return { texto: 'Opcional', rol: 'info' };
  return { texto: 'Pendiente', rol: 'warn' };
}

/**
 * Lo que ve quien no puede mirar el estado del negocio.
 *
 * `GET /onboarding` pide `tenant.settings`, que un vendedor no tiene. Un
 * 403 en la portada sería recibirlo con un error por entrar a su propia
 * casa: para él la portada es la bandeja y punto.
 */
function Bienvenida({ widgets = [] }: { widgets?: WidgetItem[] }) {
  return <PortadaConversacional resumen={<WidgetsDelInicio widgets={widgets} />} />;
}

export function PuestaEnMarcha({ widgets = [] }: { widgets?: WidgetItem[] }) {
  const tenant = useSelectedTenant();
  return tenant ? (
    <AvanceDelNegocio key={tenant} tenant={tenant} widgets={widgets} />
  ) : (
    <RegistroInicial />
  );
}

function AvanceDelNegocio({ tenant, widgets }: { tenant: string; widgets: WidgetItem[] }) {
  const { config, session } = useSession();
  const [estado, setEstado] = useState<OnboardingProgress | null | undefined>();
  const [error, setError] = useState<string | null>(null);
  const ultima = useRef(0);
  const cargar = useCallback(async (signal?: AbortSignal) => {
    if (!session) return;
    const peticion = ++ultima.current;
    try {
      const avance = await getOnboarding({ apiUrl: config.apiUrl, token: session.access_token, tenantId: tenant }, signal);
      if (peticion === ultima.current) { setEstado(avance); setError(null); }
    } catch (e) {
      if (!signal?.aborted && peticion === ultima.current) setError(mensajeDeError(e));
    }
  }, [config.apiUrl, session, tenant]);

  useEffect(() => {
    const controller = new AbortController();
    void cargar(controller.signal);
    const actualizar = () => void cargar(controller.signal);
    window.addEventListener('focus', actualizar);
    return () => { controller.abort(); ultima.current++; window.removeEventListener('focus', actualizar); };
  }, [cargar]);

  if (estado === null) return <Bienvenida widgets={widgets} />;
  if (error) return <section aria-label="Actualizar puesta en marcha" className="pulso-panel rounded-tarjeta border border-line bg-raised p-6">
    <p role="status" className="text-body">{error}</p>
    <Button variant="secundario" className="mt-4" onClick={() => void cargar()}>Actualizar avance</Button>
  </section>;
  if (!estado) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const obligatorios = estado.pasos.filter((p) => !p.opcional && !p.bloqueado);
  const realizados = obligatorios.filter((p) => p.hecho).length;
  const faltan = obligatorios.length - realizados;
  const siguiente = estado.completo ? null : estado.pasos.find((p) => p.id === estado.siguiente);
  const pasos = siguiente
    ? [siguiente, ...estado.pasos.filter((p) => p.id !== siguiente.id)]
    : estado.pasos;

  const desfase = estado.desfase.length > 0 && (
    <div
      role="alert"
      className="flex flex-col gap-1 rounded-campo border border-warn-soft-br bg-warn-soft px-4 py-3 text-sm text-warn-text"
    >
      <span className="font-medium">Esto figura hecho y hoy no está</span>
      <ul className="flex flex-col gap-1">
        {estado.desfase.map((d) => <li key={d}>{d}</li>)}
      </ul>
    </div>
  );
  const guia = (
    <section aria-label="Puesta en marcha de tu negocio" className="turno-arranque">
      <div className="turno-arranque-cabecera">
        {estado.completo ? (
          <div>
            <h2 className="font-display text-seccion font-semibold text-ink">Tu negocio está en marcha</h2>
            <p className="text-sm text-body">Las conversaciones de tus clientes llegan a la bandeja.</p>
            <Link href="/bandeja" className="inline-flex min-h-11 items-center text-sm font-medium text-action-text hover:underline">Ir a la bandeja</Link>
          </div>
        ) : (
          <>
            <EncabezadoDePagina
              titulo="Pon tu negocio en marcha"
              apoyo={faltan === 1
                ? 'Te falta un paso para empezar a atender.'
                : `Te faltan ${faltan} pasos para empezar a atender.`}
              className="mb-0"
            />
            <div className="turno-avance">
              <p id="turno-avance-etiqueta"><strong className="turno-numero">{realizados}/{obligatorios.length}</strong> pasos obligatorios completados</p>
              <progress aria-labelledby="turno-avance-etiqueta" max={Math.max(1, obligatorios.length)} value={realizados} />
            </div>
          </>
        )}
      </div>

      {desfase}

      <ol aria-label="Pasos de puesta en marcha" className="turno-tareas">
        {pasos.map((paso) => <PasoDeArranque key={paso.id} paso={paso} siguiente={paso.id === siguiente?.id} />)}
      </ol>

      <OnboardingCostos tenant={tenant} />
    </section>
  );

  return estado.completo ? (
    <PortadaConversacional
      guia={guia}
      resumen={(
        <>
          <h2 className="text-sm font-semibold text-ink">Tu negocio está en marcha</h2>
          {desfase}
          <Link href="/bandeja" className="inline-flex min-h-11 items-center text-sm font-medium text-action-text hover:underline">Ir a la bandeja</Link>
          {estado.completo && <WidgetsDelInicio widgets={widgets} />}
        </>
      )}
    />
  ) : guia;
}

function PasoDeArranque({ paso: p, siguiente }: { paso: PasoDto; siguiente: boolean }) {
  const etiqueta = etiquetaDe(p);
  return (
    <li className="turno-tarea" data-next={siguiente}>
      <h2>{p.titulo}</h2>
      <div className="turno-tarea-estado"><Badge role={etiqueta.rol}>{etiqueta.texto}</Badge></div>
      <div className="turno-tarea-texto">
        <p>{p.bloqueado ? 'El módulo que resuelve este paso está apagado.' : p.ayuda}</p>
        {p.detalle && <p className="turno-tarea-nota">{p.detalle}</p>}
        {p.hecho && p.fuente === 'historial' && p.id !== 'registered' && (
          <p className="turno-tarea-nota">Quedó anotado; no lo comprobamos ahora.</p>
        )}
        {p.id === 'whatsapp_connected' && !p.hecho && !p.bloqueado && (
          <p className="turno-tarea-nota">
            Te llevamos a Meta para autorizarlo; tu número sigue en tu teléfono. Este paso se marca solo al conectar.
          </p>
        )}
      </div>
      {p.ruta && !p.hecho && !p.bloqueado && (
        <div className="turno-tarea-enlaces">
          <Link
            href={p.ruta}
            className={`inline-flex min-h-11 items-center rounded-boton px-4 text-sm font-medium ${siguiente ? 'bg-action text-action-contrast hover:bg-action-hover' : 'text-action-text hover:bg-rest'}`}
          >
            {siguiente ? 'Hacerlo ahora' : 'Ir'}
          </Link>
          {p.id === 'configured' && (
            <Link href="/ajustes/asistentes#crear-asistente" className="inline-flex min-h-11 items-center rounded-boton px-3 text-sm text-action-text hover:bg-rest">
              Configurar manualmente
            </Link>
          )}
        </div>
      )}
    </li>
  );
}
