'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronRight, CircleCheck, CircleDot, GripHorizontal, ListChecks, Settings2, SlidersHorizontal } from 'lucide-react';
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger, MarcaJelly, Skeleton, type BadgeRole, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { getOnboarding, type OnboardingProgress } from '@iaxti/sdk';
import { WidgetsDelInicio } from './inicio/widgets';
import type { WidgetItem } from '../lib/nav';
import { RegistroInicial } from './registro-inicial';
import { OnboardingCostos } from './onboarding-costos';
import { WhatsAppInvitation } from './whatsapp-invitation';
import { AgenteGeneralEnInicio } from './agente-general';
import { useVentanaFlotante } from './ventana-flotante';
import { useConfiguracion } from './configuracion-contexto';
import estilos from './puesta-en-marcha.module.css';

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

function CabeceraInicio({ enMarcha, compacta = false }: { enMarcha: boolean; compacta?: boolean }) {
  const Titulo = compacta ? 'p' : 'h1';
  const IconoEstado = enMarcha ? CircleCheck : CircleDot;
  return (
    <header className={compacta ? estilos.encabezadoCompacto : estilos.encabezado}>
      {compacta ? (
        <IconoEstado className={enMarcha ? 'size-4 shrink-0 text-good-text' : 'size-4 shrink-0 text-muted'} aria-hidden="true" />
      ) : (
        <span className={`${estilos.marca} iaxti-marca-contrastada`} aria-hidden="true">
          <MarcaJelly className={estilos.isotipo} />
        </span>
      )}
      <div>
        <Titulo className={estilos.titulo}>
          {enMarcha ? 'Tu negocio está' : 'Pon tu negocio'} <span>en marcha</span>
        </Titulo>
        {!compacta && <p className={estilos.descripcion}>Conversaciones, clientes y equipo. Todo conectado.</p>}
      </div>
    </header>
  );
}

function InicioConversacional({ panel, guia }: { panel: ReactNode; guia?: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const [viendoGuia, setViendoGuia] = useState(false);
  const accesoGuia = useRef<HTMLButtonElement>(null);
  const volver = useRef<HTMLButtonElement>(null);
  const contenido = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const configuracion = useConfiguracion();
  const { escritorio, disparador, cabecera, prepararFoco, propsVentana, propsCabecera } = useVentanaFlotante('configuracion');

  function mostrarGuia(visible: boolean) {
    setViendoGuia(visible);
    requestAnimationFrame(() => {
      if (visible) contenido.current?.scrollTo({ top: 0 });
      (visible ? volver.current : accesoGuia.current)?.focus();
    });
  }

  function enfocarConfiguracion(evento: Event) {
    if (escritorio) {
      prepararFoco(evento, cabecera.current);
    } else if (titulo.current) {
      evento.preventDefault();
      titulo.current.focus({ preventScroll: true });
    }
  }

  return (
    <div className={estilos.tablero}>
      <AgenteGeneralEnInicio />
      <Dialog open={abierto} modal={!escritorio} onOpenChange={(visible) => {
        setAbierto(visible);
        if (!visible) setViendoGuia(false);
      }}>
        <div className={estilos.accionesPortada}>
          <DialogTrigger asChild>
            <button ref={disparador} type="button" className={estilos.controlConfiguracion} aria-label="Mostrar resumen del negocio">
              <ListChecks aria-hidden="true" /> Resumen del negocio
            </button>
          </DialogTrigger>
          {configuracion && (
            <button
              type="button"
              className={estilos.controlConfiguracion}
              aria-haspopup="dialog"
              aria-expanded={configuracion.destino !== null}
              onClick={(e) => configuracion.abrir('perfil', e.currentTarget)}
            >
              <Settings2 aria-hidden="true" /> Configuración
            </button>
          )}
        </div>
        <DialogContent
          {...propsVentana}
          className={`${estilos.panelMovil}${escritorio ? ` ${estilos.panelFlotante} iaxti-ventana-flotante` : ''}`}
          data-guia={viendoGuia || undefined}
          onOpenAutoFocus={enfocarConfiguracion}
        >
          <div className={`${estilos.tituloPanel}${escritorio ? ' iaxti-ventana-asa' : ''}`} {...propsCabecera}>
            {viendoGuia ? (
              <button ref={volver} type="button" className={estilos.volverConfiguracion} aria-label="Volver al resumen del negocio" onClick={() => mostrarGuia(false)}>
                <ArrowLeft aria-hidden="true" />
              </button>
            ) : <SlidersHorizontal aria-hidden="true" />}
            <DialogTitle ref={titulo} tabIndex={-1} className={estilos.nombrePanel}>{viendoGuia ? 'Puesta en marcha de tu negocio' : 'Resumen del negocio'}</DialogTitle>
            {escritorio && <GripHorizontal className={estilos.asaPanel} aria-hidden="true" />}
          </div>
          <DialogDescription className="sr-only">
            {viendoGuia ? 'Costos, pasos y acciones para el negocio.' : 'Resumen y accesos de tu negocio.'}
          </DialogDescription>
          <div
            ref={contenido}
            className={estilos.panelContenido}
            tabIndex={0}
            role="region"
            aria-label={viendoGuia ? 'Pasos de puesta en marcha' : 'Contenido del resumen'}
          >
            <div hidden={viendoGuia} className={estilos.contenidoConfiguracion}>
              {panel}
              {guia && (
                <button ref={accesoGuia} type="button" className={estilos.accesoPuesta} onClick={() => mostrarGuia(true)}>
                  <span><ListChecks aria-hidden="true" /> Ver puesta en marcha</span>
                  <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                </button>
              )}
            </div>
            {viendoGuia && guia}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Lo que ve quien no puede mirar el estado del negocio.
 *
 * `GET /onboarding` pide `tenant.settings`, que un vendedor no tiene. Un
 * 403 en la portada sería recibirlo con un error por entrar a su propia
 * casa: para él la portada es la bandeja y punto.
 */
function Bienvenida({ widgets = [] }: { widgets?: WidgetItem[] }) {
  return (
    <div className={estilos.pagina}>
      <InicioConversacional panel={(
        <>
          <CabeceraInicio enMarcha compacta />
          <WidgetsDelInicio widgets={widgets} />
        </>
      )} />
    </div>
  );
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
      if (!signal?.aborted && peticion === ultima.current) setError((e as Error).message);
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
  if (error) return <section aria-label="Actualizar puesta en marcha" className={`${estilos.pagina} pulso-panel rounded-tarjeta border border-line bg-raised p-6`}>
    <p role="status" className="text-body">{error}</p>
    <Button variant="secundario" className="mt-4" onClick={() => void cargar()}>Actualizar avance</Button>
  </section>;
  if (!estado) {
    return (
      <div className={`${estilos.pagina} flex flex-col gap-3`}>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const siguiente = estado.pasos.find((p) => p.id === estado.siguiente) ?? null;
  const panel = (
    <>
      <CabeceraInicio enMarcha={estado.completo} compacta />
      {estado.completo && <WidgetsDelInicio widgets={widgets} />}
    </>
  );

  const guia = (
    <div className={estilos.debajo}>
        {!estado.completo && <CabeceraInicio enMarcha={false} />}
        <OnboardingCostos tenant={tenant} />

        {estado.desfase.length > 0 && (
          <div
            role="alert"
            className="flex flex-col gap-1 rounded-campo border border-warn-soft-br bg-warn-soft px-4 py-3 text-sm text-warn-text"
          >
            <span className="font-medium">Esto figura hecho y hoy no está</span>
            <ul className="flex flex-col gap-1">
              {estado.desfase.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>
        )}

        {!estado.completo && <progress aria-label="Pasos obligatorios completados" className="h-2 w-full appearance-none overflow-hidden rounded-boton border-0 bg-rest [&::-webkit-progress-bar]:bg-rest [&::-webkit-progress-value]:bg-action [&::-moz-progress-bar]:bg-action"
          max={Math.max(1, estado.pasos.filter((p) => !p.opcional && !p.bloqueado).length)}
          value={estado.pasos.filter((p) => !p.opcional && !p.bloqueado && p.hecho).length} />}

        <ol className="pulso-step-list">
          {estado.pasos.map((p, indice) => {
            const etiqueta = etiquetaDe(p);
            const esSiguiente = p.id === estado.siguiente;
            return (
              <li
                key={p.id}
                data-next={esSiguiente}
                className="pulso-step flex flex-wrap items-start justify-between gap-4 pulso-panel rounded-tarjeta border border-line bg-raised"
              >
                <div className="pulso-step-heading">
                <span className="pulso-step-number" aria-hidden="true">{String(indice + 1).padStart(2, '0')}</span>
                <div className="flex flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">{p.titulo}</span>
                    <Badge role={etiqueta.rol}>{etiqueta.texto}</Badge>
                  </span>
                  <span className="max-w-prose text-sm text-body">
                    {p.bloqueado
                      ? 'Este paso no aplica a tu plan: el módulo que lo resuelve está apagado.'
                      : p.ayuda}
                  </span>
                  {p.detalle && <span className="text-xs text-muted">{p.detalle}</span>}
                  {p.hecho && p.fuente === 'historial' && (
                    // No es lo mismo "lo comprobamos" que "quedó anotado".
                    <span className="text-xs text-muted">Quedó anotado; no lo comprobamos ahora.</span>
                  )}
                </div>
                </div>
                {p.id === 'whatsapp_connected' && !p.hecho && !p.bloqueado && <WhatsAppInvitation tenant={tenant} primary={esSiguiente}/>}
                {p.ruta && p.id !== 'whatsapp_connected' && !p.hecho && !p.bloqueado && (
                  <Link href={p.ruta}>
                    <Button variant={esSiguiente ? 'primario' : 'fantasma'} size="chico">
                      {esSiguiente ? 'Hacerlo ahora' : 'Ir'}
                    </Button>
                  </Link>
                )}
              </li>
            );
          })}
        </ol>

        {estado.completo && (
          <div className="pulso-panel rounded-tarjeta border border-line bg-raised p-5">
            <p className="text-sm text-body">
              Lo que sigue ya no es puesta en marcha: es atender. Los mensajes de tus clientes llegan a
              la bandeja.
            </p>
            <Link href="/bandeja" className="mt-4 inline-block">
              <Button variant="primario">Ir a la bandeja</Button>
            </Link>
          </div>
        )}

        {!estado.completo && siguiente?.ruta && (
          <p className="text-xs text-muted">
            Lo siguiente: {siguiente.titulo.toLowerCase()}.
          </p>
        )}
    </div>
  );

  return (
    <section aria-label="Puesta en marcha de tu negocio" className={estilos.pagina}>
      {estado.completo ? <InicioConversacional panel={panel} guia={guia} /> : guia}
    </section>
  );
}
