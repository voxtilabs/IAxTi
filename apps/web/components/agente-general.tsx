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
import { Maximize2, Minimize2, Minus, Sparkles } from 'lucide-react';
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@iaxti/ui/react';
import { Conversacion } from './agente/conversacion';
import { SenalDeLaIa } from './agente/senal-de-la-ia';
import { useAgente } from './agente/estado';
import { useConfiguracion } from './configuracion-contexto';
import { useVentanaFlotante } from './ventana-flotante';

export function AgenteGeneral({
  enBarra = false,
  soloDisparador = false,
  soloDialogo = false,
  alAbrir,
}: { enBarra?: boolean; soloDisparador?: boolean; soloDialogo?: boolean; alAbrir?: () => void } = {}) {
  const { abierto, setAbierto, iaRota } = useAgente();
  const campo = useRef<HTMLTextAreaElement>(null);
  const configuracion = useConfiguracion();
  const [minimizado, setMinimizado] = useState(false);
  const estabaAbierto = useRef(false);
  const { escritorio, disparador, cabecera, prepararFoco, propsVentana, propsCabecera, alternarTamano, ampliada } =
    useVentanaFlotante('asistente');

  useEffect(() => {
    if (!soloDisparador && abierto && !estabaAbierto.current) {
      if (configuracion?.estaAbierta()) configuracion.cederAlAsistente();
      setMinimizado(false);
    }
    estabaAbierto.current = abierto;
  }, [abierto, configuracion, soloDisparador]);

  function mostrar() {
    setMinimizado(false);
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
      <Sparkles aria-hidden className="iaxti-asistente-destello size-4" />
      {enBarra
        ? <span className="pulso-fila-texto">Pídeselo a IAxTi</span>
        : <span className="hidden sm:inline">Pídeselo a IAxTi</span>}
    </Button>
  );

  if (soloDisparador) return acceso;

  return (
    <>
      <Dialog open={abierto} onOpenChange={setAbierto} modal={!escritorio}>
        {!soloDialogo && acceso}
        <DialogContent
          {...propsVentana}
          className={`pulso-entrada iaxti-asistente flex min-h-0 flex-col gap-0 p-0 ${escritorio
            ? 'iaxti-asistente-flotante iaxti-ventana-flotante h-[min(580px,calc(100dvh-24px))]'
            : 'max-h-[min(82dvh,640px)] w-[calc(100vw-24px)] max-w-2xl'}`}
          onOpenAutoFocus={(evento) => prepararFoco(evento, (iaRota ? null : campo.current) ?? cabecera.current)}
        >
          <div {...propsCabecera} className={`flex flex-col gap-1 border-b border-line px-5 py-4 ${escritorio ? 'iaxti-ventana-asa' : ''}`}>
            <DialogTitle className="flex items-center gap-2 pr-24">
              <Sparkles aria-hidden className="iaxti-asistente-destello size-5 shrink-0" />
              Pídeselo a IAxTi
            </DialogTitle>
            <DialogDescription>
              Configura tu negocio conversando. Lo que no se puede deshacer te lo muestra antes y
              espera que lo apruebes.
            </DialogDescription>
            {escritorio && (
              <div className="iaxti-asistente-controles">
                <button type="button" aria-label="Minimizar asistente"
                  onClick={() => { setMinimizado(true); setAbierto(false); }}>
                  <Minus aria-hidden />
                </button>
                <button type="button" aria-label={ampliada ? 'Reducir asistente' : 'Ampliar asistente'} onClick={alternarTamano}>
                  {ampliada ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
                </button>
              </div>
            )}
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {iaRota && (
              <div className="px-4 pt-3 sm:px-6">
                <SenalDeLaIa alNavegar={() => setAbierto(false)} />
              </div>
            )}
            <Conversacion campoPropio={campo} />
          </div>
        </DialogContent>
      </Dialog>
      {escritorio && minimizado && !abierto && (
        <button type="button" className="iaxti-asistente-minimizado" aria-label="Restaurar asistente" onClick={mostrar}>
          <Sparkles aria-hidden className="iaxti-asistente-destello" />
        </button>
      )}
    </>
  );
}
