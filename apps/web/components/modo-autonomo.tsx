'use client';

import { AvisoResultado } from '@iaxti/ui/react';

import { Bot } from 'lucide-react';

import { useState } from 'react';
import { Badge, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, useSession } from '@iaxti/ui/react';
import { SelectorDeAsistente, useAsistenteElegido } from './selector-de-asistente';
import { apiFetch } from '../lib/api';
import estilos from './ajustes-de-operacion.module.css';

// Modo autónomo (#49): la IA responde sola SOLO por horario o marca manual
// — jamás por defecto. Aquí viven el horario y los guardrails del tenant.

interface AgenteDto {
  id: string;
  name: string;
  defaultMode: 'assist' | 'autonomous' | 'off';
  autonomousHours: { start?: string; end?: string; days?: number[] };
  limits: {
    confidence_threshold?: number;
    max_agent_turns?: number;
    money_limit_clp?: number;
  };
}

const DIAS = [
  { letra: 'D', nombre: 'Domingo' },
  { letra: 'L', nombre: 'Lunes' },
  { letra: 'M', nombre: 'Martes' },
  { letra: 'X', nombre: 'Miércoles' },
  { letra: 'J', nombre: 'Jueves' },
  { letra: 'V', nombre: 'Viernes' },
  { letra: 'S', nombre: 'Sábado' },
];

export function ModoAutonomo() {
  const { config, session } = useSession();
  // Tomaba el primero de la lista: con dos asistentes, quien configuraba el
  // modo autónomo tocaba siempre ese creyendo que tocaba el que estaba
  // mirando — y este es el ajuste donde equivocarse se nota en la cara de
  // un cliente (#494).
  const { tenant, asistentes, elegido: agente, elegir, reemplazar } = useAsistenteElegido<AgenteDto>();
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);

  if (!tenant) return null;
  if (asistentes === null) return <section className={estilos.panel} aria-label="Modo autónomo" aria-busy="true"><Skeleton className="h-24" /></section>;
  if (!agente) return null;

  const hours = agente.autonomousHours ?? {};
  const limits = agente.limits ?? {};
  const dias = hours.days ?? [1, 2, 3, 4, 5];

  const guardar = async (cambios: Partial<AgenteDto>) => {
    setAviso(null);
    setGuardado(false);
    try {
      const actualizado = await apiFetch<AgenteDto>(config, session!, tenant, `/agents/${agente.id}`, {
        method: 'PUT',
        body: JSON.stringify(cambios),
      });
      reemplazar(actualizado);
      setGuardado(true);
    } catch (err) {
      setAviso((err as Error).message);
    }
  };

  return (
    <section className={`${estilos.panel} ${estilos.grupo}`} aria-label="Modo autónomo">
      <div className={estilos.cabeceraPanel}>
        <h3 className={estilos.titulo}><Bot aria-hidden="true" /> Modo autónomo</h3>
        <div className={estilos.opciones}>
          <SelectorDeAsistente asistentes={asistentes} elegidoId={agente.id} onElegir={elegir} />
          {agente.defaultMode === 'autonomous' ? (
            <Badge role="warn">Por horario</Badge>
          ) : (
            <Badge role="neutral">Solo sugiere</Badge>
          )}
        </div>
      </div>
      <p className={estilos.ayuda}>
        {agente.name} responde sola únicamente dentro del horario que definas aquí, o cuando tú
        enciendas el piloto automático en una conversación. Nunca por defecto. Ante enojo, temas de
        dinero fuera de rango o &quot;quiero hablar con una persona&quot;, te la pasa de vuelta y avisa.
      </p>

      <label className={estilos.campo}>
        <span>Cuando nadie mira</span>
        <Select
          value={agente.defaultMode}
          onValueChange={(v) => void guardar({ defaultMode: v as AgenteDto['defaultMode'] })}
        >
          <SelectTrigger aria-label="Modo por defecto" className={estilos.valorCompleto}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="assist">Solo sugiere (recomendado)</SelectItem>
            <SelectItem value="autonomous">Responde sola en el horario de abajo</SelectItem>
            <SelectItem value="off">Apagada</SelectItem>
          </SelectContent>
        </Select>
      </label>

      {agente.defaultMode === 'autonomous' && (
        <fieldset key={`horario-${agente.id}`} className={estilos.campo}>
          <legend>Horario autónomo</legend>
          <span className={estilos.horario}>
            <Input
              aria-label="Desde"
              type="time"
              defaultValue={hours.start ?? '19:00'}
              onBlur={(e) => void guardar({ autonomousHours: { ...hours, start: e.target.value, days: dias } })}
            />
            <span aria-hidden="true" className="text-muted">a</span>
            <Input
              aria-label="Hasta"
              type="time"
              defaultValue={hours.end ?? '09:00'}
              onBlur={(e) => void guardar({ autonomousHours: { ...hours, end: e.target.value, days: dias } })}
            />
          </span>
          <span className={`${estilos.opciones} ${estilos.diasAutonomos}`}>
            {DIAS.map((d, i) => (
              <button
                key={d.nombre}
                type="button"
                aria-label={d.nombre}
                aria-pressed={dias.includes(i)}
                className={`border text-xs font-semibold ${
                  dias.includes(i)
                    ? 'border-action bg-action-soft text-action-text'
                    : 'border-line bg-bg text-muted'
                }`}
                onClick={() =>
                  void guardar({
                    autonomousHours: {
                      ...hours,
                      days: dias.includes(i) ? dias.filter((x) => x !== i) : [...dias, i].sort(),
                    },
                  })
                }
              >
                {d.letra}
              </button>
            ))}
          </span>
        </fieldset>
      )}

      <div key={`limites-${agente.id}`} className={estilos.limitesAutonomia}>
        <label className={estilos.campo}>
          Confianza mínima
          <Input
            type="number" min={0.1} max={1} step={0.05}
            defaultValue={limits.confidence_threshold ?? 0.7}
            onBlur={(e) => void guardar({ limits: { ...limits, confidence_threshold: Number(e.target.value) } } as Partial<AgenteDto>)}
          />
        </label>
        <label className={estilos.campo}>
          Turnos sin avanzar
          <Input
            type="number" min={2} max={20}
            defaultValue={limits.max_agent_turns ?? 5}
            onBlur={(e) => void guardar({ limits: { ...limits, max_agent_turns: Number(e.target.value) } } as Partial<AgenteDto>)}
          />
        </label>
        <label className={estilos.campo}>
          Tope de dinero (CLP)
          <Input
            type="number" min={0} step={1000}
            placeholder="Sin tope: siempre escala"
            defaultValue={limits.money_limit_clp ?? ''}
            onBlur={(e) => void guardar({ limits: { ...limits, money_limit_clp: e.target.value ? Number(e.target.value) : undefined } } as Partial<AgenteDto>)}
          />
        </label>
      </div>

      {guardado && <AvisoResultado tono="success">Listo, quedó guardado.</AvisoResultado>}
      {aviso && (
        <AvisoResultado>
          {aviso}
        </AvisoResultado>
      )}
    </section>
  );
}
