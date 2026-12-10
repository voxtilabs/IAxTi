'use client';

import { useState, type FormEvent } from 'react';
import { CalendarOff, CalendarPlus, Info, Plus } from 'lucide-react';
import { AvisoResultado, Button, Checkbox, Formulario, Input, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, avisoDe } from '../lib/api';
import { AvisoDeCarga } from './aviso-de-carga';
import { PanelCargando } from './panel-cargando';
import { useCarga } from './use-carga';
import estilos from './agenda.module.css';

/**
 * Los días que no abro (#1281).
 *
 * `availability` guarda el horario por día de la semana, así que un feriado no
 * tenía dónde ir: el 18 de septiembre de 2026 cae viernes, y una barbería que
 * atiende los viernes confirmaba horas para ese día. Con el asistente tomando
 * horas solo, el cliente llegaba a la puerta cerrada con una confirmación de
 * WhatsApp en la mano.
 *
 * La única salida era quitar el horario del viernes completo —perdiendo la
 * configuración— y volver a ponerlo el lunes.
 */
// Exportado para que las pruebas del panel TIPEN su simulacro: si este DTO
// cambia, la prueba deja de compilar en vez de medir una forma que ya no es.
export interface Cierre {
  id: string;
  ownerId: string | null;
  desde: string;
  hasta: string;
  motivo: string | null;
}

/** `2030-06-11` → `11 de junio`. El año solo si no es el que corre. */
const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

export function comoFecha(dia: string, anioActual: number): string {
  const [a, m, d] = dia.split('-').map(Number);
  const mes = MESES[m - 1] ?? '';
  return a === anioActual ? `${d} de ${mes}` : `${d} de ${mes} de ${a}`;
}

/** `desde` y `hasta` iguales es un día, no un rango de un día. */
export function comoRango(cierre: Pick<Cierre, 'desde' | 'hasta'>, anioActual: number): string {
  const desde = comoFecha(cierre.desde, anioActual);
  return cierre.desde === cierre.hasta ? desde : `${desde} al ${comoFecha(cierre.hasta, anioActual)}`;
}

export function DiasCerrados() {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  // Solo lo que viene, y el día de corte lo calcula el servidor con la zona
  // del negocio. Calcularlo acá con `toISOString()` da UTC, y en Chile a
  // partir de las 21:00 eso ya es mañana: un cierre de hoy desaparecía de la
  // lista justo la noche anterior al día que cierra.
  const { carga, recargando, reintentar } = useCarga<Cierre[]>('/agenda/cierres');
  // `warning` y no `success` para las citas que quedaron adentro: no es un
  // logro, es algo que alguien tiene que ir a resolver.
  const [aviso, setAviso] = useState<{ tono: 'error' | 'warning'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [form, setForm] = useState({ desde: '', hasta: '', motivo: '', todoElNegocio: false });

  async function cerrar(e: FormEvent) {
    e.preventDefault();
    if (!session || !tenant || ocupado) return;
    setOcupado('nuevo');
    try {
      const r = (await apiFetch(config, session, tenant, '/agenda/cierres', {
        method: 'POST',
        body: JSON.stringify({
          desde: form.desde,
          // Un día suelto se manda sin `hasta`: el servidor lo cierra solo.
          hasta: form.hasta || undefined,
          motivo: form.motivo || undefined,
          todoElNegocio: form.todoElNegocio || undefined,
        }),
      })) as { citasAfectadas?: { id: string }[] };
      const cuantas = r.citasAfectadas?.length ?? 0;
      // Cerrar NO cancela nada, y eso hay que decirlo donde se decide: si
      // quedaron citas adentro, alguien tiene que avisarle a esas personas.
      setAviso(
        cuantas === 0
          ? null
          : {
              tono: 'warning',
              texto:
                cuantas === 1
                  ? 'Queda 1 cita tomada en esos días. No se canceló: avísale tú y muévela o cancélala desde la agenda.'
                  : `Quedan ${cuantas} citas tomadas en esos días. No se cancelaron: avísales tú y muévelas o cancélalas desde la agenda.`,
            },
      );
      setForm({ desde: '', hasta: '', motivo: '', todoElNegocio: false });
      reintentar();
    } catch (err) {
      setAviso({ tono: 'error', texto: avisoDe(err).texto });
    } finally {
      setOcupado(null);
    }
  }

  async function reabrir(cierre: Cierre) {
    if (!session || !tenant || ocupado) return;
    setOcupado(cierre.id);
    try {
      await apiFetch(config, session, tenant, `/agenda/cierres/${cierre.id}`, { method: 'DELETE' });
      setAviso(null);
      reintentar();
    } catch (err) {
      setAviso({ tono: 'error', texto: avisoDe(err).texto });
    } finally {
      setOcupado(null);
    }
  }

  const marco = `${estilos.ajuste} ${estilos.cierres}`;
  const titulo = 'Días que no abro';
  const encabezado = (
    <header className={estilos.encabezadoAjuste}>
      <h2 className={estilos.tituloSeccion}><CalendarOff aria-hidden="true" /> Feriados y vacaciones</h2>
      <p className={estilos.descripcion}>Las fechas cerradas quedan fuera de la disponibilidad de la agenda y del asistente.</p>
    </header>
  );

  if (carga.estado === 'nada-que-pedir') return null;
  if (carga.estado === 'cargando') {
    return <PanelCargando etiqueta={titulo} className={`${marco} ${estilos.cargaCierres}`} alto={258} filas={2} />;
  }
  if (carga.estado !== 'ok') {
    return (
      <section aria-label={titulo} className={marco}>
        {encabezado}
        <div className="mt-2">
          <AvisoDeCarga
            carga={carga}
            onReintentar={reintentar}
            sinPermiso="Los días cerrados los configura quien administra la agenda."
          />
        </div>
      </section>
    );
  }
  const cierres = carga.dato;
  const anio = new Date().getFullYear();

  return (
    <section aria-label={titulo} aria-busy={recargando} className={marco}>
      {encabezado}
      {aviso && <AvisoResultado tono={aviso.tono}>{aviso.texto}</AvisoResultado>}

      <div className={estilos.horarioCuerpo}>
        <div className={estilos.horarioListado}>
          <h3 className={estilos.subtituloAjuste}>Días cerrados</h3>
          {cierres.length === 0 ? (
            <p className={`${estilos.descripcion} ${estilos.listaCierresVacia}`}>No tienes ningún día cerrado.</p>
          ) : (
            <ul className={estilos.franjas}>
              {cierres.map((c) => (
                <li key={c.id} className={estilos.cierre}>
                  <div>
                    <span className={estilos.franjaDia}>{comoRango(c, anio)}</span>
                    {(c.motivo || c.ownerId === null) && (
                      <p className={estilos.descripcion}>{[c.motivo, c.ownerId === null ? 'Todo el negocio' : null].filter(Boolean).join(' · ')}</p>
                    )}
                  </div>
                  <Button
                    variant="quitar"
                    size="chico"
                    className={`${estilos.accion} ${estilos.quitar}`}
                    disabled={Boolean(ocupado)}
                    onClick={() => void reabrir(c)}
                  >
                    <CalendarPlus aria-hidden="true" /> {ocupado === c.id ? 'Reabriendo…' : 'Reabrir'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Formulario onSubmit={cerrar} aria-label="Agregar un cierre" className={`${estilos.horarioForm} ${estilos.cierresForm}`}>
          <h3 className={estilos.subtituloAjuste}>Agregar un cierre</h3>
          <label className={estilos.campo}>
            Día
            <Input
              type="date"
              required
              value={form.desde}
              onChange={(e) => setForm({ ...form, desde: e.target.value })}
            />
          </label>
          <label className={estilos.campo}>
            Hasta (si son varios)
            <Input
              type="date"
              min={form.desde || undefined}
              value={form.hasta}
              onChange={(e) => setForm({ ...form, hasta: e.target.value })}
            />
          </label>
          <label className={`${estilos.campo} ${estilos.diaCampo}`}>
            Motivo
            <Input
              placeholder="Vacaciones, 18 de septiembre"
              value={form.motivo}
              onChange={(e) => setForm({ ...form, motivo: e.target.value })}
            />
          </label>
          <label className={estilos.cierreEquipo}>
            <Checkbox
              checked={form.todoElNegocio}
              onCheckedChange={(marcado) => setForm({ ...form, todoElNegocio: marcado === true })}
            />
            Para todo el equipo
          </label>
          <Button type="submit" size="chico" variant="secundario" className={estilos.agregar} disabled={Boolean(ocupado) || !form.desde}>
            <Plus aria-hidden="true" /> {ocupado === 'nuevo' ? 'Cerrando…' : 'Cerrar estos días'}
          </Button>
        </Formulario>
      </div>
      <p className={`${estilos.pieFormulario} ${estilos.notaHorario}`}>
        <Info aria-hidden="true" /> <span>Cerrar no cancela las citas ya tomadas. Te avisamos si quedan citas en esas fechas.</span>
      </p>
    </section>
  );
}
