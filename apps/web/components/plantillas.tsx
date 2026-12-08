'use client';

import { AvisoResultado, EncabezadoDePagina, Formulario } from '@iaxti/ui/react';

import { useState, type FormEvent } from 'react';
import { Badge, Button, EstadoVacio, Input, Skeleton, Textarea, useSession, type BadgeRole } from '@iaxti/ui/react';
import { FileText } from 'lucide-react';
import { AvisoDeCarga } from './aviso-de-carga';
import { useSelectedTenant } from './tenant-switcher';
import { useCarga } from './use-carga';
import estilos from './ajustes-de-operacion.module.css';
import conexion from './accesos-integracion.module.css';
import { apiFetch, type PlantillaDto } from '../lib/api';

// Plantillas de WhatsApp (#44, SPEC §12).
//
// La API estaba completa —crear, corregir, mandar a revisión, enviar— y no
// había pantalla: las plantillas solo se podían crear llamando a la API a
// mano. Y sin plantillas aprobadas no se le puede escribir a nadie fuera de
// la ventana de 24 h, que es la mitad de para qué sirve el producto.
//
// El estado lo manda META, no nosotros. Acá no se "aprueba" nada: se manda a
// revisión y se espera.

const ETIQUETA: Record<PlantillaDto['status'], { texto: string; rol: BadgeRole }> = {
  draft: { texto: 'Borrador', rol: 'neutral' },
  pending: { texto: 'En revisión de Meta', rol: 'warn' },
  approved: { texto: 'Aprobada', rol: 'good' },
  rejected: { texto: 'Rechazada', rol: 'bad' },
  paused: { texto: 'Pausada por Meta', rol: 'warn' },
  disabled: { texto: 'Desactivada', rol: 'neutral' },
};

const CATEGORIAS: Array<{ v: PlantillaDto['category']; texto: string; ayuda: string }> = [
  { v: 'utility', texto: 'Utilidad', ayuda: 'Confirmaciones, recordatorios, estados de un pedido.' },
  { v: 'marketing', texto: 'Marketing', ayuda: 'Promociones y novedades. Meta las revisa más estricto.' },
  { v: 'authentication', texto: 'Autenticación', ayuda: 'Códigos de verificación.' },
];

/** Cuántas variables tiene el cuerpo, contadas como las cuenta el servidor. */
function variablesDe(texto: string): number[] {
  return [...texto.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1]));
}

export function Plantillas() {
  const tenant = useSelectedTenant();
  return <PlantillasDelNegocio key={tenant} tenant={tenant} />;
}

function PlantillasDelNegocio({ tenant }: { tenant: string | null }) {
  const { config, session } = useSession();
  const { carga, recargando, reintentar } = useCarga<PlantillaDto[]>('/plantillas');
  const [error, setError] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', body: '', category: 'utility' as PlantillaDto['category'] });
  /**
   * Cuál se está corrigiendo (#460). `PUT /plantillas/:id` existía desde
   * #44 y no la llamaba nadie: una plantilla que Meta rechazó —o una con
   * una falta de ortografía— solo se podía arreglar creando otra, y la
   * rechazada se quedaba ahí para siempre.
   */
  const [editando, setEditando] = useState<string | null>(null);

  async function crear(e: FormEvent) {
    e.preventDefault();
    if (!session || !tenant || creando) return;
    setCreando(true);
    try {
      // Corregir una rechazada la devuelve a borrador y le limpia el
      // motivo del rechazo: eso lo hace el servidor, acá solo se manda.
      await apiFetch(
        config,
        session,
        tenant,
        editando ? `/plantillas/${editando}` : '/plantillas',
        {
          method: editando ? 'PUT' : 'POST',
          body: JSON.stringify({ ...form, language: 'es_CL' }),
        },
      );
      setForm({ name: '', body: '', category: 'utility' });
      setEditando(null);
      setError(null);
      reintentar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreando(false);
    }
  }

  async function aRevision(p: PlantillaDto) {
    if (!session || !tenant || enviando) return;
    setEnviando(p.id);
    try {
      await apiFetch(config, session, tenant, `/plantillas/${p.id}/revision`, { method: 'POST' });
      setError(null);
      reintentar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(null);
    }
  }

  const vars = variablesDe(form.body);
  // El servidor exige {{1}}, {{2}}… sin saltos. Decirlo acá evita un viaje
  // y un rechazo de Meta que llega días después sin explicación.
  const varsMalNumeradas = vars.some((v, i) => v !== i + 1);

  const items = carga.estado === 'ok' ? carga.dato : null;

  return (
    <section className={`${estilos.vista} ${conexion.conexiones}`} aria-busy={recargando}>
      <EncabezadoDePagina
        className={estilos.encabezado}
        titulo="Plantillas de WhatsApp"
        apoyo="Fuera de las 24 horas desde el último mensaje del cliente, WhatsApp solo deja escribir con una plantilla que Meta aprobó. Acá las creas y las mandas a revisión."
      />

      {!tenant && <p className="text-muted">Elige un negocio en el selector.</p>}
      {tenant && (carga.estado === 'nada-que-pedir' || carga.estado === 'cargando') && (
        <div className={estilos.panel} role="status" aria-label="Cargando plantillas">
          <Skeleton className="h-24 w-full" />
        </div>
      )}
      <AvisoDeCarga carga={carga} onReintentar={reintentar} sinPermiso="Necesitas permiso para ver las plantillas de WhatsApp." />

      {items && <div className={`${estilos.columnas} ${conexion.columnasConexion}`}>
        <Formulario id="nueva-plantilla" onSubmit={crear} className={`${estilos.panel} ${estilos.grupo} ${conexion.bloque}`}>
          <h2 className={estilos.titulo}>
            <FileText aria-hidden="true" />
            {editando ? 'Corregir la plantilla' : 'Nueva plantilla'}
          </h2>

          <label className="flex flex-col gap-1 text-sm font-medium text-ink">
            Nombre
            <Input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              id="nombre-plantilla" placeholder="recordatorio_hora"
            />
            <span className="text-xs text-muted">
              Solo minúsculas, números y guion bajo. Es el nombre interno, el cliente no lo ve.
            </span>
          </label>

          <fieldset className="flex flex-col gap-1 text-sm font-medium text-ink">
            <legend className="mb-1">Categoría</legend>
            <div className="flex flex-wrap gap-2">
              {CATEGORIAS.map((c) => (
                <Button
                  key={c.v}
                  type="button"
                  variant={form.category === c.v ? 'secundario' : 'fantasma'}
                  size="chico"
                  aria-pressed={form.category === c.v}
                  onClick={() => setForm({ ...form, category: c.v })}
                >
                  {c.texto}
                </Button>
              ))}
            </div>
            <span className="text-xs text-muted">
              {CATEGORIAS.find((c) => c.v === form.category)?.ayuda}
            </span>
          </fieldset>

          <label className="flex flex-col gap-1 text-sm font-medium text-ink">
            Mensaje
            <Textarea
              required
              rows={4}
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              placeholder="Hola {{1}}, te recordamos tu hora del {{2}}. ¿Nos confirmas?"
              aria-invalid={varsMalNumeradas || undefined}
              aria-describedby={varsMalNumeradas ? 'variables-plantilla-error' : 'variables-plantilla-ayuda'}
            />
            <span id="variables-plantilla-ayuda" className="text-xs text-muted">
              Lo que cambia por cliente va como {'{{1}}'}, {'{{2}}'}… numerado desde 1 y sin saltos.
              {vars.length > 0 && ` Detectamos ${vars.length}.`}
            </span>
          </label>

          {varsMalNumeradas && (
            <div id="variables-plantilla-error" role="alert" className="rounded-campo border border-warn-soft-br bg-warn-soft px-4 py-3 text-dato text-warn-text">
              Las variables van desde {'{{1}}'} y sin saltos. Meta rechaza {'{{1}} {{3}}'} sin decir por qué.
            </div>
          )}

          <span className="flex flex-wrap gap-2">
            <Button type="submit" disabled={creando || recargando || varsMalNumeradas}>
              {creando
                ? 'Guardando…'
                : editando
                  ? 'Guardar los cambios'
                  : 'Crear borrador'}
            </Button>
            {editando && (
              <Button
                type="button"
                variant="secundario"
                onClick={() => {
                  setEditando(null);
                  setForm({ name: '', body: '', category: 'utility' });
                }}
              >
                Dejarla como estaba
              </Button>
            )}
          </span>
          {error && <AvisoResultado tono="error" persistente>{error}</AvisoResultado>}
        </Formulario>

        {items.length === 0 ? (
          <EstadoVacio compacto className={conexion.vacio} titulo="Prepara tu primera plantilla"
            descripcion="Aquí verás tus plantillas y su revisión por Meta. Necesitas una aprobada para escribir fuera de la ventana de 24 horas."
            accion={{ etiqueta: 'Escribir una plantilla', onClick: () => document.getElementById('nombre-plantilla')?.focus() }}
            pideleAIAxTi="Arma una plantilla para avisarle al cliente que llegó su pedido" />
        ) : (
          <ul className={`${estilos.grupo} ${estilos.panel} ${conexion.bloque}`} aria-label="Plantillas guardadas">
            {items.map((p) => (
              <li key={p.id} className="min-w-0 border-t border-line pt-3 first:border-t-0 first:pt-0">
                <div className={`${estilos.metadatos} ${estilos.contenido}`}>
                  <span className="dato text-sm text-ink">{p.name}</span>
                  <span className="text-xs text-muted">{p.language}</span>
                  <Badge role={p.revisionDemorada ? 'bad' : ETIQUETA[p.status].rol}>
                    {ETIQUETA[p.status].texto}
                  </Badge>
                  {/* Desde cuándo (#552). Meta se demora DÍAS y la revisión es
                    asíncrona: «en revisión» sin fecha no dice si hay que
                    esperar o si pasó algo. Y pasadas las 24 h de la ventana,
                    una plantilla trabada es no poder escribirle a nadie. */}
                  {p.diasEnRevision !== null && (
                    <span className={`text-xs ${p.revisionDemorada ? 'text-bad-text' : 'text-muted'}`}>
                      {p.diasEnRevision === 0
                        ? 'mandada hoy'
                        : `hace ${p.diasEnRevision} ${p.diasEnRevision === 1 ? 'día' : 'días'}`}
                    </span>
                  )}
                  {p.status === 'approved' && p.reviewedAt && (
                    <span className="text-xs text-muted">
                      aprobada el{' '}
                      <span className="dato">
                        {new Date(p.reviewedAt).toLocaleDateString('es-CL', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </span>
                  )}
                  {p.variables > 0 && (
                    <span className="text-xs text-muted">
                      {p.variables} {p.variables === 1 ? 'variable' : 'variables'}
                    </span>
                  )}
                </div>
                <p className={`mt-2 whitespace-pre-wrap text-sm text-body ${estilos.contenido}`}>{p.body}</p>
                {/* Solo borrador y rechazada se editan: una en revisión o
                    aprobada la tiene Meta, y el servidor lo rechaza con su
                    motivo. Ofrecerlo igual sería prometer algo que no es. */}
                {(p.status === 'draft' || p.status === 'rejected') && (
                  <div className={`mt-2 ${estilos.acciones}`}>
                    <Button
                      variant="secundario"
                      size="chico"
                      disabled={enviando === p.id || recargando}
                      onClick={() => void aRevision(p)}
                    >
                      {enviando === p.id ? 'Mandando…' : 'Mandar a revisión'}
                    </Button>
                    <Button
                      variant="fantasma"
                      size="chico"
                      onClick={() => {
                        setEditando(p.id);
                        setForm({ name: p.name, body: p.body, category: p.category });
                        document.getElementById('nombre-plantilla')?.focus();
                      }}
                    >
                      Corregir
                    </Button>
                  </div>
                )}
                {/* Lo que hay que hacer cuando se demasió: Meta no tiene una
                  puerta para apurar, así que lo honesto es decir qué sí se
                  puede hacer y no ofrecer un botón que no existe. */}
                {p.revisionDemorada && (
                  <p className="mt-2 rounded-campo border border-bad-soft-br bg-bad-soft px-3 py-2 text-sm text-bad-text">
                    Lleva {p.diasEnRevision} días en revisión. Meta suele contestar en menos de un
                    día: revisa en el Administrador de WhatsApp si pidió algo, o manda otra versión
                    más simple en paralelo.
                  </p>
                )}
                {p.rejectionReason && (
                  <p className="mt-2 rounded-campo border border-bad-soft-br bg-bad-soft px-3 py-2 text-sm text-bad-text">
                    <span className="font-medium">Meta la rechazó:</span> {p.rejectionReason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>}
    </section>
  );
}
