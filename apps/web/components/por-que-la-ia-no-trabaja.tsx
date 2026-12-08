'use client';

import { useCallback, useEffect, useId, useState } from 'react';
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
import { ApiError, apiFetch } from '../lib/api';
import estilos from './estado-y-consumo-ia.module.css';
import { useSelectedTenant } from './tenant-switcher';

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
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [datos, setDatos] = useState<DiagnosticoDto | null | undefined>();
  const [prueba, setPrueba] = useState<PruebaDto | null | undefined>(null);
  const [probando, setProbando] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idDetalle = useId();

  const mirar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      const r = await apiFetch<DiagnosticoDto>(config, session, tenant, '/agents/diagnostico');
      setDatos(r);
      // Con problema se abre solo. Sin problema queda cerrado y en una línea.
      setAbierto(r.problema !== null);
      setError(null);
    } catch (e) {
      // Sin `tenant.read` —o con el módulo apagado para este negocio— esto es
      // un 403, y no es un error que mostrar: quien atiende no revisa el
      // ambiente y no tiene por qué ver un aviso rojo por entrar a su propia
      // pantalla. Es el mismo criterio de los ajustes de IA.
      //
      // Cualquier otra cosa SÍ se muestra. Un diagnóstico que se calla cuando
      // él mismo falla es la forma más cruel de este defecto: la pantalla que
      // vino a explicar por qué algo no anda, sin explicar por qué no anda
      // ella. Por eso el 403 se distingue por su `status` y no hay un `catch`
      // que se lo coma todo.
      if (e instanceof ApiError && e.status === 403) {
        setDatos(null);
        return;
      }
      setDatos({ problema: null, pasos: [] });
      setError(
        e instanceof Error ? e.message : 'No pudimos revisar el estado de la IA. Intenta de nuevo.',
      );
    }
  }, [config, session, tenant]);

  useEffect(() => void mirar(), [mirar]);

  /**
   * Probar de verdad: una llamada al proveedor, a pedido.
   *
   * A pedido y no al entrar, a diferencia del diagnóstico, por la razón que ese
   * mismo comentario deja escrita —«no le pregunta nada al proveedor»—: esto sí
   * le pregunta, y cada pregunta se le paga. Un botón también significa que el
   * costo lo decide quien mira.
   */
  const probar = useCallback(async () => {
    if (!session || !tenant) return;
    setProbando(true);
    setPrueba(undefined);
    setError(null);
    try {
      setPrueba(
        await apiFetch<PruebaDto>(config, session, tenant, '/agents/probar', {
          method: 'POST',
          body: JSON.stringify({}),
        }),
      );
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : 'No pudimos probar la IA. Vuelve a intentarlo en un momento.',
      );
    } finally {
      setProbando(false);
    }
  }, [config, session, tenant]);

  if (datos === null) return null;
  if (datos === undefined) return <Skeleton className={estilos.estadoEsqueleto} />;

  // Sin pasos no se sabe nada, y «Lista» sería una afirmación inventada: es lo
  // que queda cuando el propio diagnóstico falló.
  const sinRespuesta = datos.pasos.length === 0;
  const hayProblema = datos.problema !== null;
  const conAtencion = datos.pasos.some((p) => p.estado === 'atencion');
  const estado = ESTADOS[sinRespuesta ? 'desconocido' : hayProblema ? 'mal' : conAtencion ? 'atencion' : 'bien'];
  const IconoEstado = estado.icono;
  const causa = datos.pasos.find((paso) => paso.id === datos.problema);

  return (
    <section aria-label="Por qué la IA no está trabajando" className={estilos.salud}>
      <div className={estilos.estadoResumen} data-tono={estado.rol}>
        <div className={estilos.estadoContenido}>
          <IconoEstado aria-hidden="true" className={estilos.estadoIcono} />
          <div>
            <h3 className={estilos.estadoEtiqueta}>Estado de la IA</h3>
            <div role="status">
              <p className={estilos.estadoTitulo}>{estado.titulo}</p>
              <p className={estilos.estadoDescripcion}>{causa?.detalle ?? estado.descripcion}</p>
            </div>
          </div>
        </div>
        <div className={estilos.estadoAcciones}>
          <Button variant="fantasma" size="chico" onClick={() => void mirar()}>
            <RefreshCw aria-hidden="true" />
            Revisar de nuevo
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

      {!sinRespuesta && (
        <div className={estilos.diagnostico}>
          <Button
            variant="fantasma"
            size="chico"
            className={estilos.verDetalle}
            aria-expanded={abierto}
            aria-controls={idDetalle}
            onClick={() => setAbierto((anterior) => !anterior)}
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
                      <h4>{paso.titulo}</h4>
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

      {error && <AvisoResultado tono="error">{error}</AvisoResultado>}
    </section>
  );
}
