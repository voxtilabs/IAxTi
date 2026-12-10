'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquareText } from 'lucide-react';
import { AvisoResultado, Badge, Button, EstadoVacio, Formulario, Input, Skeleton, Textarea, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, renderQuickReply, type QuickReplyDto, mensajeDeError } from '../lib/api';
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
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [items, setItems] = useState<QuickReplyDto[] | null>(null);
  // Para que el vacío pueda llevar el cursor acá (#588). Arriba con los otros
  // hooks y no cerca de su uso: `rules-of-hooks` es ERROR en este repo porque
  // un hook después de un `return` ya reventó la bandeja una vez (#561).
  const campoAtajo = useRef<HTMLInputElement>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [form, setForm] = useState({ shortcut: '', body: '', scope: 'mio' as 'mio' | 'negocio' });
  const [creando, setCreando] = useState(false);
  const [borrando, setBorrando] = useState<string | null>(null);


  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      setItems(await apiFetch<QuickReplyDto[]>(config, session, tenant, '/quick-replies'));
    } catch (err) {
      setAviso(mensajeDeError(err));
      setItems([]);
    }
  }, [config, session, tenant]);
  useEffect(() => void cargar(), [cargar]);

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
      await cargar();
    } catch (err) {
      // Un atajo del negocio lo administra quien supervisa: el servidor lo
      // dice con su propio mensaje y acá se muestra tal cual.
      setAviso(mensajeDeError(err));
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
      await cargar();
    } catch (err) {
      setAviso(mensajeDeError(err));
    } finally {
      setBorrando(null);
    }
  }

  if (!tenant) return null;

  if (items === null) return <Skeleton className="h-24 w-full" role="status" aria-label="Cargando atajos de respuesta" />;

  return (
    <section className={`${estilos.panel} ${estilos.grupo}`} aria-labelledby="atajos-de-respuesta">
      <header>
        <h2 id="atajos-de-respuesta" className={estilos.titulo}><MessageSquareText aria-hidden="true" /> Atajos de respuesta</h2>
        <p className={`${estilos.ayuda} mt-1`}>
          En la bandeja aparecen en el botón «/». Los del negocio los ve todo el equipo.
        </p>
      </header>

      {aviso && <AvisoResultado tono="error">{aviso}</AvisoResultado>}

      <div className={estilos.atajos}>
        <Formulario onSubmit={crear} className={estilos.grupo}>
          <div className={estilos.enLinea}>
            <label className={`${estilos.campo} ${estilos.campoFlexible}`}>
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
                {(['mio', 'negocio'] as const).map((s) => (
                  <Button
                    key={s}
                    type="button"
                    variant={form.scope === s ? 'secundario' : 'fantasma'}
                    size="chico"
                    aria-pressed={form.scope === s}
                    onClick={() => setForm({ ...form, scope: s })}
                  >
                    {s === 'mio' ? 'Mío' : 'Del negocio'}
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
              /* Largo, no sin límite (#1150): este texto se lee en un
                 teléfono. Escribirlo en una línea de mil píxeles es editarlo
                 en un medio que no se parece al real, y a esa medida el ojo
                 pierde el renglón al volver. */
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              placeholder="Hola {{nombre}}, atendemos de lunes a viernes de 9 a 18."
            />
            <span className={estilos.ayuda}>
              {'{{nombre}}'} y {'{{telefono}}'} se reemplazan por los del contacto al pegarlo.
            </span>
          </label>
          <span>
            {/* Secundario: va bajo «Guardar» de la bandeja, que es el primario de
                /ajustes/bandeja (Mesón, #1346). */}
            <Button type="submit" variant="secundario" disabled={creando}>
              {creando ? 'Guardando…' : 'Guardar atajo'}
            </Button>
          </span>
        </Formulario>

        {items.length === 0 ? (
          /**
           * Una línea de texto gris no era un estado vacío (#588): decía que no
           * había nada y no ofrecía nada. El atajo que casi todos escriben
           * primero es el horario, así que la acción lleva al campo con eso ya
           * dicho en la descripción.
           */
          <EstadoVacio
            compacto
            className={estilos.vacioAtajos}
            titulo="Todavía no hay atajos"
            descripcion="El primero suele ser el horario de atención."
            accion={{ etiqueta: 'Escribir el primero', onClick: () => campoAtajo.current?.focus() }}
            pideleAIAxTi="¿Qué atajos de respuesta me conviene tener para mi negocio?"
          />
        ) : (
          <ul className={estilos.listaAtajos} aria-label="Atajos guardados">
            {items.map((a) => (
              <li key={a.id} className={estilos.filaAtajo}>
                <div className={estilos.textoAtajo}>
                  <div className={estilos.opciones}>
                    <span className="dato text-sm text-ink">/{a.shortcut}</span>
                    <Badge role="neutral">{a.userId ? 'Mío' : 'Del negocio'}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-body">
                    {renderQuickReply(a.body, { nombre: 'Ana', telefono: '+56 9 1234 5678' })}
                  </p>
                </div>
                <Button
                  variant="quitar"
                  size="chico"
                  aria-label={`Borrar atajo ${a.shortcut}`}
                  disabled={borrando === a.id}
                  onClick={() => void borrar(a)}
                >
                  {borrando === a.id ? 'Borrando…' : 'Borrar'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
