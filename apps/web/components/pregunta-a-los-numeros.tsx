'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { MessageCircleQuestion, Send, Sparkles } from 'lucide-react';
import {
  AvisoResultado,
  Badge,
  Button,
  EstadoVacio,
  Label,
  Skeleton,
  Textarea,
  useSession,
} from '@iaxti/ui/react';
import { useArranque } from './arranque';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, ApiError } from '../lib/api';
import diseno from './encabezado-de-trabajo.module.css';
import estilos from './reportes.module.css';

// Preguntarle a los números (#410).
//
// Vive ACÁ y no en una pantalla aparte a propósito: la pregunta nace
// mirando el tablero ("¿y esto por qué bajó?"), y una respuesta a dos
// clics de distancia del número al que se refiere se puede contrastar de
// un vistazo. Un chat en otra sección sería otra cosa que revisar.
//
// El asistente NO calcula: pide la métrica y la lee. Por eso se muestra de
// dónde salió cada respuesta — sin esa línea, un número correcto y uno
// inventado se ven exactamente igual.

interface AgenteDto {
  id: string;
  name: string;
  objetivo: string | null;
  active?: boolean;
}

type LecturaAgente =
  | { estado: 'cargando' | 'sin-acceso' }
  | { estado: 'lista'; agente: AgenteDto | null }
  | { estado: 'error'; mensaje: string };

interface RespuestaDto {
  texto: string | null;
  herramientasUsadas: string[];
  truncada: boolean;
}

const EJEMPLOS = [
  '¿Cómo venimos este mes comparado con el anterior?',
  '¿Cuántas conversaciones quedaron sin responder?',
  '¿Cuánto sumamos en oportunidades ganadas en los últimos 30 días?',
];

const DE_DONDE: Record<string, string> = {
  'analytics.catalogo': 'la lista de métricas',
  'analytics.metrica': 'tus reportes',
  'analytics.comparar': 'tus reportes (dos periodos)',
};

export function PreguntaALosNumeros() {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const { arranque } = useArranque();
  const puedeConfigurar = Boolean(arranque?.permisos?.includes('agents.configure'));
  const [lectura, setLectura] = useState<LecturaAgente>({ estado: 'cargando' });
  const [intentos, setIntentos] = useState(0);
  const [pregunta, setPregunta] = useState('');
  const [respuesta, setRespuesta] = useState<RespuestaDto | null>(null);
  const [pensando, setPensando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const idCampo = useId();

  useEffect(() => {
    if (!session || !tenant) return;
    const solicitud = new AbortController();
    setLectura({ estado: 'cargando' });
    void apiFetch<AgenteDto[]>(config, session, tenant, '/agents', { signal: solicitud.signal })
      .then((agentes) => {
        if (solicitud.signal.aborted) return;
        const agente = agentes.find((a) => a.objetivo === 'estadisticas' && a.active !== false) ?? null;
        setLectura({ estado: 'lista', agente });
      })
      .catch((error: unknown) => {
        if (solicitud.signal.aborted) return;
        if (error instanceof ApiError && (error.status === 403 || error.status === 401)) {
          setLectura({ estado: 'sin-acceso' });
          return;
        }
        setLectura({ estado: 'error', mensaje: error instanceof Error ? error.message : 'No pudimos cargar el asistente.' });
      });
    return () => solicitud.abort();
  }, [config, session, tenant, intentos]);

  if (!tenant || !session || lectura.estado === 'sin-acceso') return null;

  const titulo = 'Pregúntale a tus números';
  const encabezado = <h2 className={`text-seccion font-semibold text-ink ${estilos.tituloBloque}`}><Sparkles aria-hidden="true" />{titulo}</h2>;
  if (lectura.estado !== 'lista') return (
    <section aria-label={titulo} className={estilos.bloque}>
      {encabezado}
      {lectura.estado === 'error' ? <div className="mt-3">
        <AvisoResultado tono="error" persistente>{lectura.mensaje}</AvisoResultado>
        <Button variant="fantasma" size="chico" className={diseno.accion} onClick={() => setIntentos((n) => n + 1)}>Reintentar</Button>
      </div> : <div role="status" aria-label="Cargando el asistente de reportes" className="mt-3">
        <Skeleton className="h-12 w-full" />
      </div>}
    </section>
  );

  const agente = lectura.agente;
  if (!agente) {
    return (
      <EstadoVacio
        compacto
        className={diseno.vacio}
        titulo={titulo}
        descripcion={puedeConfigurar
          ? 'Puedes tener un asistente que lee estos mismos reportes y te dice de dónde sacó cada métrica.'
          : 'Todavía no hay un asistente de estadísticas. Una persona con permisos de configuración puede activarlo.'}
        accion={{ etiqueta: puedeConfigurar ? 'Crear el asistente' : 'Ver asistentes', href: '/ajustes/ia', icono: <Sparkles /> }}
      />
    );
  }

  const preguntar = async (texto: string) => {
    if (!session || !texto.trim()) return;
    setAviso(null);
    setRespuesta(null);
    setPensando(true);
    try {
      const r = await apiFetch<RespuestaDto>(config, session, tenant, `/agents/${agente.id}/preguntar`, {
        method: 'POST',
        body: JSON.stringify({ pregunta: texto.trim() }),
      });
      setRespuesta(r);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No pudimos preguntarle.');
    } finally {
      setPensando(false);
    }
  };

  return (
    <section
      aria-label={titulo}
      className={estilos.bloque}
    >
      <div className="flex flex-wrap items-center gap-2">
        {encabezado}
        <Badge>{agente.name}</Badge>
      </div>
      <p className="mt-1 text-dato text-muted">
        Responde con lo que dicen estos reportes. Si un dato no existe, lo dice — no lo estima.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {EJEMPLOS.map((e) => (
          <button
            key={e}
            type="button"
            disabled={pensando}
            onClick={() => {
              setPregunta(e);
              campo.current?.focus();
              void preguntar(e);
            }}
            className={`${diseno.accion} disabled:opacity-50`}
          >
            <MessageCircleQuestion aria-hidden="true" />{e}
          </button>
        ))}
      </div>

      <Label htmlFor={idCampo} className="mt-3 mb-1 block text-muted">Tu pregunta</Label>
      <Textarea
        id={idCampo}
        ref={campo}
        rows={2}
        value={pregunta}
        disabled={pensando}
        placeholder="¿Qué quieres saber?"
        onChange={(ev) => setPregunta(ev.target.value)}
      />
      <div className="mt-2 flex justify-end">
        <Button variant="fantasma" size="chico" className={`${diseno.accion} ${diseno.accionPrincipal}`} onClick={() => void preguntar(pregunta)} disabled={pensando || !pregunta.trim()}>
          <Send aria-hidden="true" />{pensando ? 'Consultando tus reportes…' : 'Preguntar'}
        </Button>
      </div>

      {aviso && <AvisoResultado tono="error" persistente>{aviso}</AvisoResultado>}

      {respuesta && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="whitespace-pre-wrap text-dato text-body">{respuesta.texto}</p>
          {respuesta.truncada && (
            <AvisoResultado tono="warning" persistente>
              La respuesta quedó cortada. Prueba con una pregunta más acotada.
            </AvisoResultado>
          )}
          <p className="mt-3 border-t border-line pt-2 text-rotulo text-muted">
            {respuesta.herramientasUsadas.length > 0 ? (
              <>Salió de {[...new Set(respuesta.herramientasUsadas.map((t) => DE_DONDE[t] ?? t))].join(' y ')}.</>
            ) : (
              // Sin herramientas no consultó nada: lo que dijo no está
              // respaldado por ningún número de este negocio, y decirlo es
              // más honesto que mostrar la respuesta sola.
              <>No consultó ningún reporte para responder esto. Confírmalo en el tablero de arriba.</>
            )}
          </p>
        </div>
      )}
    </section>
  );
}
