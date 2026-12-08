'use client';

import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import {
  Badge,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  useSession,
} from '@iaxti/ui/react';
import { apiFetch, avisoDe } from '../lib/api';
import { AvisoDeCarga } from './aviso-de-carga';
import { useSelectedTenant } from './tenant-switcher';
import { useCarga } from './use-carga';
import estilos from './ajustes-de-operacion.module.css';

/**
 * Los ajustes de IA del negocio (#536).
 *
 * Dos cosas, y las dos son promesas que el producto ya hacía y no se podían
 * cumplir: `settings.ia` se LEÍA en `iaSettings` desde el principio y ninguna
 * ruta lo escribía, así que el resguardo de ADR-0025 §7 —un cliente que exige
 * por escrito un único proveedor de IA— solo se podía aplicar con un UPDATE a
 * mano en producción.
 *
 * Lo que NO está acá, a propósito: el modelo por tarea y el modelo económico.
 * Son perillas de quien conoce los modelos, y ADR-0025 puso al Agente General
 * como vía de configuración justamente para no llenar la interfaz de cosas que
 * un dueño de pyme no puede evaluar.
 */

/** «Cualquiera» como valor del desplegable: Radix no acepta `value=""`. */
const CUALQUIERA = '__cualquiera__';

const NOMBRE: Record<string, string> = {
  google: 'Google (Gemini)',
  anthropic: 'Anthropic (Claude)',
  glm: 'GLM',
  openai: 'OpenAI (GPT)',
};

interface AjustesDto {
  soloProveedor: string | null;
  redactPII: boolean;
  disponibles: string[];
  /** Con qué se está atendiendo DE VERDAD cada tarea, ahora (#858). */
  atendiendo?: Record<string, { provider: string; model: string }>;
}

export function AjustesDeIa() {
  const { session } = useSession();
  const tenant = useSelectedTenant();
  return session && tenant ? <AjustesDeIaDelNegocio key={`${tenant}|${session.user.id}`} tenant={tenant} /> : null;
}

function AjustesDeIaDelNegocio({ tenant }: { tenant: string }) {
  const { config, session } = useSession();
  const { carga, recargando, reintentar, reemplazar } = useCarga<AjustesDto>('/agents/ajustes');
  const [borrador, setBorrador] = useState<{ proveedor?: string; taparPii?: boolean }>({});
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const titulo = 'Ajustes de IA del negocio';
  const encabezado = <h3 className={estilos.titulo}><ShieldCheck aria-hidden="true" /> Proveedor y datos</h3>;

  if (carga.estado === 'sin-permiso') return null;
  if (carga.estado === 'nada-que-pedir' || carga.estado === 'cargando') {
    return <section className={estilos.panel} aria-label={titulo} aria-busy="true">
      {encabezado}
      <Skeleton className="mt-2 h-20" />
    </section>;
  }
  if (carga.estado === 'falla') {
    return <section className={`${estilos.panel} ${estilos.grupo}`} aria-label={titulo}>
      {encabezado}
      <AvisoDeCarga carga={carga} onReintentar={reintentar} />
    </section>;
  }

  const ajustes = carga.dato;
  const proveedor = borrador.proveedor ?? ajustes.soloProveedor ?? CUALQUIERA;
  const taparPii = borrador.taparPii ?? ajustes.redactPII;

  const guardar = async () => {
    if (!session || guardando || recargando) return;
    setGuardando(true);
    setAviso(null);
    try {
      const r = await apiFetch<AjustesDto>(config, session, tenant, '/agents/ajustes', {
        method: 'PUT',
        body: JSON.stringify({
          soloProveedor: proveedor === CUALQUIERA ? null : proveedor,
          redactPII: taparPii,
        }),
      });
      reemplazar(r);
      setBorrador((actual) => actual === borrador ? {} : actual);
    } catch (err) {
      setAviso(avisoDe(err).texto);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section
      aria-label={titulo}
      aria-busy={recargando || guardando}
      className={`${estilos.panel} ${estilos.grupo}`}
    >
      {encabezado}
      <p className={estilos.ayuda}>
        Tu asistente usa los proveedores disponibles de IAxTi, con las cuentas de IAxTi.
        Si necesitas elegir uno solo, selecciónalo aquí. Esta opción no permite agregar
        una cuenta ni una clave propia.
      </p>

      <div className={estilos.campos}>
        <label className={estilos.campo}>
          Usar solamente
          <Select value={proveedor} onValueChange={(valor) => setBorrador((actual) => ({ ...actual, proveedor: valor }))}>
            <SelectTrigger aria-label="Proveedor único" className={estilos.valorCompleto}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={CUALQUIERA}>El que mejor rinda (recomendado)</SelectItem>
              {ajustes.disponibles.map((p) => (
                <SelectItem key={p} value={p}>{NOMBRE[p] ?? p}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className={estilos.opciones}>
          <Switch checked={taparPii} onCheckedChange={(valor) => setBorrador((actual) => ({ ...actual, taparPii: valor }))} aria-label="Tapar datos personales" />
          Tapar datos personales en el registro técnico
        </label>
      </div>

      {/* Que la transcripción es la excepción hay que decirlo ANTES, no cuando
          una nota de voz llegue sin texto: el proveedor único se respeta salvo
          donde ese proveedor no puede, y eso es capacidad y no preferencia. */}
      {proveedor !== CUALQUIERA && (
        <p className={estilos.ayuda}>
          Las notas de voz son la excepción: si el proveedor que elegiste no transcribe audio, esa
          tarea usa el que sí puede. El mensaje llega igual; lo que cambia es quién lo pasa a texto.
        </p>
      )}
      {ajustes.disponibles.length === 0 && (
        <p className={estilos.ayuda}>
          Este ambiente todavía no tiene ningún proveedor configurado.
        </p>
      )}

      {aviso && <p role="alert" className="text-bad-text">{aviso}</p>}
      <div>
        <Button variant="secundario" disabled={guardando || recargando} onClick={() => void guardar()}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </div>
      <ConQuienTeAtiende atendiendo={ajustes.atendiendo} />
    </section>
  );
}

/**
 * Con qué se está atendiendo, de verdad (#858).
 *
 * Lo que el negocio ELIGE y lo que el producto USA no siempre coinciden, y
 * las tres razones pasan sin que nadie las anuncie:
 *
 * - el defecto de la plataforma, que no es una preferencia suya;
 * - el respaldo, cuando el proveedor elegido no tiene credencial acá;
 * - la transcripción, que no puede ir a un proveedor de solo texto aunque el
 *   negocio haya pedido ese y nada más.
 *
 * El caso que esto resuelve: alguien pidió «solo Gemini», ve que sus notas de
 * voz llegan transcritas igual, y no tiene cómo saber si eso es un error o
 * está previsto. Decirlo acá es más barato que explicarlo después.
 *
 * Se agrupa POR PROVEEDOR y no se lista tarea por tarea: nueve filas con
 * nombres internos —`configuracion_conversada`— no es información para un
 * dueño de pyme. Lo que le importa es hacia qué empresas salen sus datos.
 */
function ConQuienTeAtiende({
  atendiendo,
}: {
  atendiendo?: Record<string, { provider: string; model: string }>;
}) {
  // Ausente y no vacío: una API vieja —durante un despliegue, el front nuevo
  // convive un rato con ella— no manda el campo, y mostrar «no te atiende
  // nadie» sería peor que no mostrar nada.
  if (!atendiendo || Object.keys(atendiendo).length === 0) return null;

  const porProveedor = new Map<string, number>();
  for (const { provider } of Object.values(atendiendo)) {
    porProveedor.set(provider, (porProveedor.get(provider) ?? 0) + 1);
  }
  const total = Object.keys(atendiendo).length;
  const ordenados = [...porProveedor.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <div className="border-t border-line pt-2">
      <h4 className={estilos.subtitulo}>Hoy te atiende</h4>
      <ul className={`${estilos.opciones} mt-1`}>
        {ordenados.map(([proveedor, cuantas]) => (
          <li key={proveedor}>
            <Badge role="neutral">
              {NOMBRE[proveedor] ?? proveedor}
              {cuantas === total ? ' · en todo' : ` · ${cuantas} de ${total}`}
            </Badge>
          </li>
        ))}
      </ul>
      <p className={`${estilos.ayuda} mt-1`}>
        Esto es lo que el asistente usa ahora mismo, que puede no ser lo que elegiste: si un
        proveedor no está disponible acá, se usa otro para que tu negocio no deje de responder.
      </p>
    </div>
  );
}
