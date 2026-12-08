'use client';

import { useRef, useState, type FormEvent } from 'react';
import { MessageSquareText } from 'lucide-react';
import { AvisoResultado, Badge, Button, EstadoVacio, Formulario, Input, Skeleton, Textarea, useSession } from '@iaxti/ui/react';
import { AvisoDeCarga } from './aviso-de-carga';
import { useSelectedTenant } from './tenant-switcher';
import { useCarga } from './use-carga';
import { apiFetch, renderQuickReply, type QuickReplyDto } from '../lib/api';
import estilos from './ajustes-de-operacion.module.css';

/**
 * Atajos de respuesta (#460).
 *
 * `POST /quick-replies` y `DELETE /quick-replies/:id` existen desde #39 y
 * la única pantalla que los tocaba era el desplegable de la bandeja, que
 * solo los LEE. Para tener un atajo había que crearlo llamando a la API a
 * mano; para borrar uno con una falta de ortografía, lo mismo.
 *
 * Un atajo mal escrito se manda muchas veces antes de que alguien se
 * atreva a pedir que lo arreglen.
 */
export function AtajosDeRespuesta() {
  const tenant = useSelectedTenant();
  return tenant ? <AtajosDelNegocio key={tenant} tenant={tenant} /> : null;
}

function AtajosDelNegocio({ tenant }: { tenant: string }) {
  const { config, session } = useSession();
  const { carga, recargando, reintentar } = useCarga<QuickReplyDto[]>('/quick-replies');
  // Para que el vacío pueda llevar el cursor acá (#588). Arriba con los otros
  // hooks y no cerca de su uso: `rules-of-hooks` es ERROR en este repo porque
  // un hook después de un `return` ya reventó la bandeja una vez (#561).
  const campoAtajo = useRef<HTMLInputElement>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [form, setForm] = useState({ shortcut: '', body: '', scope: 'mio' as 'mio' | 'negocio' });
  const [creando, setCreando] = useState(false);
  const [borrando, setBorrando] = useState<string | null>(null);


  async function crear(e: FormEvent) {
    e.preventDefault();
    if (!session || !tenant || creando) return;
    setCreando(true);
    try {
      await apiFetch(config, session, tenant, '/quick-replies', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setForm({ shortcut: '', body: '', scope: form.scope });
      setAviso(null);
      reintentar();
    } catch (err) {
      // Un atajo del negocio lo administra quien supervisa: el servidor lo
      // dice con su propio mensaje y acá se muestra tal cual.
      setAviso((err as Error).message);
    } finally {
      setCreando(false);
    }
  }

  async function borrar(a: QuickReplyDto) {
    if (!session || !tenant || borrando) return;
    setBorrando(a.id);
    try {
      await apiFetch(config, session, tenant, `/quick-replies/${a.id}`, { method: 'DELETE' });
      setAviso(null);
      reintentar();
    } catch (err) {
      setAviso((err as Error).message);
    } finally {
      setBorrando(null);
    }
  }

  const items = carga.estado === 'ok' ? carga.dato : null;

  return (
    <section className={`${estilos.panel} ${estilos.grupo}`} aria-labelledby="atajos-de-respuesta" aria-busy={recargando}>
      <header>
        <h2 id="atajos-de-respuesta" className={estilos.titulo}><MessageSquareText aria-hidden="true" /> Atajos de respuesta</h2>
        <p className={`${estilos.ayuda} mt-1`}>
          En la bandeja los encuentras en el botón «/». Los atajos del negocio están disponibles para todo el equipo.
        </p>
      </header>
      <AvisoDeCarga carga={carga} onReintentar={reintentar} sinPermiso="Necesitas permiso para ver los atajos de respuesta." />
      {(carga.estado === 'nada-que-pedir' || carga.estado === 'cargando') && (
        <Skeleton className="h-24 w-full" role="status" aria-label="Cargando atajos de respuesta" />
      )}
      {items && (
        <div className={estilos.columnas}>
          <Formulario onSubmit={crear} className={estilos.grupo}>
            {aviso && <AvisoResultado tono="error" persistente>{aviso}</AvisoResultado>}
            <div className={estilos.enLinea}>
              <label className={`${estilos.campoFlexible} ${estilos.campo}`}>
                Nombre del atajo
                <Input
                  ref={campoAtajo}
                  required
                  value={form.shortcut}
                  onChange={(e) => setForm({ ...form, shortcut: e.target.value })}
                  placeholder="horario"
                  className="dato"
                />
              </label>
              <fieldset className={estilos.campo}>
                <legend>De quién es</legend>
                <span className={estilos.opciones}>
                  {(['mio', 'negocio'] as const).map((alcance) => (
                    <Button
                      key={alcance}
                      type="button"
                      variant={form.scope === alcance ? 'secundario' : 'fantasma'}
                      aria-pressed={form.scope === alcance}
                      onClick={() => setForm({ ...form, scope: alcance })}
                    >
                      {alcance === 'mio' ? 'Mío' : 'Del negocio'}
                    </Button>
                  ))}
                </span>
              </fieldset>
            </div>
            <label className={estilos.campo}>
              Texto
              <Textarea
                required
                rows={2}
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                placeholder="Hola {{nombre}}, atendemos de lunes a viernes de 9 a 18."
              />
              <span className={estilos.ayuda}>
                {'{{nombre}}'} y {'{{telefono}}'} se reemplazan por los del contacto al pegarlo.
              </span>
            </label>
            <div>
              <Button type="submit" variant="secundario" disabled={creando || recargando}>
                {creando ? 'Guardando…' : 'Guardar atajo'}
              </Button>
            </div>
          </Formulario>

          {items.length === 0 ? (
            <EstadoVacio
              compacto
              className={estilos.vacioOperacion}
              titulo="Todavía no hay atajos"
              descripcion="Son respuestas que escribes una vez y mandas con dos teclas desde la bandeja. El primero suele ser el horario de atención."
              accion={{ etiqueta: 'Escribir el primero', onClick: () => campoAtajo.current?.focus() }}
              pideleAIAxTi="¿Qué atajos de respuesta me conviene tener para mi negocio?"
            />
          ) : (
            <ul className={estilos.listaPlana} aria-label="Atajos guardados">
              {items.map((a) => (
                <li key={a.id} className={estilos.fila}>
                  <div className={estilos.nombre}>
                    <div className={estilos.metadatos}>
                      <span className="dato text-sm text-ink">/{a.shortcut}</span>
                      <Badge role="neutral">{a.userId ? 'Mío' : 'Del negocio'}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-body">
                      {renderQuickReply(a.body, { nombre: 'Ana', telefono: '+56 9 1234 5678' })}
                    </p>
                  </div>
                  <Button
                    variant="fantasma"
                    size="chico"
                    aria-label={`Borrar atajo ${a.shortcut}`}
                    disabled={borrando === a.id || recargando}
                    onClick={() => void borrar(a)}
                  >
                    {borrando === a.id ? 'Borrando…' : 'Borrar'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
