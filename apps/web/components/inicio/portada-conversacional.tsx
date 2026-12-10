'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowUp, ChevronRight, GripHorizontal, Inbox, ListChecks, Settings2, SlidersHorizontal } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger, EncabezadoDePagina, Skeleton, Textarea } from '@iaxti/ui/react';
import { useArranque } from '../arranque';
import { useConfiguracion } from '../configuracion-contexto';
import { Conversacion } from '../agente/conversacion';
import { useAgente } from '../agente/estado';
import { SenalDeLaIa } from '../agente/senal-de-la-ia';
import { useVentanaFlotante } from '../ventana-flotante';
import { SugerenciaDeInicio } from './sugerencia-de-inicio';
import estilos from './portada-conversacional.module.css';

type VistaResumen = 'resumen' | 'guia';

function AsistenteDeInicio({ puedeDiagnosticar }: { puedeDiagnosticar: boolean }) {
  const {
    abierto, iaRota, pedirDiagnostico, pedirSugerencias, pensando, preguntar, setTexto, sugerencias, texto, turnos,
  } = useAgente();
  const [editando, setEditando] = useState(false);
  const campoInicio = useRef<HTMLTextAreaElement>(null);
  const enfocarDespuesDeEnviar = useRef(false);
  const hayHilo = turnos.length > 0;

  useEffect(() => {
    if (!puedeDiagnosticar) return;
    const consulta = new AbortController();
    pedirDiagnostico(consulta.signal);
    return () => consulta.abort();
  }, [pedirDiagnostico, puedeDiagnosticar]);

  useEffect(() => {
    if (!hayHilo && !abierto && !iaRota) pedirSugerencias();
  }, [abierto, hayHilo, iaRota, pedirSugerencias]);

  useEffect(() => {
    if (!hayHilo) return;
    setEditando(false);
    if (!abierto && enfocarDespuesDeEnviar.current) {
      enfocarDespuesDeEnviar.current = false;
      campoInicio.current?.focus({ preventScroll: true });
    }
  }, [abierto, hayHilo]);

  function enviar(consulta: string) {
    if (iaRota || pensando || !consulta.trim()) return;
    enfocarDespuesDeEnviar.current = true;
    void preguntar(consulta, campoInicio.current);
  }

  return (
    <section
      aria-label="Asistente de IAxTi"
      className={estilos.asistente}
      data-hilo={hayHilo || undefined}
      inert={abierto || undefined}
    >
      <div className={estilos.espacio}>
        <EncabezadoDePagina
          className={estilos.saludo}
          titulo={hayHilo ? 'Asistente de IAxTi' : '¿Por dónde partimos?'}
          apoyo={hayHilo ? undefined : 'Pregunta por tus conversaciones, pendientes y resultados.'}
        />

        {hayHilo ? (
          !abierto && <div className={estilos.historial}>
            <SenalDeLaIa />
            <Conversacion alto="min-h-0 flex-1" campoPropio={campoInicio} />
          </div>
        ) : (
          <div
            className={estilos.compositor}
            onFocus={() => setEditando(true)}
            onBlur={(evento) => {
              if (!evento.currentTarget.contains(evento.relatedTarget)) setEditando(false);
            }}
          >
            <form className={estilos.formulario} onSubmit={(evento) => {
              evento.preventDefault();
              enviar(texto);
            }}>
              <Textarea
                ref={campoInicio}
                rows={1}
                aria-label="Pídele algo a IAxTi"
                placeholder={iaRota ? '' : 'Escribe tu consulta…'}
                className={estilos.campo}
                value={texto}
                readOnly={iaRota}
                onChange={(evento) => setTexto(evento.target.value)}
                onKeyDown={(evento) => {
                  if (evento.key === 'Enter' && !evento.shiftKey && !evento.nativeEvent.isComposing) {
                    evento.preventDefault();
                    enviar(texto);
                  }
                }}
              />
              <button
                type="submit"
                aria-label="Enviar"
                className={estilos.enviar}
                disabled={iaRota || pensando || !texto.trim()}
              >
                <ArrowUp aria-hidden="true" />
              </button>
            </form>
            <SenalDeLaIa compacto />
            {!iaRota && sugerencias && sugerencias.length > 0 && (
              <SugerenciaDeInicio
                sugerencias={sugerencias}
                pausa={abierto || editando || Boolean(texto)}
                onElegir={enviar}
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function PortadaConversacional({ resumen, guia }: { resumen: ReactNode; guia?: ReactNode }) {
  const { arranque, error } = useArranque();
  const configuracion = useConfiguracion();
  const configuracionAbierta = Boolean(configuracion?.destino);
  const [vista, setVista] = useState<VistaResumen | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const contenido = useRef<HTMLDivElement>(null);
  const accesoGuia = useRef<HTMLButtonElement>(null);
  const volver = useRef<HTMLButtonElement>(null);
  const {
    escritorio, disparador, cabecera, prepararFoco, propsVentana, propsCabecera,
  } = useVentanaFlotante('configuracion');
  const habilitado = Boolean(
    arranque?.permisos?.includes('agents.use') && arranque.modulos.some(({ id }) => id === 'agents'),
  );
  const puedeDiagnosticar = arranque?.permisos?.includes('tenant.read') ?? false;
  const viendoGuia = vista === 'guia';

  useEffect(() => {
    if (configuracionAbierta) setVista(null);
  }, [configuracionAbierta]);

  function cambiarVista(siguiente: VistaResumen) {
    setVista(siguiente);
    requestAnimationFrame(() => {
      contenido.current?.scrollTo({ top: 0 });
      (siguiente === 'guia' ? volver.current : accesoGuia.current)?.focus({ preventScroll: true });
    });
  }

  return (
    <div className={estilos.portada}>
      <Dialog
        open={vista !== null && !configuracionAbierta}
        onOpenChange={(visible) => setVista(visible ? 'resumen' : null)}
        modal={!escritorio}
      >
        <div className={estilos.acciones}>
          {!guia && (
            <Link href="/bandeja" aria-label="Ir a la bandeja" className={estilos.accionPortada}>
              <Inbox aria-hidden="true" /> Bandeja
            </Link>
          )}
          <DialogTrigger asChild>
            <button
              ref={disparador}
              type="button"
              aria-label="Mostrar resumen del negocio"
              className={estilos.accionPortada}
            >
              <ListChecks aria-hidden="true" /> Resumen del negocio
            </button>
          </DialogTrigger>
          {configuracion && (
            <button
              type="button"
              className={estilos.accionPortada}
              aria-haspopup="dialog"
              aria-expanded={configuracionAbierta}
              onClick={(evento) => {
                if (configuracion.abrir('perfil', evento.currentTarget)) setVista(null);
              }}
            >
              <Settings2 aria-hidden="true" /> Configuración
            </button>
          )}
        </div>

        <DialogContent
          {...propsVentana}
          className={`${estilos.panel}${escritorio ? ` ${estilos.flotante} iaxti-ventana-flotante` : ''}`}
          data-guia={viendoGuia || undefined}
          onOpenAutoFocus={(evento) => {
            if (escritorio) {
              prepararFoco(evento, cabecera.current);
            } else if (titulo.current) {
              evento.preventDefault();
              titulo.current.focus({ preventScroll: true });
            }
          }}
        >
          <div
            className={`${estilos.cabeceraPanel}${escritorio ? ' iaxti-ventana-asa' : ''}`}
            {...propsCabecera}
            aria-label={escritorio ? 'Mover el resumen del negocio con las flechas' : undefined}
          >
            {viendoGuia ? (
              <button
                ref={volver}
                type="button"
                className={estilos.volver}
                aria-label="Volver al resumen del negocio"
                onClick={() => cambiarVista('resumen')}
              >
                <ArrowLeft size={16} aria-hidden="true" />
              </button>
            ) : <SlidersHorizontal size={16} aria-hidden="true" />}
            <DialogTitle ref={titulo} tabIndex={-1} className={estilos.tituloPanel}>
              {viendoGuia ? 'Puesta en marcha de tu negocio' : 'Resumen del negocio'}
            </DialogTitle>
            {escritorio && <GripHorizontal size={16} className={estilos.asa} aria-hidden="true" />}
          </div>
          <DialogDescription className="sr-only">
            {viendoGuia ? 'Costos, pasos y acciones de puesta en marcha.' : 'Información y accesos de tu negocio.'}
          </DialogDescription>
          <div
            ref={contenido}
            className={estilos.contenidoPanel}
            role="region"
            tabIndex={0}
            aria-label={viendoGuia ? 'Guía de puesta en marcha' : 'Contenido del resumen'}
          >
            <div className={estilos.resumen} hidden={viendoGuia}>
              {resumen}
              {guia && (
                <button ref={accesoGuia} type="button" className={estilos.accesoGuia} onClick={() => cambiarVista('guia')}>
                  <ListChecks size={16} aria-hidden="true" /> Ver puesta en marcha
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              )}
            </div>
            {viendoGuia && guia}
          </div>
        </DialogContent>
      </Dialog>

      {habilitado ? <AsistenteDeInicio puedeDiagnosticar={puedeDiagnosticar} /> : (
        <section className={estilos.asistente}>
          <div className={estilos.espacio}>
            {!arranque && !error ? (
              <div role="status" aria-label="Cargando inicio" className={estilos.silueta}>
                <Skeleton className="h-10 w-3/4" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : (
              <EncabezadoDePagina
                className={estilos.saludo}
                titulo={guia ? 'Tu negocio está en marcha' : 'Todo lo que llega, en un solo lugar'}
                apoyo="Cada mensaje de tu negocio entra a la bandeja con su contacto y su historia."
              />
            )}
          </div>
        </section>
      )}
    </div>
  );
}
