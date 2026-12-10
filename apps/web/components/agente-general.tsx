'use client';

/**
 * El Agente General en su popup, desde cualquier pantalla (#493, ADR-0025).
 *
 * De 505 líneas quedaron estas (#1129): el hilo se fue a `agente/estado.tsx`
 * y la conversación a `agente/conversacion.tsx`, porque ahora también vive
 * incrustada arriba de «Tu asistente» — que es la pantalla que ADR-0025 dice
 * que TIENE que ser esta conversación.
 *
 * Las dos son la MISMA: mismo hilo, mismo agente. Hablar acá y abrir la
 * pantalla continúa lo mismo, y al revés. Dos chats con IAxTi que no se
 * acuerdan uno del otro serían dos asistentes con dos memorias.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize, Minimize, Minus } from 'lucide-react';
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@iaxti/ui/react';
import { Conversacion } from './agente/conversacion';
import { DestelloDelAsistente } from './agente/destello-del-asistente';
import { SenalDeLaIa } from './agente/senal-de-la-ia';
import { useAgente } from './agente/estado';
import { useConfiguracion } from './configuracion-contexto';
import { useVentanaFlotante } from './ventana-flotante';

export function AgenteGeneral({
  enBarra = false,
  soloDisparador = false,
  soloDialogo = false,
  nombrePantalla = 'Inicio',
  alAbrir,
}: { enBarra?: boolean; soloDisparador?: boolean; soloDialogo?: boolean; nombrePantalla?: string; alAbrir?: () => void } = {}) {
  const { abierto, setAbierto, iaRota } = useAgente();
  const campo = useRef<HTMLTextAreaElement>(null);
  const configuracion = useConfiguracion();
  const [minimizado, setMinimizado] = useState<{ contenedor: HTMLElement | null } | null>(null);
  const [apertura, setApertura] = useState<'normal' | 'configuracion' | null>(null);
  const origenDeConfiguracion = useRef<HTMLElement | null>(null);
  const { escritorio, disparador, cabecera, prepararFoco, propsVentana, propsCabecera, propsRedimension, alternarTamano, ampliada } =
    useVentanaFlotante('asistente');

  useEffect(() => {
    if (soloDisparador) return;
    if (!abierto) {
      setApertura(null);
    } else if (apertura === null) {
      const desdeConfiguracion = configuracion?.estaAbierta() ?? false;
      const foco = document.activeElement;
      if (desdeConfiguracion && foco instanceof HTMLElement && foco.closest('[role="dialog"]')) {
        origenDeConfiguracion.current = foco;
      } else if (!desdeConfiguracion || !origenDeConfiguracion.current?.isConnected) {
        origenDeConfiguracion.current = null;
      }
      setApertura(desdeConfiguracion ? 'configuracion' : 'normal');
      setMinimizado(null);
    }
  }, [abierto, apertura, configuracion, soloDisparador]);

  function mostrar() {
    setMinimizado(null);
    alAbrir?.();
    setAbierto(true);
  }

  const acceso = (
    <Button
      ref={disparador}
      variant="fantasma"
      className={enBarra ? 'pulso-fila-de-barra pulso-topbar-pill iaxti-asistente-superior' : 'pulso-topbar-pill iaxti-asistente-superior w-11 px-0 sm:w-auto sm:px-6'}
      onClick={mostrar}
      aria-keyshortcuts="Control+i Meta+i"
      aria-label="Pedirle algo a IAxTi"
    >
      <DestelloDelAsistente />
      {enBarra
        ? <span className="pulso-fila-texto">Pídeselo a IAxTi</span>
        : <span className="hidden sm:inline">Pídeselo a IAxTi</span>}
    </Button>
  );

  if (soloDisparador) return acceso;

  // Se decide al abrir: Configuración también puede quedar por delante de
  // un asistente de escritorio que ya estaba abierto.
  const sobreConfiguracion = apertura === 'configuracion';
  const modal = !escritorio || sobreConfiguracion;
  const restaurar = (
    <button type="button" className="iaxti-asistente-minimizado" aria-label="Restaurar asistente" onClick={mostrar}>
      <DestelloDelAsistente />
    </button>
  );

  return (
    <>
      <Dialog open={abierto && apertura !== null} onOpenChange={setAbierto} modal={modal}>
        {!soloDialogo && acceso}
        <DialogContent
          {...propsVentana}
          aria-modal={modal}
          data-sobre-configuracion={sobreConfiguracion || undefined}
          onInteractOutside={sobreConfiguracion ? undefined : propsVentana.onInteractOutside}
          onKeyDown={sobreConfiguracion ? undefined : propsVentana.onKeyDown}
          className={`pulso-entrada iaxti-asistente flex min-h-0 flex-col gap-0 p-0 ${escritorio
            ? 'iaxti-asistente-flotante iaxti-ventana-flotante'
            : 'max-h-[min(82dvh,640px)] w-[calc(100vw-24px)] max-w-2xl'}`}
          overlayClassName={sobreConfiguracion ? 'pulso-dialog-velo iaxti-asistente-velo' : 'pulso-dialog-velo'}
          onOpenAutoFocus={(evento) => prepararFoco(evento, (iaRota ? null : campo.current) ?? cabecera.current)}
          onCloseAutoFocus={(evento) => {
            const origen = origenDeConfiguracion.current;
            if (origen?.isConnected && origen.getClientRects().length) {
              evento.preventDefault();
              origen.focus({ preventScroll: true });
            } else {
              propsVentana.onCloseAutoFocus(evento);
            }
          }}
        >
          <div className="flex min-w-0 shrink-0 flex-col gap-3 border-b border-line px-4 py-4 sm:px-6">
            <div {...propsCabecera} className={escritorio ? 'iaxti-ventana-asa' : undefined}>
              <div className="iaxti-asistente-identidad">
                <DestelloDelAsistente />
                <DialogTitle>Pídeselo a IAxTi</DialogTitle>
              </div>
              <div className="iaxti-asistente-introduccion">
                <DialogDescription className="leading-relaxed">
                  Consulta tu negocio y revisa las propuestas antes de aplicarlas.
                </DialogDescription>
              </div>
            </div>
            {escritorio && (
              <div className="iaxti-asistente-controles">
                <button type="button" aria-label="Minimizar asistente"
                  onClick={() => {
                    const origen = origenDeConfiguracion.current;
                    setMinimizado({ contenedor: origen?.closest<HTMLElement>('[role="dialog"]') ?? null });
                    setAbierto(false);
                  }}>
                  <Minus aria-hidden />
                </button>
                <button type="button" aria-label={ampliada ? 'Reducir asistente' : 'Ampliar asistente'} onClick={alternarTamano}>
                  {ampliada ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
                </button>
              </div>
            )}
            <dl className="iaxti-asistente-contexto flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1" aria-label="Contexto de pantalla">
              <dt className="text-rotulo text-muted">Pantalla abierta</dt>
              <dd className="text-dato font-medium text-ink">{nombrePantalla}</dd>
            </dl>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {iaRota && (
              <div className="px-4 pt-3 sm:px-6">
                <SenalDeLaIa compacto alNavegar={() => setAbierto(false)} />
              </div>
            )}
            <Conversacion campoPropio={campo} flotante />
          </div>
          {escritorio && (
            <div {...propsRedimension} className="iaxti-asistente-redimension" role="group" tabIndex={0}
              aria-label="Cambiar tamaño del asistente" aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
              title="Arrastra esta esquina o usa las flechas para ajustar el tamaño" />
          )}
        </DialogContent>
      </Dialog>
      {escritorio && minimizado && !abierto && (
        minimizado.contenedor?.isConnected && configuracion?.destino
          ? createPortal(restaurar, minimizado.contenedor)
          : restaurar
      )}
    </>
  );
}
