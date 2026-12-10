'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { AvisoResultado, Badge, Button, Checkbox, EncabezadoDePagina, EstadoVacio, Formulario, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, useSession } from '@iaxti/ui/react';
import { SlidersHorizontal } from 'lucide-react';
import { AvisoDeCarga } from './aviso-de-carga';
import { useSelectedTenant } from './tenant-switcher';
import { useCarga } from './use-carga';
import estilos from './configuracion-catalogos.module.css';
import { apiFetch, avisoDe, mensajeDeError, type CampoDto } from '../lib/api';

// Campos propios del negocio (#34, SPEC §10).
//
// La API estaba desde #34 y no había pantalla: los campos solo se podían
// declarar llamándola a mano. Y la ficha de contacto YA recibe los valores
// (`contact.custom`) — o sea que el dato llegaba al navegador y se tiraba.
//
// Es la promesa de "el CRM se adapta a tu negocio": una barbería guarda el
// tipo de corte, una inmobiliaria el barrio que busca.

const TIPOS: Array<{ v: CampoDto['type']; texto: string; ayuda: string }> = [
  { v: 'texto', texto: 'Texto', ayuda: 'Cualquier cosa escrita.' },
  { v: 'numero', texto: 'Número', ayuda: 'Cantidades, tallas, metros.' },
  { v: 'fecha', texto: 'Fecha', ayuda: 'Un día concreto.' },
  { v: 'lista', texto: 'Lista', ayuda: 'Opciones fijas que tú defines.' },
  { v: 'si_no', texto: 'Sí o no', ayuda: 'Una marca.' },
  { v: 'moneda', texto: 'Monto', ayuda: 'En pesos.' },
];

const ENTIDADES: Array<{ v: CampoDto['entity']; texto: string }> = [
  { v: 'contact', texto: 'Contactos' },
  { v: 'deal', texto: 'Oportunidades' },
  { v: 'company', texto: 'Empresas' },
];

export function Campos() {
  const tenant = useSelectedTenant();
  return <CamposDelNegocio key={tenant} tenant={tenant} />;
}

function CamposDelNegocio({ tenant }: { tenant: string | null }) {
  const { config, session } = useSession();
  const { carga, recargando, reintentar } = useCarga<CampoDto[]>('/campos');
  const idCampos = useId();
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [quitando, setQuitando] = useState<string | null>(null);
  const [cambiando, setCambiando] = useState<string | null>(null);
  const [form, setForm] = useState({
    entity: 'contact' as CampoDto['entity'],
    label: '',
    type: 'texto' as CampoDto['type'],
    opciones: '',
    visibleIa: true,
  });

  async function crear(e: FormEvent) {
    e.preventDefault();
    if (!session || !tenant || guardando || recargando) return;
    setGuardando(true);
    try {
      await apiFetch(config, session, tenant, '/campos', {
        method: 'POST',
        body: JSON.stringify({
          entity: form.entity,
          label: form.label,
          type: form.type,
          visibleIa: form.visibleIa,
          ...(form.type === 'lista'
            ? { options: form.opciones.split(',').map((o) => o.trim()).filter(Boolean) }
            : {}),
        }),
      });
      setForm({ ...form, label: '', opciones: '' });
      setError(null);
      reintentar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  /**
   * Mostrar u ocultar el campo al asistente, sin borrarlo.
   *
   * Hasta que existió `PATCH /campos/:id` (#534), la ÚNICA forma de cambiar
   * esto era quitar el campo y declararlo de nuevo — y quitarlo deja su valor
   * suelto en cada ficha de contacto, porque el valor se guarda contra la
   * llave. O sea que corregir un «visible al asistente» marcado por error
   * costaba los datos de todos los contactos que lo tenían lleno.
   *
   * Es el único de los cuatro atributos editables que llega a la pantalla por
   * ahora, y a propósito: es el que decide qué información del negocio sale
   * hacia el modelo, así que es el que de verdad duele mal puesto. El nombre
   * se puede cambiar por la API y todavía no por acá.
   *
   * Y queda auditado con quién lo hizo: eso es lo que #534 vino a arreglar.
   */
  async function cambiarVisibleIa(c: CampoDto) {
    if (!session || !tenant || cambiando || recargando) return;
    setCambiando(c.id);
    try {
      await apiFetch(config, session, tenant, `/campos/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ visibleIa: !c.visibleIa }),
      });
      setError(null);
      reintentar();
    } catch (err) {
      // `avisoDe` conserva `code · requestId` (#659).
      setError(avisoDe(err).texto);
    } finally {
      setCambiando(null);
    }
  }

  async function quitar(c: CampoDto) {
    if (!session || !tenant || quitando || recargando) return;
    setQuitando(c.id);
    try {
      await apiFetch(config, session, tenant, `/campos/${c.id}`, { method: 'DELETE' });
      setError(null);
      reintentar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setQuitando(null);
    }
  }

  const campoNombre = useRef<HTMLInputElement>(null);
  const campos = carga.estado === 'ok' ? carga.dato : null;
  const porEntidad = ENTIDADES.map((e) => ({ ...e, items: campos?.filter((c) => c.entity === e.v) ?? [] }));

  return (
    <section className={`${estilos.vista} ${estilos.operacion}`} aria-busy={recargando}>
      <EncabezadoDePagina
        className={estilos.encabezado}
        titulo="Campos propios de tu negocio"
        apoyo="Lo que a tu negocio le importa guardar y el CRM no trae de fábrica: el tipo de corte, el barrio que busca, la talla. Aparecen en la ficha de cada contacto."
      />

      {!tenant && <p className="text-muted">Elige un negocio en el selector.</p>}
      {tenant && (carga.estado === 'nada-que-pedir' || carga.estado === 'cargando') && (
        <div className={estilos.panel} role="status" aria-label="Cargando campos">
          <Skeleton className="h-24 w-full" />
        </div>
      )}
      <AvisoDeCarga carga={carga} onReintentar={reintentar} sinPermiso="Necesitas permiso para ver los campos propios." />

      {campos && <div className={estilos.columnas}>
        <Formulario onSubmit={crear} className={`${estilos.panel} ${estilos.grupo}`}>
          <h2 className={estilos.titulo}><SlidersHorizontal aria-hidden="true" /> Agregar un campo</h2>

          <div className={estilos.camposPropios}>
            <label className={estilos.campo}>
              Cómo se llama
              <Input
                required
                ref={campoNombre}
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                placeholder="Tipo de corte"
              />
            </label>
            <label className={estilos.campo}>
              <span id={`${idCampos}-entidad`}>Dónde va</span>
              <Select
                value={form.entity}
                onValueChange={(valor) => setForm({ ...form, entity: valor as CampoDto['entity'] })}
              >
                <SelectTrigger aria-labelledby={`${idCampos}-entidad`} className="h-control bg-field text-base">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ENTIDADES.map((e) => (
                    <SelectItem key={e.v} value={e.v}>{e.texto}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className={estilos.campo}>
              <span id={`${idCampos}-tipo`}>Qué guarda</span>
              <Select
                value={form.type}
                onValueChange={(valor) => setForm({ ...form, type: valor as CampoDto['type'] })}
              >
                <SelectTrigger aria-labelledby={`${idCampos}-tipo`} className="h-control bg-field text-base" aria-describedby={`${idCampos}-ayuda-tipo`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS.map((t) => (
                    <SelectItem key={t.v} value={t.v}>{t.texto}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span id={`${idCampos}-ayuda-tipo`} className={estilos.ayuda}>{TIPOS.find((t) => t.v === form.type)?.ayuda}</span>
            </label>
          </div>

          {form.type === 'lista' && (
            <label className={estilos.campo}>
              Las opciones, separadas por coma
              <Input
                required
                value={form.opciones}
                onChange={(e) => setForm({ ...form, opciones: e.target.value })}
                placeholder="Corte, Color, Peinado"
              />
            </label>
          )}

          <label className="flex items-start gap-2 text-sm text-ink">
            <Checkbox
              aria-label="El asistente puede usarlo"
              aria-describedby={`${idCampos}-ayuda-asistente`}
              checked={form.visibleIa}
              onCheckedChange={(marcado) => setForm({ ...form, visibleIa: marcado === true })}
              className="mt-1"
            />
            <span>
              El asistente puede usarlo
              <span id={`${idCampos}-ayuda-asistente`} className="block text-xs text-muted">
                Si lo apagas, el dato se guarda igual pero no viaja al modelo. Útil para lo que no
                quieres que salga de tu negocio.
              </span>
            </span>
          </label>

          <span>
            <Button type="submit" disabled={guardando || recargando}>
              {guardando ? 'Agregando…' : 'Agregar campo'}
            </Button>
          </span>
          {error && <AvisoResultado tono="error" persistente>{error}</AvisoResultado>}
        </Formulario>

        {campos.length === 0 ? (
          <EstadoVacio compacto conMarca
            className={estilos.vacioOperacion}
            titulo="Todavía no hay campos propios"
            descripcion="El CRM ya guarda nombre, teléfono, correo y RUT. Agrega los datos que necesites en las fichas de contactos, oportunidades o empresas."
            accion={{ etiqueta: 'Agregar el primero', onClick: () => campoNombre.current?.focus() }}
          />
        ) : (
          <div className={estilos.grupo}>{porEntidad
            .filter((e) => e.items.length > 0)
            .map((e) => (
              <div key={e.v} className={estilos.panel}>
                <h2 className={estilos.titulo}>{e.texto}</h2>
                <ul className="mt-2" aria-label={`Campos de ${e.texto.toLowerCase()}`}>
                  {e.items.map((c) => (
                    <li key={c.id} className={estilos.fila}>
                      <span className={estilos.nombre}>
                        <span className="block text-sm font-medium text-ink">{c.label}</span>
                        <span className="dato block text-xs text-muted">{c.key}</span>
                        {c.options.length > 0 && <span className="text-xs text-muted">{c.options.join(' · ')}</span>}
                        <span className={estilos.opciones}>
                          <Badge role="neutral">{TIPOS.find((t) => t.v === c.type)?.texto ?? c.type}</Badge>
                          {!c.visibleIa && <Badge role="warn">Oculto al asistente</Badge>}
                        </span>
                      </span>
                      <div className={estilos.acciones}>
                        <Button
                          variant="fantasma"
                          size="chico"
                          aria-label={`${c.visibleIa ? 'Ocultar' : 'Mostrar'} ${c.label} al asistente`}
                          disabled={cambiando === c.id || recargando}
                          onClick={() => void cambiarVisibleIa(c)}
                        >
                          {cambiando === c.id
                            ? '…'
                            : c.visibleIa
                              ? 'Ocultar al asistente'
                              : 'Mostrar al asistente'}
                        </Button>
                        <Button
                          variant="quitar"
                          size="chico"
                          aria-label={`Quitar campo ${c.label}`}
                          disabled={quitando === c.id || recargando}
                          onClick={() => void quitar(c)}
                        >
                          Quitar
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}</div>
        )}
      </div>}
    </section>
  );
}
