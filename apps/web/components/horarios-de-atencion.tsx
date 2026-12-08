'use client';

import { useState, type FormEvent } from 'react';
import { CalendarClock, Info, Plus, Trash2 } from 'lucide-react';
import {
  AvisoResultado,
  Button,
  Formulario,
  Input,
  MarcaJelly,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useSession,
} from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, avisoDe } from '../lib/api';
import { AvisoDeCarga } from './aviso-de-carga';
import { PanelCargando } from './panel-cargando';
import { useCarga } from './use-carga';
import estilos from './agenda.module.css';

/**
 * Los horarios en que atiendo (#460).
 *
 * `POST /agenda/disponibilidad` existe desde #57 y no la llamaba nadie: la
 * agenda ofrecía huecos con lo que hubiera quedado sembrado, y el
 * asistente —que usa `calendar.get_slots`— ofrecía esas mismas horas.
 * Quien atiende sábados por la mañana no tenía cómo decirlo.
 *
 * La lectura y el borrado se agregaron con esta pantalla: sin verlos, cada
 * visita apilaba una franja más sobre las que ya estaban.
 */
// Exportado para que `esqueletos-medidos.spec.ts` TIPE su simulacro: si
// este DTO cambia, la prueba deja de compilar en vez de seguir midiendo
// contra una forma que ya no existe.
export interface Franja {
  id: string;
  weekday: number;
  inicio: string;
  fin: string;
  duracion: number;
  respiro: number;
  anticipacion: number;
}

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export function HorariosDeAtencion() {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  /**
   * Los cinco estados por el camino compartido (#788).
   *
   * Lo que había acá era un apaño que FUNCIONABA y por un motivo escrito: el
   * `catch` de la carga hacía `setFranjas([])` para que la guarda de abajo
   * pasara y el aviso llegara a dibujarse. Era la única de las cinco que no se
   * tragaba el error de carga. El precio era que una caída se veía EXACTAMENTE
   * igual que un horario vacío: cero franjas, el formulario listo, y el aviso
   * al lado. Con los estados nombrados, «no hay franjas» y «no se pudieron
   * leer» dejan de ser el mismo dibujo.
   */
  const { carga, recargando, reintentar } = useCarga<Franja[]>('/agenda/disponibilidad');
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [form, setForm] = useState({ weekday: 1, inicio: '09:00', fin: '18:00', duracion: 30, respiro: 0 });

  const cargar = reintentar;

  async function agregar(e: FormEvent) {
    e.preventDefault();
    if (!session || !tenant || ocupado) return;
    setOcupado('nueva');
    try {
      await apiFetch(config, session, tenant, '/agenda/disponibilidad', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setAviso(null);
      cargar();
    } catch (err) {
      // Dos franjas que se pisan el mismo día duplican los huecos: el
      // servidor lo rechaza y lo explica. Con `avisoDe` la explicación llega
      // con su `code · requestId` (#659, #788).
      setAviso(avisoDe(err).texto);
    } finally {
      setOcupado(null);
    }
  }

  async function quitar(f: Franja) {
    if (!session || !tenant || ocupado) return;
    setOcupado(f.id);
    try {
      await apiFetch(config, session, tenant, `/agenda/disponibilidad/${f.id}`, { method: 'DELETE' });
      setAviso(null);
      cargar();
    } catch (err) {
      setAviso(avisoDe(err).texto);
    } finally {
      setOcupado(null);
    }
  }

  const marco = `${estilos.ajuste} ${estilos.horario}`;
  const titulo = 'Horario de atención';
  const encabezado = (
    <header className={estilos.encabezadoAjuste}>
      <h2 className={estilos.tituloSeccion}><CalendarClock aria-hidden="true" /> {titulo}</h2>
      <p className={estilos.descripcion}>Define en qué horarios la Bandeja y el asistente pueden ofrecer citas.</p>
    </header>
  );

  if (carga.estado === 'nada-que-pedir') return null;
  if (carga.estado === 'cargando') {
    return <PanelCargando etiqueta={titulo} className={`${marco} ${estilos.cargaHorarios}`} alto={268} filas={5} />;
  }
  if (carga.estado !== 'ok') {
    // El 403 lleva frase acá, y es el único de los cinco paneles que la lleva:
    // el horario de atención es lo que decide cuándo la agenda ofrece horas,
    // así que una agenda que no muestra su horario y tampoco dice por qué deja
    // a alguien buscando una configuración que sí existe pero no es suya.
    return (
      <section aria-label={titulo} className={marco}>
        {encabezado}
        <div className="mt-2">
          <AvisoDeCarga
            carga={carga}
            onReintentar={reintentar}
            sinPermiso="El horario de atención lo configura quien administra la agenda."
          />
        </div>
      </section>
    );
  }
  const franjas = carga.dato;

  return (
    <section aria-label={titulo} aria-busy={recargando} className={marco}>
      {encabezado}

      {aviso && <AvisoResultado tono="error">{aviso}</AvisoResultado>}

      <div className={estilos.horarioCuerpo}>
        <div className={estilos.horarioListado}>
          <h3 className={estilos.subtituloAjuste}>Franjas guardadas</h3>
          {franjas.length === 0 ? (
            <div className={estilos.sinFranjas}>
              <MarcaJelly className={estilos.marcaVacia} />
              <p className={estilos.tituloSinFranjas}>Aún no tienes franjas guardadas.</p>
              <p className={estilos.descripcion}>La agenda usa el horario predeterminado hasta que agregues una.</p>
            </div>
          ) : (
            <ul className={estilos.franjas}>
              {franjas.map((f) => (
                <li key={f.id} className={estilos.franja}>
                  <span className={estilos.franjaDia}>{DIAS[f.weekday]}</span>
                  <span className={estilos.franjaHora}>{f.inicio} – {f.fin}</span>
                  <span className={estilos.franjaMedida}>
                    {f.duracion} min{f.respiro > 0 && ` · ${f.respiro} min de respiro`}
                  </span>
                  <Button
                    variant="fantasma"
                    size="chico"
                    className={`${estilos.accion} ${estilos.quitar}`}
                    disabled={Boolean(ocupado)}
                    onClick={() => void quitar(f)}
                  >
                    <Trash2 aria-hidden="true" /> {ocupado === f.id ? 'Quitando…' : 'Quitar'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Formulario onSubmit={agregar} aria-label="Agregar una franja" className={estilos.horarioForm}>
          <h3 className={estilos.subtituloAjuste}>Agregar una franja</h3>
          <label className={`${estilos.campo} ${estilos.diaCampo}`}>
            Día
            <Select
              value={String(form.weekday)}
              onValueChange={(valor) => setForm({ ...form, weekday: Number(valor) })}
            >
              <SelectTrigger aria-label="Día">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DIAS.map((d, i) => (
                  <SelectItem key={d} value={String(i)}>{d}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className={estilos.campo}>
            Desde
            <Input
              type="time"
              required
              value={form.inicio}
              onChange={(e) => setForm({ ...form, inicio: e.target.value })}
            />
          </label>
          <label className={estilos.campo}>
            Hasta
            <Input
              type="time"
              required
              value={form.fin}
              onChange={(e) => setForm({ ...form, fin: e.target.value })}
            />
          </label>
          <label className={estilos.campo}>
            <span>Cada cita dura <span className={estilos.unidad}>(min)</span></span>
            <Input
              type="number"
              min={5}
              max={480}
              value={form.duracion}
              onChange={(e) => setForm({ ...form, duracion: Number(e.target.value) })}
            />
          </label>
          <label className={estilos.campo}>
            <span>Respiro entre citas <span className={estilos.unidad}>(min)</span></span>
            <Input
              type="number"
              min={0}
              max={240}
              value={form.respiro}
              onChange={(e) => setForm({ ...form, respiro: Number(e.target.value) })}
            />
          </label>
          <Button type="submit" size="chico" variant="secundario" className={estilos.agregar} disabled={Boolean(ocupado)}>
            <Plus aria-hidden="true" /> {ocupado === 'nueva' ? 'Agregando…' : 'Agregar horario'}
          </Button>
        </Formulario>
      </div>
      <p className={`${estilos.pieFormulario} ${estilos.notaHorario}`}>
        <Info aria-hidden="true" /> <span>Quitar un horario no cancela las citas ya agendadas.</span>
      </p>
    </section>
  );
}
