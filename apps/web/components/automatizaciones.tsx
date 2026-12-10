'use client';

import { AvisoResultado, EncabezadoDePagina } from '@iaxti/ui/react';

import { useEffect, useRef, useState } from 'react';
import { ClipboardList, History, ListChecks, Workflow } from 'lucide-react';
import {
  Badge,
  Checkbox,
  EstadoVacio,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Input,
  Skeleton,
  Switch,
  useSession,
} from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { AvisoDeCarga } from './aviso-de-carga';
import { useCarga } from './use-carga';
import { apiFetch, mensajeDeError } from '../lib/api';
import estilos from './ajustes-de-operacion.module.css';
import diseno from './reglas-y-plantillas.module.css';

// Automatizaciones (#62, SPEC §15): que el seguimiento que hoy no se
// hace, se haga. Vista previa ANTES del interruptor — nada corre a ciegas.

interface ReglaDto {
  id: string;
  name: string;
  active: boolean;
  pauseReason: string | null;
  trigger:
    | { kind: 'event'; event: string }
    | { kind: 'time'; time: { base: string; hours: number; stageName?: string } };
  actions: Array<{ kind: string; params: Record<string, unknown> }>;
}

interface RunDto {
  id: string;
  ruleId: string;
  status: 'ok' | 'failed' | 'skipped' | 'deferred';
  detail: string | null;
  createdAt: string;
}

const VERTICALES = [
  { value: 'belleza', label: 'Belleza y estética' },
  { value: 'salud', label: 'Salud' },
  { value: 'inmobiliaria', label: 'Inmobiliaria' },
  { value: 'retail', label: 'Tienda / retail' },
  { value: 'servicios', label: 'Servicios profesionales' },
  { value: 'otro', label: 'Otro' },
];

const ACCION_LABEL: Record<string, string> = {
  add_note: 'deja nota',
  assign: 'asigna',
  send_message: 'envía mensaje',
  create_activity: 'crea tarea',
  move_stage: 'mueve de etapa',
};

const EVENTO_LABEL: Record<string, string> = {
  'conversation.created': 'llega una conversación nueva',
  'conversation.state_changed': 'cambia el estado de una conversación',
  'conversation.assigned': 'se asigna una conversación',
  'deal.created': 'se crea una oportunidad',
  'deal.stage_changed': 'una oportunidad cambia de etapa',
  'agent.escalated': 'la IA escala a humano',
};

function cuando(r: ReglaDto): string {
  if (r.trigger.kind === 'event') return `Cuando ${EVENTO_LABEL[r.trigger.event] ?? r.trigger.event}`;
  const t = r.trigger.time;
  if (t.base === 'no_reply') return `Tras ${t.hours} h sin respuesta`;
  return `Tras ${t.hours} h en ${t.stageName ?? 'la etapa'}`;
}

export function Automatizaciones() {
  const tenant = useSelectedTenant();
  return <AutomatizacionesDelNegocio key={tenant} tenant={tenant} />;
}

function AutomatizacionesDelNegocio({ tenant }: { tenant: string | null }) {
  const { session, config } = useSession();
  const { carga: cargaReglas, recargando: recargandoReglas, reintentar: cargarReglas } = useCarga<ReglaDto[]>('/automations');
  const { carga: cargaRuns, reintentar: cargarRuns } = useCarga<RunDto[]>('/automations/runs');
  const [vertical, setVertical] = useState('otro');
  const [aviso, setAviso] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    ruleId: string;
    estado: 'cargando' | 'ok' | 'error';
    items?: Array<{ label: string }>;
    error?: string;
  } | null>(null);
  const solicitudPreview = useRef<AbortController | null>(null);
  const selectorRubro = useRef<HTMLButtonElement>(null);
  const [creando, setCreando] = useState(false);
  const [creandoIniciales, setCreandoIniciales] = useState(false);
  const [creandoSec, setCreandoSec] = useState(false);
  const [secuencia, setSecuencia] = useState({
    name: '',
    pasos: [{ horas: '24', accion: 'send_message', texto: '', soloSinRespuesta: true }],
  });
  const [nueva, setNueva] = useState({
    name: '',
    tipo: 'time' as 'event' | 'time',
    evento: 'conversation.created',
    base: 'no_reply',
    horas: '24',
    etapa: '',
    accion: 'add_note',
    texto: '',
  });

  useEffect(() => () => solicitudPreview.current?.abort(), []);
  const reglas = cargaReglas.estado === 'ok' ? cargaReglas.dato : null;
  const runs = cargaRuns.estado === 'ok' ? cargaRuns.dato : null;

  const llamar = async (path: string, init?: RequestInit) => {
    if (!session || !tenant) return null;
    setAviso(null);
    try {
      const res = await apiFetch(config, session, tenant, path, init);
      cargarReglas();
      cargarRuns();
      return res;
    } catch (err) {
      setAviso(mensajeDeError(err));
      return null;
    }
  };

  async function crearReglasIniciales() {
    if (creandoIniciales) return;
    setCreandoIniciales(true);
    try {
      await llamar('/automations/seed', { method: 'POST', body: JSON.stringify({ vertical }) });
    } finally {
      setCreandoIniciales(false);
    }
  }

  async function previsualizar(ruleId: string) {
    if (!session || !tenant) return;
    solicitudPreview.current?.abort();
    const solicitud = new AbortController();
    solicitudPreview.current = solicitud;
    setPreview({ ruleId, estado: 'cargando' });
    try {
      const items = await apiFetch<Array<{ label: string }>>(config, session, tenant, `/automations/${ruleId}/preview`, { signal: solicitud.signal });
      if (!solicitud.signal.aborted) setPreview({ ruleId, estado: 'ok', items });
    } catch (err) {
      if (!solicitud.signal.aborted) setPreview({ ruleId, estado: 'error', error: mensajeDeError(err) });
    }
  }

  /** Cambia un paso de la secuencia que se está armando. */
  function cambiarPaso(i: number, cambio: Partial<(typeof secuencia)['pasos'][number]>) {
    setSecuencia({
      ...secuencia,
      pasos: secuencia.pasos.map((p, n) => (n === i ? { ...p, ...cambio } : p)),
    });
  }

  /**
   * Crea la secuencia. Las horas de cada paso se cuentan DESDE EL ANTERIOR,
   * no desde el inicio: es lo que espera el dominio, y decirlo en la
   * etiqueta evita secuencias que se disparan todas juntas.
   */
  async function crearSecuencia() {
    if (creandoSec) return;
    setCreandoSec(true);
    try {
      const creada = await llamar('/automations/sequences', {
        method: 'POST',
        body: JSON.stringify({
          name: secuencia.name.trim(),
          steps: secuencia.pasos.map((p) => ({
            afterHours: Number(p.horas),
            onlyIfNoReply: p.soloSinRespuesta,
            action: {
              kind: p.accion,
              params:
                p.accion === 'create_activity'
                  ? { type: 'llamada', title: p.texto.trim(), dueHours: 4 }
                  : { body: p.texto.trim() },
            },
          })),
        }),
      });
      if (creada) {
        setSecuencia({
          name: '',
          pasos: [{ horas: '24', accion: 'send_message', texto: '', soloSinRespuesta: true }],
        });
      }
    } finally {
      setCreandoSec(false);
    }
  }

  /** Arma la forma que el dominio espera y deja que él valide el resto. */
  async function crearRegla() {
    if (creando) return;
    setCreando(true);
    try {
      const trigger =
        nueva.tipo === 'event'
          ? { kind: 'event', event: nueva.evento }
          : {
              kind: 'time',
              time: {
                base: nueva.base,
                hours: Number(nueva.horas),
                ...(nueva.base === 'in_stage' ? { stageName: nueva.etapa } : {}),
              },
            };
      const params =
        nueva.accion === 'create_activity'
          ? { type: 'llamada', title: nueva.texto.trim(), dueHours: 4 }
          : { body: nueva.texto.trim() };
      const creada = await llamar('/automations', {
        method: 'POST',
        body: JSON.stringify({
          name: nueva.name.trim(),
          trigger,
          actions: [{ kind: nueva.accion, params }],
        }),
      });
      // Solo se limpia si de verdad se creó: si el dominio la rechazó, lo
      // escrito sigue ahí para corregirlo.
      if (creada) setNueva({ ...nueva, name: '', texto: '' });
    } finally {
      setCreando(false);
    }
  }

  return (
    <div className={`${estilos.vista} ${diseno.automatizaciones}`}>
      <EncabezadoDePagina
        className={diseno.encabezado}
        titulo="El seguimiento que hoy no se hace"
        apoyo="Define seguimientos y mira a quién aplicarían antes de activarlos. Los envíos respetan el consentimiento y el horario de silencio."
      />
      {!tenant && <p className="text-muted">Elige un negocio en el selector.</p>}
      {aviso && <AvisoResultado tono="error" persistente>{aviso}</AvisoResultado>}

      {tenant && <>
        <section className={`${estilos.panel} ${estilos.grupo}`}>
          <h2 className={estilos.titulo}><ClipboardList aria-hidden="true" /> Reglas por rubro</h2>
          <div className={estilos.enLinea}>
            <label className={estilos.campo}>
              <span id="rubro-automatizaciones">Rubro</span>
              <Select value={vertical} onValueChange={setVertical}>
                <SelectTrigger ref={selectorRubro} aria-labelledby="rubro-automatizaciones" className="h-control w-56 max-w-full bg-field">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VERTICALES.map((v) => (
                    <SelectItem key={v.value} value={v.value}>{v.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <Button
              variant="secundario"
              data-testid="reglas-iniciales"
              onClick={() => void crearReglasIniciales()}
              disabled={creandoIniciales || recargandoReglas}
            >
              {creandoIniciales ? 'Creando…' : 'Crear las 3 reglas del rubro'}
            </Button>
          </div>
        </section>

        <div className={diseno.columnas}>
          <div className={estilos.grupo}>
            {/* Crear una regla propia (#480). `POST /automations` existe desde
          #62 y no la llamaba nadie: el negocio se quedaba con las tres de
          su rubro o con nada. El guard no lo veía porque el GET de la
          misma ruta sí tiene pantalla.

          La regla nace APAGADA, como ya la crea el servidor: primero la
          vista previa, después el interruptor. */}
            <form
              className={`${estilos.panel} ${estilos.grupo}`}
              onSubmit={(e) => {
                e.preventDefault();
                void crearRegla();
              }}
            >
              <h2 className={estilos.titulo}><Workflow aria-hidden="true" /> Regla personalizada</h2>
              <label className={estilos.campo}>
                Cómo la vas a reconocer
                <Input
                  value={nueva.name}
                  onChange={(e) => setNueva({ ...nueva, name: e.target.value })}
                  placeholder="Avisar cuando una oportunidad se estanca"
                />
              </label>

              <fieldset className={estilos.campo}>
                <legend>Cuándo</legend>
                <span className={estilos.opciones}>
                  <Button
                    type="button"
                    size="chico"
                    variant={nueva.tipo === 'event' ? 'secundario' : 'fantasma'}
                    aria-pressed={nueva.tipo === 'event'}
                    onClick={() => setNueva({ ...nueva, tipo: 'event' })}
                  >
                    Cuando pasa algo
                  </Button>
                  <Button
                    type="button"
                    size="chico"
                    variant={nueva.tipo === 'time' ? 'secundario' : 'fantasma'}
                    aria-pressed={nueva.tipo === 'time'}
                    onClick={() => setNueva({ ...nueva, tipo: 'time' })}
                  >
                    Cuando pasa el tiempo
                  </Button>
                </span>
                {nueva.tipo === 'event' ? (
                  <Select value={nueva.evento} onValueChange={(v) => setNueva({ ...nueva, evento: v })}>
                    <SelectTrigger aria-label="Qué tiene que pasar" className="h-control w-full bg-field">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(EVENTO_LABEL).map(([v, label]) => (
                        <SelectItem key={v} value={v}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <span className={diseno.condicion}>
                    <label className={estilos.campo}>
                      <span id="cuenta-desde-automatizacion">Contando desde</span>
                      <Select value={nueva.base} onValueChange={(v) => setNueva({ ...nueva, base: v })}>
                        <SelectTrigger aria-labelledby="cuenta-desde-automatizacion" className="h-control w-full bg-field">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="no_reply">sin respuesta del negocio</SelectItem>
                          <SelectItem value="in_stage">estancada en una etapa</SelectItem>
                        </SelectContent>
                      </Select>
                    </label>
                    <label className={estilos.campo}>
                      Horas
                      <Input
                        type="number"
                        min="1"
                        className="dato w-24"
                        value={nueva.horas}
                        onChange={(e) => setNueva({ ...nueva, horas: e.target.value })}
                      />
                    </label>
                    {nueva.base === 'in_stage' && (
                      <label className={estilos.campo}>
                        ¿En cuál?
                        <Input
                          value={nueva.etapa}
                          onChange={(e) => setNueva({ ...nueva, etapa: e.target.value })}
                          placeholder="Cotizado"
                        />
                      </label>
                    )}
                  </span>
                )}
              </fieldset>

              <fieldset className={estilos.campo}>
                <legend>Qué hace</legend>
                <Select value={nueva.accion} onValueChange={(v) => setNueva({ ...nueva, accion: v })}>
                  <SelectTrigger aria-label="Qué hace" className="h-control w-full bg-field">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="add_note">deja una nota interna</SelectItem>
                    <SelectItem value="create_activity">crea una tarea</SelectItem>
                    <SelectItem value="send_message">le manda un mensaje al cliente</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  aria-label={nueva.accion === 'create_activity' ? 'Título de la tarea' : 'Texto de la acción'}
                  value={nueva.texto}
                  onChange={(e) => setNueva({ ...nueva, texto: e.target.value })}
                  placeholder={nueva.accion === 'create_activity' ? 'Llamar para retomar' : 'Lo que dice la nota o el mensaje'}
                />
                {nueva.accion === 'send_message' && (
                  // Lo dice el servidor igual, pero enterarse al guardar es
                  // tarde: esto es lo que más se olvida.
                  <span className={estilos.ayuda}>
                    Igual respeta consentimiento y horario de silencio: si no corresponde, no sale.
                  </span>
                )}
              </fieldset>

              <span>
                <Button type="submit" disabled={creando || !nueva.name.trim() || !nueva.texto.trim()}>
                  {creando ? 'Creando…' : 'Crear la regla (nace apagada)'}
                </Button>
              </span>
            </form>

            {/* Secuencias (#480). `POST /automations/sequences` existe desde
          #63 y no la llamaba nadie: la bandeja deja METER una conversación
          a una secuencia y no había forma de crear ninguna, así que el
          selector de la ficha estaba siempre vacío. */}
            <form
              className={`${estilos.panel} ${estilos.grupo}`}
              onSubmit={(e) => {
                e.preventDefault();
                void crearSecuencia();
              }}
            >
              <h2 className={estilos.titulo}><ListChecks aria-hidden="true" /> Secuencia de seguimiento</h2>
              <p className={estilos.ayuda}>
                Varios pasos con espera entre medio. Se corta sola cuando el cliente responde, si el paso
                lo pide.
              </p>
              <label className={estilos.campo}>
                Nombre
                <Input
                  value={secuencia.name}
                  onChange={(e) => setSecuencia({ ...secuencia, name: e.target.value })}
                  placeholder="Recuperar cotización sin respuesta"
                />
              </label>

              <ul className={diseno.pasos}>
                {secuencia.pasos.map((paso, i) => (
                  <li key={i} className={diseno.paso}>
                    <label className={estilos.campo}>
                      {i === 0 ? 'Al empezar, esperar' : 'Después del anterior, esperar'}
                      <span className={estilos.opciones}>
                        <Input
                          type="number"
                          min="0"
                          className="dato w-20"
                          value={paso.horas}
                          onChange={(e) => cambiarPaso(i, { horas: e.target.value })}
                        />
                        <span className="text-body">h</span>
                      </span>
                    </label>
                    <label className={estilos.campo}>
                      Y entonces
                      <Select value={paso.accion} onValueChange={(v) => cambiarPaso(i, { accion: v })}>
                        <SelectTrigger aria-label={`Qué hace el paso ${i + 1}`} className="h-control w-full bg-field">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="send_message">mandarle un mensaje</SelectItem>
                          <SelectItem value="add_note">dejar una nota interna</SelectItem>
                          <SelectItem value="create_activity">crear una tarea</SelectItem>
                        </SelectContent>
                      </Select>
                    </label>
                    <label className={`${estilos.campo} ${diseno.pasoTexto}`}>
                      Texto
                      <Input
                        value={paso.texto}
                        onChange={(e) => cambiarPaso(i, { texto: e.target.value })}
                      />
                    </label>
                    <div className={diseno.pasoPie}>
                      <label className={estilos.opciones}>
                        <Checkbox
                          aria-label={`Ejecutar el paso ${i + 1} solo si no respondió`}
                          checked={paso.soloSinRespuesta}
                          onCheckedChange={(v) => cambiarPaso(i, { soloSinRespuesta: v === true })}
                        />
                        Solo si no respondió
                      </label>
                      {secuencia.pasos.length > 1 && (
                        <Button
                          type="button"
                          variant="fantasma"
                          size="chico"
                          aria-label={`Quitar paso ${i + 1}`}
                          onClick={() =>
                            setSecuencia({
                              ...secuencia,
                              pasos: secuencia.pasos.filter((_, n) => n !== i),
                            })
                          }
                        >
                          Quitar
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              <span className={estilos.opciones}>
                <Button
                  type="button"
                  variant="secundario"
                  size="chico"
                  onClick={() =>
                    setSecuencia({
                      ...secuencia,
                      pasos: [...secuencia.pasos, { horas: '24', accion: 'send_message', texto: '', soloSinRespuesta: true }],
                    })
                  }
                >
                  Agregar un paso
                </Button>
                <Button type="submit" variant="secundario" disabled={creandoSec || !secuencia.name.trim()}>
                  {creandoSec ? 'Creando…' : 'Crear la secuencia'}
                </Button>
              </span>
            </form>
          </div>

          <div className={estilos.grupo}>
            <section className={estilos.panel} aria-busy={recargandoReglas}>
              <h2 className={estilos.titulo}><Workflow aria-hidden="true" /> Reglas</h2>
              <AvisoDeCarga carga={cargaReglas} onReintentar={cargarReglas} sinPermiso="Necesitas permiso para ver las reglas." />
              {(cargaReglas.estado === 'nada-que-pedir' || cargaReglas.estado === 'cargando') && (
                <Skeleton className="mt-3 h-24" role="status" aria-label="Cargando reglas" />
              )}
              {reglas && (reglas.length === 0 ? (
                <EstadoVacio compacto sinMarco conMarca className={diseno.vacio} titulo="Prepara tus primeros seguimientos"
                  descripcion="Aquí verás las reglas que ayudan a tu equipo a responder y dar seguimiento. Elige tu rubro arriba para partir con tres reglas que podrás revisar antes de activar."
                  accion={{ etiqueta: 'Elegir rubro', onClick: () => selectorRubro.current?.focus() }}
                  pideleAIAxTi="Avísame si una cotización lleva 2 días parada" />
              ) : (
                <ul className={`${diseno.listaPlana} mt-2`}>
                  {reglas.map((r) => (
                    <li key={r.id} className={diseno.regla}>
                      <div className={diseno.metadatos}>
                        <div className={diseno.nombre}>
                          <p className="text-sm font-semibold text-ink">{r.name}</p>
                          <p className="text-sm text-muted">
                            {cuando(r)} → {r.actions.map((a) => ACCION_LABEL[a.kind] ?? a.kind).join(' + ')}
                          </p>
                          {r.pauseReason && (
                            <p className="mt-1 text-sm text-warn-text">Pausada: {r.pauseReason}</p>
                          )}
                        </div>
                        <div className={diseno.acciones}>
                          <Button
                            variant="fantasma"
                            size="chico"
                            disabled={preview?.ruleId === r.id && preview.estado === 'cargando'}
                            onClick={() => void previsualizar(r.id)}
                          >
                            {preview?.ruleId === r.id && preview.estado === 'cargando' ? 'Consultando…' : '¿A quién hoy?'}
                          </Button>
                          <Switch
                            aria-label={`Activar ${r.name}`}
                            checked={r.active}
                            onCheckedChange={(v) =>
                              void llamar(`/automations/${r.id}/active`, {
                                method: 'POST',
                                body: JSON.stringify({ active: v }),
                              })
                            }
                          />
                        </div>
                      </div>
                      <div aria-live="polite" className={diseno.contenido}>
                        {preview?.ruleId === r.id && preview.estado === 'error' && (
                          <AvisoResultado tono="error" persistente>{preview.error}</AvisoResultado>
                        )}
                        {preview?.ruleId === r.id && preview.items && (
                          <p className="mt-2 rounded-campo border border-action-soft-br bg-action-soft px-3 py-2 text-sm text-body">
                            {preview.items.length === 0
                              ? 'Hoy no le aplicaría a nadie.'
                              : `Hoy le aplicaría a ${preview.items.length}: ${preview.items
                                .slice(0, 5)
                                .map((i) => i.label)
                                .join(', ')}${preview.items.length > 5 ? '…' : ''}`}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ))}
            </section>

            {(!!runs?.length || cargaRuns.estado === 'falla') && (
              <section className={estilos.panel}>
                <h2 className={estilos.titulo}><History aria-hidden="true" /> Últimas ejecuciones</h2>
                <AvisoDeCarga carga={cargaRuns} onReintentar={cargarRuns} />
                <ul className="mt-2 flex flex-col gap-1">
                  {runs?.slice(0, 10).map((run) => (
                    <li key={run.id} className={`${diseno.metadatos} text-sm`}>
                      <Badge role={run.status === 'ok' ? 'good' : run.status === 'failed' ? 'bad' : 'neutral'}>
                        {run.status}
                      </Badge>
                      <span className={`${diseno.nombre} text-body`}>{run.detail ?? '—'}</span>
                      <span className="dato ml-auto shrink-0 text-faint">
                        {new Date(run.createdAt).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </>}
    </div>
  );
}
