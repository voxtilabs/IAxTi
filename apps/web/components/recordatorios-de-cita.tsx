'use client';

import { useState } from 'react';
import { BellRing, CalendarDays, Check, Clock3, FileText, Info, Save } from 'lucide-react';
import {
  AvisoResultado,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useSession,
  EstadoVacio,
} from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, avisoDe } from '../lib/api';
import { AvisoDeCarga } from './aviso-de-carga';
import { PanelCargando } from './panel-cargando';
import { useCarga } from './use-carga';
import estilos from './agenda.module.css';

// Con qué plantilla se le recuerda la hora al cliente (#59).
//
// El barrido de recordatorios existía completo y estaba cableado para no
// mandar nada: le faltaba saber QUÉ plantilla usar. Esto es esa decisión, y
// vive en la agenda porque es una decisión de la agenda — qué se le avisa a
// quien tiene hora.
//
// Solo se ofrecen plantillas APROBADAS. Una pendiente elegida hoy es un
// recordatorio que no sale mañana, y el negocio se entera cuando alguien no
// llegó a su hora.

export interface PlantillaDto {
  id: string;
  name: string;
  variables: number;
  body: string;
}

// Exportado para que `esqueletos-medidos.spec.ts` TIPE su simulacro: si
// este DTO cambia, la prueba deja de compilar en vez de seguir midiendo
// contra una forma que ya no existe.
export interface ConfigDto {
  /** Lo ELEGIDO: qué plantilla sale en cada aviso. */
  recordatorios: Record<'24h' | '2h', string | null>;
  /** Lo ELEGIBLE: las plantillas aprobadas del negocio. */
  plantillas: PlantillaDto[];
  zona: string;
  activo: boolean;
}

const AVISOS = [
  { id: '24h', titulo: 'Un día antes', ayuda: 'Para confirmar con anticipación.', icono: CalendarDays },
  { id: '2h', titulo: 'Dos horas antes', ayuda: 'Para recordar la hora el mismo día.', icono: Clock3 },
] as const;

const NINGUNA = 'ninguna';

export function RecordatoriosDeCita() {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const { carga, recargando, reintentar, reemplazar } = useCarga<ConfigDto>('/agenda/recordatorios');
  /**
   * Solo lo ELEGIDO a mano, y lo del servidor se lee al dibujar (#788).
   *
   * Antes esto se copiaba del servidor a un `useState` dentro de la carga.
   * Copiar obliga a acordarse de copiar otra vez en cada recarga, y una
   * respuesta que llega tarde pisa lo que la persona acababa de elegir.
   */
  const [escritas, setEscritas] = useState<Partial<Record<'24h' | '2h', string>>>({});
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);

  const marco = `${estilos.ajuste} ${estilos.recordatorios}`;
  const titulo = 'Recordatorios de cita';
  const encabezado = (
    <header className={estilos.encabezadoAjuste}>
      <h2 className={estilos.tituloSeccion}><BellRing aria-hidden="true" /> {titulo}</h2>
      <p className={estilos.descripcion}>Elige las plantillas aprobadas que se usan para recordar una cita.</p>
    </header>
  );

  const datos = carga.estado === 'ok' ? carga.dato : null;
  const elegidas: Record<'24h' | '2h', string> = {
    '24h': escritas['24h'] ?? datos?.recordatorios['24h'] ?? NINGUNA,
    '2h': escritas['2h'] ?? datos?.recordatorios['2h'] ?? NINGUNA,
  };
  if (carga.estado === 'nada-que-pedir' || carga.estado === 'sin-permiso') return null;
  if (carga.estado === 'cargando') {
    return <PanelCargando etiqueta={titulo} className={`${marco} ${estilos.cargaRecordatorios}`} alto={190} filas={3} />;
  }
  if (carga.estado !== 'ok' || datos === null) {
    /**
     * El 403 sigue sin dibujar nada, y eso NO es un descuido heredado.
     *
     * Estaba escrito desde que se escribió el componente —«sin permiso para
     * configurar la agenda: la sección no aparece»— y es la misma convención
     * de los widgets del inicio. Lo que cambia es que antes el `catch` vacío
     * se comía TODO: un 500 o un corte de red desaparecían igual que un 403,
     * así que la sección faltaba y nadie podía saber si era por permisos o
     * porque algo se cayó. Ahora el 403 desaparece y la caída se ve.
     */
    return (
      <section aria-label={titulo} className={marco}>
        {encabezado}
        <div className={estilos.espacioSuperior}><AvisoDeCarga carga={carga} onReintentar={reintentar} /></div>
      </section>
    );
  }

  const guardar = async () => {
    if (!session || !tenant || guardando) return;
    setAviso(null);
    setGuardado(false);
    setGuardando(true);
    try {
      const actualizadas = await apiFetch<Omit<ConfigDto, 'plantillas'>>(config, session, tenant, '/agenda/recordatorios', {
        method: 'PUT',
        body: JSON.stringify({
          '24h': elegidas['24h'] === NINGUNA ? null : elegidas['24h'],
          '2h': elegidas['2h'] === NINGUNA ? null : elegidas['2h'],
        }),
      });
      reemplazar({ ...datos, ...actualizadas });
      setGuardado(true);
      setEscritas({});
      reintentar();
    } catch (e) {
      // `avisoDe` conserva `code · requestId` (#659, #788).
      setAviso(avisoDe(e).texto);
    } finally {
      setGuardando(false);
    }
  };

  const sinPlantillas = datos.plantillas.length === 0;

  return (
    <section aria-label={titulo} aria-busy={recargando || guardando} className={marco}>
      {encabezado}

      {sinPlantillas ? (
        // No se esconde la sección: se dice qué falta y dónde se hace.
        <EstadoVacio compacto conMarca sinMarco className={estilos.vacioRecordatorios} titulo="Todavía no tienes ninguna plantilla aprobada"
          descripcion="Crea una plantilla de recordatorio en Ajustes. La aprobación de Meta puede tardar."
          accion={{ etiqueta: 'Ajustes → Plantillas', href: '/ajustes/plantillas', icono: <FileText /> }} />
      ) : (
        <div className={estilos.configRecordatorios}>
          <div className={estilos.plantillas}>
            {AVISOS.map((a) => (
              <label key={a.id} className={`${estilos.campo} ${estilos.plantillaFila}`}>
                <span className={estilos.plantillaEtiqueta}>
                  <a.icono aria-hidden="true" />
                  <span>
                    <strong>{a.titulo}</strong>
                    <small>{a.ayuda}</small>
                  </span>
                </span>
                <Select
                  value={elegidas[a.id]}
                  onValueChange={(v) => {
                    setEscritas((previas) => ({ ...previas, [a.id]: v }));
                    setGuardado(false);
                  }}
                  disabled={guardando}
                >
                  <SelectTrigger aria-label={`Plantilla para el recordatorio de ${a.titulo.toLowerCase()}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className={estilos.menuPlantillas}>
                    <SelectItem className={estilos.opcionPlantilla} value={NINGUNA}>No mandar este recordatorio</SelectItem>
                    {datos.plantillas.map((p) => (
                      <SelectItem key={p.id} className={estilos.opcionPlantilla} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            ))}
          </div>

          {/* El contrato con quien escribe la plantilla. Va acá y no en la
              documentación porque una plantilla aprobada por Meta no se
              corrige: se crea otra y se espera de nuevo. */}
          <p className={`${estilos.pieFormulario} ${estilos.espacioSuperior}`}>
            <Info aria-hidden="true" />
            <span>
              <strong className="text-body">{'{{1}}'}</strong> recibe el nombre y <strong className="text-body">{'{{2}}'}</strong> la hora del negocio.
              Una plantilla con una variable recibe solo el nombre.
            </span>
          </p>

          <div className={`${estilos.linea} ${estilos.espacioSuperior}`}>
            <Button size="chico" variant="fantasma" className={`${estilos.accion} ${estilos.accionAjuste}`} onClick={() => void guardar()} disabled={guardando}>
              <Save aria-hidden="true" /> {guardando ? 'Guardando…' : 'Guardar'}
            </Button>
            {guardado && <span role="status" className={`${estilos.linea} text-dato text-good-text`}><Check aria-hidden="true" /> Cambios guardados.</span>}
          </div>
        </div>
      )}

      {aviso && (
        <AvisoResultado tono="error" persistente>
          {aviso}
        </AvisoResultado>
      )}
    </section>
  );
}
