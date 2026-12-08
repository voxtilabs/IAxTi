'use client';

import { useEffect, useId, useRef, useState } from 'react';
import {
  AvisoResultado,
  Badge,
  Button,
  Skeleton,
  useSession,
} from '@iaxti/ui/react';
import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  FlaskConical,
  ListChecks,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { apiFetch, avisoDe, type Aviso } from '../lib/api';
import estilos from './estado-y-consumo-ia.module.css';
import { useSelectedTenant } from './tenant-switcher';
import { useCarga } from './use-carga';

/**
 * Por qué la IA no está trabajando (#614).
 *
 * El canal tiene su diagnóstico desde #434 y ha servido cada vez. La IA no
 * tenía nada: si falta una credencial el modelo lanza, el error sube como
 * «Algo falló de nuestro lado» y no hay forma de saber que el problema es una
 * variable de entorno ausente. Así se llega a «nunca pude probar nada» — no
 * porque no funcione, sino porque no se puede ver por qué no.
 *
 * Dos decisiones que lo separan del diagnóstico del canal:
 *
 * 1. **Carga al entrar, no a pedido.** El del canal se pide con un botón
 *    porque hay uno por cuenta y la pregunta es «¿por qué ESTA?». Acá hay uno
 *    solo y la pregunta la trae puesta quien llega. Si hay que apretar algo
 *    para enterarse, no se entera: es exactamente el modo en que este
 *    diagnóstico podría existir sin servirle a nadie. Cuesta una consulta a
 *    los ajustes y una mirada al ambiente; no le pregunta nada al proveedor.
 * 2. **Cuando todo está bien se dice en una línea.** Un panel abierto
 *    repitiendo «bien, bien, bien» en cada visita es ruido que enseña a no
 *    mirar. Con problema, el panel se abre solo y marca el paso que falla.
 *
 * Va arriba del consumo a propósito: un gráfico en cero es el síntoma, y la
 * causa se lee antes que el síntoma.
 */

interface PasoDto {
  id: string;
  titulo: string;
  estado: 'bien' | 'mal' | 'atencion' | 'desconocido';
  detalle: string;
  queHacer?: string;
}

interface DiagnosticoDto {
  problema: string | null;
  pasos: PasoDto[];
}

/**
 * Lo que vuelve de probar la IA de verdad (#869).
 *
 * El diagnóstico de arriba mira la configuración; esto le habla al proveedor.
 * La diferencia costó tres semanas de corridas fallidas con todo en verde
 * (#866) y, peor, un despliegue en el que cada llamada moría en 400 mientras
 * cinco mediciones hechas con `curl` decían que el proveedor andaba (#870).
 */
interface PruebaDto {
  contesto: boolean;
  tarea: string;
  proveedor: string;
  modelo: string;
  pedido: string | null;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
  texto: string;
  motivo: string | null;
  mensaje: string;
}

const ESTADOS = {
  bien: {
    rol: 'good',
    texto: 'Bien',
    titulo: 'Lista',
    descripcion: 'Todo lo que la IA necesita está configurado en este ambiente.',
    icono: CircleCheck,
  },
  atencion: {
    rol: 'warn',
    texto: 'Atención',
    titulo: 'Trabaja a medias',
    descripcion: 'Revisa el diagnóstico para ver qué tareas están limitadas.',
    icono: TriangleAlert,
  },
  mal: {
    rol: 'bad',
    texto: 'Falla',
    titulo: 'No puede trabajar',
    descripcion: 'Revisa el diagnóstico para ver qué impide que la IA trabaje.',
    icono: CircleAlert,
  },
  desconocido: {
    rol: 'neutral',
    texto: 'Sin datos',
    titulo: 'Sin datos',
    descripcion: 'No pudimos consultar el estado de la IA.',
    icono: CircleHelp,
  },
} as const;

export function PorQueLaIaNoTrabaja() {
  const tenant = useSelectedTenant();
  return tenant ? <DiagnosticoIa key={tenant} tenant={tenant} /> : null;
}

type EstadoPrueba =
  | { estado: 'probando' }
  | { estado: 'resultado'; dato: PruebaDto }
  | { estado: 'error'; aviso: Aviso };

function DiagnosticoIa({ tenant }: { tenant: string }) {
  const { config, session } = useSession();
  const { carga, recargando, reintentar } = useCarga<DiagnosticoDto | null>('/agents/diagnostico');
  const [estadoPrueba, setEstadoPrueba] = useState<EstadoPrueba | null>(null);
  const [apertura, setApertura] = useState<boolean | null>(null);
  const solicitudPrueba = useRef<AbortController | null>(null);
  const idDetalle = useId();

  useEffect(() => {
    const solicitud = solicitudPrueba;
    return () => solicitud.current?.abort();
  }, []);

  /**
   * Probar de verdad: una llamada al proveedor, a pedido.
   *
   * A pedido y no al entrar, a diferencia del diagnóstico, por la razón que ese
   * mismo comentario deja escrita —«no le pregunta nada al proveedor»—: esto sí
   * le pregunta, y cada pregunta se le paga. Un botón también significa que el
   * costo lo decide quien mira.
   */
  const probar = async () => {
    if (!session || solicitudPrueba.current) return;
    const solicitud = new AbortController();
    solicitudPrueba.current = solicitud;
    setEstadoPrueba({ estado: 'probando' });
    try {
      const dato = await apiFetch<PruebaDto | null>(config, session, tenant, '/agents/probar', {
        method: 'POST',
        body: JSON.stringify({}),
        signal: solicitud.signal,
      });
      if (!dato) throw new Error('La prueba no devolvió un resultado. Intenta de nuevo.');
      if (!solicitud.signal.aborted) setEstadoPrueba({ estado: 'resultado', dato });
    } catch (error) {
      if (!solicitud.signal.aborted) setEstadoPrueba({ estado: 'error', aviso: avisoDe(error) });
    } finally {
      solicitudPrueba.current = null;
    }
  };

  if (!session || carga.estado === 'sin-permiso') return null;
  if (carga.estado === 'cargando' || carga.estado === 'nada-que-pedir') {
    return (
      <Skeleton className={`max-w-seccion ${estilos.estadoEsqueleto}`} role="status" aria-label="Consultando el estado de la IA" />
    );
  }

  // Sin pasos no se sabe nada, y «Lista» sería una afirmación inventada: es lo
  // que queda cuando el propio diagnóstico falló.
  const datos = carga.estado === 'ok' ? carga.dato : null;
  const sinRespuesta = !datos?.pasos.length;
  const hayProblema = Boolean(datos?.problema);
  const conAtencion = datos?.pasos.some((p) => p.estado === 'atencion');
  const estado = ESTADOS[sinRespuesta ? 'desconocido' : hayProblema ? 'mal' : conAtencion ? 'atencion' : 'bien'];
  const IconoEstado = estado.icono;
  const causa = datos?.pasos.find((paso) => paso.id === datos.problema);
  const abierto = apertura ?? hayProblema;
  const probando = estadoPrueba?.estado === 'probando';
  const prueba = estadoPrueba?.estado === 'resultado' ? estadoPrueba.dato : null;

  return (
    <section aria-label="Por qué la IA no está trabajando" className={`max-w-seccion ${estilos.salud}`}>
      <div className={estilos.estadoResumen} data-tono={estado.rol} aria-busy={recargando}>
        <div className={estilos.estadoContenido}>
          <IconoEstado aria-hidden="true" className={estilos.estadoIcono} />
          <div>
            <h2 className={estilos.estadoEtiqueta}>Estado de la IA</h2>
            <div role="status">
              <p className={estilos.estadoTitulo}>{estado.titulo}</p>
              <p className={estilos.estadoDescripcion}>{causa?.detalle ?? estado.descripcion}</p>
            </div>
          </div>
        </div>
        <div className={estilos.estadoAcciones}>
          <Button
            variant="fantasma"
            size="chico"
            disabled={recargando}
            onClick={() => {
              setApertura(null);
              reintentar();
            }}
          >
            <RefreshCw aria-hidden="true" />
            {recargando ? 'Revisando…' : 'Revisar de nuevo'}
          </Button>
          <Button
            variant="primario"
            size="chico"
            className={estilos.probar}
            disabled={probando}
            onClick={() => void probar()}
          >
            <FlaskConical aria-hidden="true" />
            {probando ? 'Probando…' : 'Probar la IA ahora'}
          </Button>
        </div>
      </div>

      {carga.estado === 'falla' && (
        <div className={estilos.aviso}>
          <AvisoResultado tono="error" persistente>
            {carga.aviso.texto}
            {carga.aviso.rastro && <span className="dato mt-1 block text-xs">{carga.aviso.rastro}</span>}
          </AvisoResultado>
        </div>
      )}

      {estadoPrueba?.estado === 'error' && (
        <div className={estilos.aviso}>
          <AvisoResultado tono="error" persistente>
            {estadoPrueba.aviso.texto}
            {estadoPrueba.aviso.rastro && <span className="dato mt-1 block text-xs">{estadoPrueba.aviso.rastro}</span>}
          </AvisoResultado>
        </div>
      )}

      {prueba && (
        <div className={estilos.resultado} role="status">
          <div className="flex flex-wrap items-center gap-2">
            <Badge role={prueba.contesto ? 'good' : 'bad'}>
              {prueba.contesto ? 'Contestó' : 'No contestó'}
            </Badge>
            <span className="dato text-xs text-ink">
              {prueba.proveedor}/{prueba.modelo}
            </span>
            <span className="dato text-xs text-muted">{prueba.latencyMs} ms</span>
            {prueba.tokensOut > 0 && (
              <span className="dato text-xs text-faint">{prueba.tokensOut} tokens de salida</span>
            )}
          </div>
          <p className="mt-1 max-w-prose text-sm text-body">{prueba.mensaje}</p>
          {prueba.contesto && prueba.texto && (
            <p className="mt-1 max-w-prose text-sm text-muted">
              Contestó: <span className="text-body">{prueba.texto}</span>
            </p>
          )}
        </div>
      )}

      {datos && datos.pasos.length > 0 && (
        <div className={estilos.diagnostico}>
          <Button
            variant="fantasma"
            size="chico"
            className={estilos.verDetalle}
            aria-expanded={abierto}
            aria-controls={idDetalle}
            onClick={() => setApertura(!abierto)}
          >
            <ListChecks aria-hidden="true" />
            {abierto ? 'Ocultar el detalle' : 'Ver el detalle'}
            <ChevronDown aria-hidden="true" className={estilos.chevron} />
          </Button>
          <div id={idDetalle} hidden={!abierto}>
            <ul role="list" className={estilos.pasos}>
              {datos.pasos.map((paso) => {
                const tono = ESTADOS[paso.estado];
                const IconoPaso = tono.icono;
                const esCausa = paso.id === causa?.id;
                return (
                  <li key={paso.id} className={estilos.paso}>
                    <div className={estilos.pasoEncabezado}>
                      <h3>{paso.titulo}</h3>
                      <Badge className={estilos.etiqueta} role={tono.rol}>
                        <IconoPaso aria-hidden="true" />
                        {tono.texto}
                      </Badge>
                    </div>
                    {esCausa ? (
                      <p className={estilos.marcaCausa}>Causa principal</p>
                    ) : (
                      <p>{paso.detalle}</p>
                    )}
                    {paso.queHacer && (
                      <p className={estilos.pasoSiguiente}>
                        <strong>Qué hacer</strong> {paso.queHacer}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            {hayProblema && (
              <p className={estilos.privacidad}>
                <ShieldCheck aria-hidden="true" />
                El diagnóstico muestra el estado de las credenciales sin revelar sus valores.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
