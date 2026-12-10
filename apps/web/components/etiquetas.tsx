'use client';

import { AvisoResultado, EncabezadoDePagina, Formulario, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@iaxti/ui/react';

import { useId, useRef, useState, type FormEvent } from 'react';
import { Badge, Button, EstadoVacio, Input, Skeleton, useSession, type BadgeRole } from '@iaxti/ui/react';
import { Tag } from 'lucide-react';
import { AvisoDeCarga } from './aviso-de-carga';
import { useSelectedTenant } from './tenant-switcher';
import { useCarga } from './use-carga';
import estilos from './configuracion-catalogos.module.css';
import { apiFetch, mensajeDeError, type EtiquetaDto } from '../lib/api';

// Etiquetas (#35, SPEC §29). La API estaba completa —crear, renombrar,
// borrar, asignar a un contacto— y no había pantalla.
//
// El "color" no es decoración: es un ROL de Pulso, y la regla dice que el
// color nunca es el único portador de significado. Por eso la etiqueta
// siempre lleva su nombre, y acá se elige el rol por lo que SIGNIFICA, no
// por cómo se ve.

const ROLES: Array<{ v: EtiquetaDto['role']; texto: string; para: string }> = [
  { v: 'good', texto: 'Bueno', para: 'Algo que quieres que se repita: cliente frecuente, pagó al día.' },
  { v: 'warn', texto: 'Ojo', para: 'Algo que mirar: pidió descuento, no contesta hace rato.' },
  { v: 'bad', texto: 'Problema', para: 'Algo que atender: reclamo, pago atrasado.' },
  { v: 'action', texto: 'Por hacer', para: 'Algo pendiente de tu lado.' },
  { v: 'info', texto: 'Dato', para: 'Contexto sin urgencia: vino por Instagram.' },
  { v: 'neutral', texto: 'Sin color', para: 'Solo para agrupar.' },
];

export function Etiquetas() {
  const tenant = useSelectedTenant();
  return <EtiquetasDelNegocio key={tenant} tenant={tenant} />;
}

function EtiquetasDelNegocio({ tenant }: { tenant: string | null }) {
  const { config, session } = useSession();
  const { carga, recargando, reintentar } = useCarga<EtiquetaDto[]>('/tags');
  const idTipo = useId();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', role: 'neutral' as EtiquetaDto['role'] });
  const [guardando, setGuardando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function crear(e: FormEvent) {
    e.preventDefault();
    if (!session || !tenant || guardando || recargando) return;
    setGuardando(true);
    setError(null);
    try {
      await apiFetch(config, session, tenant, '/tags', { method: 'POST', body: JSON.stringify(form) });
      setForm({ name: '', role: form.role });
      setError(null);
      reintentar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarRol(t: EtiquetaDto, role: EtiquetaDto['role']) {
    if (!session || !tenant || ocupado || recargando) return;
    setOcupado(t.id);
    setError(null);
    try {
      await apiFetch(config, session, tenant, `/tags/${t.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: t.name, role }),
      });
      setError(null);
      reintentar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setOcupado(null);
    }
  }

  async function borrar(t: EtiquetaDto) {
    if (!session || !tenant || ocupado || recargando) return;
    setOcupado(t.id);
    setError(null);
    try {
      await apiFetch(config, session, tenant, `/tags/${t.id}`, { method: 'DELETE' });
      setError(null);
      reintentar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setOcupado(null);
    }
  }

  /**
   * El estado vacío ofrece una acción, y la acción es llevar al campo (#588).
   *
   * El panel que había explicaba bien para qué sirven las etiquetas y no
   * ofrecía NADA: el formulario está justo arriba, pero quien llega a una
   * pantalla vacía no tiene por qué deducir que lo que busca está más arriba
   * de lo que está leyendo. `EstadoVacio` existe para eso —«una pantalla
   * vacía que solo dice que está vacía es un callejón»— y además pone el
   * puente al Agente General, que es la vía del producto (ADR-0025).
   */
  const campoNombre = useRef<HTMLInputElement>(null);

  const items = carga.estado === 'ok' ? carga.dato : null;

  return (
    <section className={`${estilos.vista} ${estilos.operacion}`} aria-busy={recargando}>
      <EncabezadoDePagina
        className={estilos.encabezado}
        titulo="Etiquetas"
        apoyo="Para marcar contactos y encontrarlos después. El color dice de qué tipo es, pero el nombre se ve siempre: nadie tiene que acordarse de qué significaba el amarillo."
      />

      {!tenant && <p className="text-muted">Elige un negocio en el selector.</p>}
      {tenant && (carga.estado === 'nada-que-pedir' || carga.estado === 'cargando') && (
        <div className={estilos.panel} role="status" aria-label="Cargando etiquetas">
          <Skeleton className="h-24 w-full" />
        </div>
      )}
      <AvisoDeCarga carga={carga} onReintentar={reintentar} sinPermiso="Necesitas permiso para ver las etiquetas." />

      {items && <div className={estilos.columnas}>
        <Formulario onSubmit={crear} className={`${estilos.panel} ${estilos.grupo}`}>
          <h2 className={estilos.titulo}><Tag aria-hidden="true" /> Nueva etiqueta</h2>
          <div className={estilos.enLinea}>
            <label className={`${estilos.campoFlexible} flex flex-col gap-1 text-sm font-medium text-ink`}>
              Cómo se llama
              <Input
                ref={campoNombre}
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Cliente frecuente"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-ink">
              <span id={idTipo}>Qué tipo es</span>
              <Select
                value={form.role}
                onValueChange={(valor) => setForm({ ...form, role: valor as EtiquetaDto['role'] })}
              >
                <SelectTrigger aria-labelledby={idTipo} className="h-control bg-field text-base">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => (
                    <SelectItem key={r.v} value={r.v}>{r.texto}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>
          <span className="text-xs text-muted">{ROLES.find((r) => r.v === form.role)?.para}</span>
          <span className={`${estilos.metadatos} ${estilos.contenido} text-xs text-muted`}>
            Vista previa <Badge role={form.role as BadgeRole}>{form.name || 'Tu etiqueta'}</Badge>
          </span>
          {error && <AvisoResultado tono="error">{error}</AvisoResultado>}
          <div>
            <Button type="submit" aria-disabled={guardando || recargando} className="aria-disabled:opacity-50">
              {guardando ? 'Creando…' : 'Crear'}
            </Button>
          </div>
        </Formulario>

        {items.length === 0 ? (
          <EstadoVacio
            compacto conMarca className={estilos.vacioOperacion} titulo="Todavía no hay etiquetas"
            descripcion="Sirven para marcar contactos por algo que a tu negocio le importa y después filtrarlos. Aparecen en la ficha y en la bandeja."
            accion={{ etiqueta: 'Crear la primera', onClick: () => campoNombre.current?.focus() }}
            pideleAIAxTi="¿Qué etiquetas me conviene crear para mis contactos?"
          />
        ) : (
          <div className={estilos.panel}>
            <h2 className={estilos.titulo}>Etiquetas del negocio</h2>
            <ul className="mt-2" aria-label="Etiquetas guardadas">
              {items.map((t) => (
                <li
                  key={t.id}
                  className={estilos.fila}
                >
                  <div className={estilos.nombre}><Badge role={t.role as BadgeRole}>{t.name}</Badge></div>
                  <div className={estilos.acciones}>
                    <Select
                      value={t.role}
                      disabled={ocupado === t.id || recargando}
                      onValueChange={(valor) => void cambiarRol(t, valor as EtiquetaDto['role'])}
                    >
                      <SelectTrigger className="h-9 bg-field text-sm" aria-label={`Tipo de ${t.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLES.map((r) => (
                          <SelectItem key={r.v} value={r.v}>{r.texto}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button variant="quitar" size="chico" aria-label={`Borrar etiqueta ${t.name}`} disabled={ocupado === t.id || recargando} onClick={() => void borrar(t)}>
                      Borrar
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>}
    </section>
  );
}
