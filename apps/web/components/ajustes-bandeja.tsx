'use client';

import { AvisoResultado, EncabezadoDePagina, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@iaxti/ui/react';

import { useState, type FormEvent } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button, Input, Skeleton, useSession } from '@iaxti/ui/react';
import { AvisoDeCarga } from './aviso-de-carga';
import { useSelectedTenant } from './tenant-switcher';
import { useCarga } from './use-carga';
import { apiFetch } from '../lib/api';
import estilos from './ajustes-de-operacion.module.css';

// Pantalla del ADMIN (#38, según Pulso §39): campos de 46 px con el número
// en mono, ayuda en --text-muted, UN solo botón primario, aviso al guardar.

interface Ajustes {
  assignmentMode: 'manual' | 'round_robin' | 'last_owner' | 'ia_horario';
  alertaSinDuenoMinutos: number;
  slaPrimeraRespuestaMinutos: number;
  horario: { dias: number[]; desde: string; hasta: string; zona: string };
  autoResolveDays: number;
  archiveAfterMonths: number | null;
}

const MODOS: { value: Ajustes['assignmentMode']; label: string; ayuda: string }[] = [
  { value: 'manual', label: 'Manual', ayuda: 'El equipo toma las conversaciones de la cola.' },
  { value: 'round_robin', label: 'Turno rotativo', ayuda: 'Recibe quien lleva más tiempo sin una nueva.' },
  { value: 'last_owner', label: 'Quien lo atendió la última vez', ayuda: 'El contacto vuelve a su vendedora.' },
  /**
   * Dice la verdad: hoy se comporta como «Manual» (#830).
   *
   * La ayuda decía «Se activa cuando conectes el asistente (Fase 3)», y la
   * fase 3 llegó: el modo autónomo está implementado y se configura en
   * **Ajustes → IA**, con su horario y su pausa por cuota. Lo que no existe es
   * este modo de ASIGNACIÓN: `autoAssignNew` hace
   * `if (via === 'manual' || via === 'ia_horario') return` antes de tocar
   * nada, así que el ADMIN que ya conectó el asistente y elige esto obtiene
   * exactamente «Manual» mientras la pantalla le dice otra cosa.
   *
   * Se queda en la lista y no se borra porque hay tenants que lo tienen
   * guardado: sacarlo del selector dejaría la pantalla sin nada seleccionado y
   * sin forma de ver qué está puesto.
   */
  {
    value: 'ia_horario',
    label: 'La IA en horario autónomo',
    ayuda:
      'Hoy se comporta igual que Manual: la conversación queda en la cola. La autonomía de la ' +
      'IA se configura en Ajustes → IA, con su horario.',
  },
];

export function AjustesBandeja() {
  const tenant = useSelectedTenant();
  return (
    <div className={estilos.vista}>
      <EncabezadoDePagina
        titulo="Ajustes de la bandeja"
        apoyo="Organiza quién recibe las conversaciones, los tiempos de atención y el cierre automático."
        className={estilos.encabezado}
      />
      {tenant ? <AjustesDelNegocio key={tenant} tenant={tenant} /> : <p className="text-muted">Elige un negocio en el selector.</p>}
    </div>
  );
}

function AjustesDelNegocio({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const { carga, recargando, reintentar, reemplazar } = useCarga<Ajustes>('/settings/bandeja');
  const [borrador, setAjustes] = useState<Ajustes | null>(null);
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const ajustes = carga.estado === 'ok' ? borrador ?? carga.dato : null;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!session || !ajustes || guardando || recargando) return;
    setGuardando(true);
    setAviso(null);
    try {
      const guardado = await apiFetch<Ajustes>(config, session, tenant, '/settings/bandeja', {
        method: 'PUT',
        body: JSON.stringify(ajustes),
      });
      reemplazar(guardado);
      setAjustes((actual) => actual === borrador ? null : actual);
      setAviso({ tono: 'ok', texto: 'Ajustes guardados.' });
    } catch (err) {
      setAviso({ tono: 'error', texto: (err as Error).message });
    } finally {
      setGuardando(false);
    }
  }

  if (!ajustes) {
    return (
      <div className={estilos.panel} aria-busy={carga.estado === 'cargando'}>
        {(carga.estado === 'nada-que-pedir' || carga.estado === 'cargando') && (
          <div className={estilos.campos} role="status" aria-label="Cargando ajustes de la bandeja">
            <Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" />
          </div>
        )}
        <AvisoDeCarga carga={carga} onReintentar={reintentar} sinPermiso="Necesitas permiso para configurar la bandeja." />
      </div>
    );
  }

  const modo = MODOS.find((m) => m.value === ajustes.assignmentMode);

  return (
    <form onSubmit={guardar} className={`${estilos.panel} ${estilos.grupo}`} aria-busy={recargando || guardando}>
      <h2 className={estilos.titulo}><SlidersHorizontal aria-hidden="true" /> Asignación y tiempos de respuesta</h2>

      <div className={estilos.campos}>
        <label className={estilos.campo}>
          <span id="asignacion-bandeja">
            ¿Quién recibe las conversaciones nuevas?
          </span>
          <Select
            value={ajustes.assignmentMode}
            onValueChange={(valor) =>
              setAjustes({ ...ajustes, assignmentMode: valor as Ajustes['assignmentMode'] })
            }
          >
            <SelectTrigger aria-labelledby="asignacion-bandeja" className="h-control w-full bg-field text-cuerpo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODOS.map((m) => (
                <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {modo && <span className={estilos.ayuda}>{modo.ayuda}</span>}
        </label>

        <label className={estilos.campo}>
          <span>
            Aviso por conversación sin dueño
          </span>
          <span className={estilos.opciones}>
            <Input
              type="number"
              min={1}
              className="dato w-28 text-base"
              value={ajustes.alertaSinDuenoMinutos}
              onChange={(e) => setAjustes({ ...ajustes, alertaSinDuenoMinutos: Number(e.target.value) })}
            />
            <span className="text-sm text-body">minutos</span>
          </span>
          <span className={estilos.ayuda}>Se avisa al supervisor si una conversación nueva sigue sin asignar.</span>
        </label>

        <label className={estilos.campo}>
          <span>
            Tiempo máximo para la primera respuesta (SLA)
          </span>
          <span className={estilos.opciones}>
            <Input
              type="number"
              min={1}
              className="dato w-28 text-base"
              value={ajustes.slaPrimeraRespuestaMinutos}
              onChange={(e) =>
                setAjustes({ ...ajustes, slaPrimeraRespuestaMinutos: Number(e.target.value) })
              }
            />
            <span className="text-sm text-body">minutos hábiles</span>
          </span>
          <span className={estilos.ayuda}>
            El reloj corre solo dentro del horario hábil del negocio.
          </span>
        </label>

        <fieldset className={estilos.campo}>
          <legend>Horario hábil (lunes a viernes)</legend>
          <span className={estilos.horario}>
            <Input
              type="time"
              aria-label="Inicio del horario hábil"
              className="dato text-base"
              value={ajustes.horario.desde}
              onChange={(e) => setAjustes({ ...ajustes, horario: { ...ajustes.horario, desde: e.target.value } })}
            />
            <span aria-hidden="true" className="text-body">a</span>
            <Input
              type="time"
              aria-label="Fin del horario hábil"
              className="dato text-base"
              value={ajustes.horario.hasta}
              onChange={(e) => setAjustes({ ...ajustes, horario: { ...ajustes.horario, hasta: e.target.value } })}
            />
          </span>
          <span className={estilos.ayuda}>Hora de Chile</span>
        </fieldset>
        <label className={estilos.campo}>
          <span>
            Cerrar conversaciones sin respuesta del cliente después de
          </span>
          <span className={estilos.opciones}>
            <Input
              type="number"
              min={1}
              className="dato w-28 text-base"
              value={ajustes.autoResolveDays}
              onChange={(e) => setAjustes({ ...ajustes, autoResolveDays: Number(e.target.value) })}
            />
            <span className="text-sm text-body">días</span>
          </span>
          <span className={estilos.ayuda}>
            La próxima corrida es a la hora en punto. Cerrar no borra nada: la historia queda.
          </span>
        </label>

        <label className={estilos.campo}>
          <span>
            Archivar conversaciones resueltas después de
          </span>
          <span className={estilos.opciones}>
            <Input
              type="number"
              min={0}
              className="dato w-28 text-base"
              value={ajustes.archiveAfterMonths ?? 0}
              onChange={(e) =>
                setAjustes({
                  ...ajustes,
                  archiveAfterMonths: Number(e.target.value) === 0 ? null : Number(e.target.value),
                })
              }
            />
            <span className="text-sm text-body">meses</span>
          </span>
          <span className={estilos.ayuda}>
            La próxima corrida es a las 03:00, hora de Chile. Con 0 no se archiva. Las archivadas
            salen de la bandeja pero siguen en la búsqueda y en la ficha.
          </span>
        </label>
      </div>

      {aviso && (
        <AvisoResultado tono={aviso.tono === 'ok' ? 'success' : 'error'} persistente>
          {aviso.texto}
        </AvisoResultado>
      )}

      <div>
        <Button type="submit" disabled={guardando || recargando}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </div>
    </form>
  );
}
