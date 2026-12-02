import type { PoolClient } from 'pg';
import { writeAudit } from '@iaxti/module-audit';

/**
 * El historial de un asistente (#1439).
 *
 * Cada cambio deja una FOTO completa de la configuración, en la misma
 * transacción que el cambio. Volver a una es aplicar esa foto y guardar otra:
 * nada se pierde y se puede volver del volver.
 *
 * Lo que NO es configuración y por eso no viaja en la foto: si está prendido
 * y si está archivado. Volver a un texto no puede poner a contestar a un
 * asistente apagado.
 *
 * Este archivo no importa `agents.ts` —es `agents.ts` el que lo usa al
 * crear y al editar— para no cerrar un ciclo.
 */

/** La foto, armada por la base: la misma expresión para guardar y comparar. */
const FOTO = `jsonb_build_object(
  'name', name, 'personality', personality, 'language', language,
  'provider', provider, 'model', model,
  'promptName', prompt_name, 'promptVersion', prompt_version,
  'fallbackSystemPrompt', fallback_system_prompt, 'allowedTools', allowed_tools,
  'defaultMode', default_mode, 'autonomousHours', autonomous_hours, 'limits', limits,
  'objetivo', objetivo, 'objetivoDetalle', objetivo_detalle)`;

export interface ConfiguracionGuardada {
  name: string;
  personality: string | null;
  language: string;
  provider: string;
  model: string;
  promptName: string | null;
  promptVersion: string | null;
  fallbackSystemPrompt: string | null;
  allowedTools: string[];
  defaultMode: 'assist' | 'autonomous' | 'off';
  autonomousHours: Record<string, unknown>;
  limits: Record<string, unknown>;
  objetivo: string | null;
  objetivoDetalle: string | null;
}

export interface VersionDelAsistente {
  numero: number;
  nombre: string | null;
  vuelveA: number | null;
  actor: string;
  createdAt: string;
  config: ConfiguracionGuardada;
}

export const LARGO_DEL_NOMBRE = 60;
const POR_PAGINA = 50;

interface De {
  tenantId: string;
  agentId: string;
}

function aVersion(row: Record<string, unknown>): VersionDelAsistente {
  return {
    numero: row.numero as number,
    nombre: (row.nombre as string) ?? null,
    vuelveA: (row.vuelve_a as number) ?? null,
    actor: row.actor as string,
    createdAt: new Date(row.created_at as string | Date).toISOString(),
    config: row.config as ConfiguracionGuardada,
  };
}

/** El candado del asistente mientras dura el cambio: sin él, dos cambios a la
 *  vez tomarían el mismo número. */
export async function tomarElAsistente(client: PoolClient, de: De): Promise<void> {
  const r = await client.query(
    'SELECT 1 FROM agents WHERE tenant_id = $1 AND id = $2 AND archived_at IS NULL FOR UPDATE',
    [de.tenantId, de.agentId],
  );
  if (r.rowCount === 0) throw new Error('No encontramos ese asistente.');
}

/**
 * Guarda cómo está AHORA, si es distinto de lo último guardado.
 *
 * Se llama antes y después de cada cambio. La de antes es la que importa para
 * los asistentes que ya existían: sin ella, el primer cambio no tendría a qué
 * volver. Llamarla de más no hace nada.
 */
export async function guardarFoto(
  client: PoolClient,
  input: De & { actor: string; vuelveA?: number },
): Promise<void> {
  await client.query(
    `WITH ahora AS (
       SELECT ${FOTO} AS config FROM agents WHERE tenant_id = $1 AND id = $2
     ), ultima AS (
       SELECT numero, config FROM agent_versions
        WHERE tenant_id = $1 AND agent_id = $2 ORDER BY numero DESC LIMIT 1
     )
     INSERT INTO agent_versions (tenant_id, agent_id, numero, config, vuelve_a, actor)
     SELECT $1, $2, COALESCE((SELECT numero FROM ultima), 0) + 1, ahora.config, $4, $3
       FROM ahora
      WHERE NOT EXISTS (SELECT 1 FROM ultima WHERE ultima.config = ahora.config)`,
    [input.tenantId, input.agentId, input.actor, input.vuelveA ?? null],
  );
}

/** De la más nueva a la más vieja; `antesDe` es el cursor. */
export async function listarVersiones(
  client: PoolClient,
  input: De & { antesDe?: number },
): Promise<{ versiones: VersionDelAsistente[]; siguiente: number | null }> {
  const r = await client.query(
    `SELECT numero, nombre, vuelve_a, actor, created_at, config FROM agent_versions
      WHERE tenant_id = $1 AND agent_id = $2 AND ($3::int IS NULL OR numero < $3)
      ORDER BY numero DESC LIMIT ${POR_PAGINA + 1}`,
    [input.tenantId, input.agentId, input.antesDe ?? null],
  );
  const versiones = r.rows.slice(0, POR_PAGINA).map(aVersion);
  return { versiones, siguiente: r.rows.length > POR_PAGINA ? versiones.at(-1)!.numero : null };
}

export async function leerVersion(
  client: PoolClient,
  input: De & { numero: number },
): Promise<VersionDelAsistente> {
  const r = await client.query(
    `SELECT numero, nombre, vuelve_a, actor, created_at, config FROM agent_versions
      WHERE tenant_id = $1 AND agent_id = $2 AND numero = $3`,
    [input.tenantId, input.agentId, input.numero],
  );
  if (r.rowCount === 0) throw new Error('No encontramos esa versión.');
  return aVersion(r.rows[0]);
}

interface Cambio extends De {
  actor: string;
  requestId?: string;
}

/**
 * Le pone nombre a cómo está hoy («Navidad»): el punto al que se va a querer
 * volver, o la configuración del evento.
 */
export async function nombrarVersionDeHoy(
  client: PoolClient,
  input: Cambio & { nombre: string },
): Promise<VersionDelAsistente> {
  const nombre = input.nombre.trim();
  if (!nombre || nombre.length > LARGO_DEL_NOMBRE) {
    throw new Error(`El nombre de la versión va de 1 a ${LARGO_DEL_NOMBRE} caracteres.`);
  }
  await tomarElAsistente(client, input);
  await guardarFoto(client, input);
  const r = await client.query(
    `UPDATE agent_versions SET nombre = $3
      WHERE tenant_id = $1 AND agent_id = $2
        AND numero = (SELECT max(numero) FROM agent_versions WHERE tenant_id = $1 AND agent_id = $2)
      RETURNING numero, nombre, vuelve_a, actor, created_at, config`,
    [input.tenantId, input.agentId, nombre],
  );
  const version = aVersion(r.rows[0]);
  await rastro(client, input, 'agents.version.name', { numero: version.numero, nombre });
  return version;
}

/**
 * Vuelve a una versión. Quien llama ya validó lo que se valida al editar
 * (herramientas, evaluación del modelo).
 *
 * Escribe los campos TAL CUAL, sin COALESCE: volver también significa que lo
 * que estaba vacío vuelva a estarlo.
 *
 * El modo tiene una excepción: «apagado» es prender o apagar, no configurar.
 * Ni se prende uno apagado ni se apaga uno prendido por volver a un texto.
 */
export async function volverAVersion(
  client: PoolClient,
  input: Cambio & { numero: number },
): Promise<void> {
  await tomarElAsistente(client, input);
  const { config: c } = await leerVersion(client, input);
  await guardarFoto(client, input);
  await client.query(
    `UPDATE agents SET
       name = $3, personality = $4, language = $5, provider = $6, model = $7,
       prompt_name = $8, prompt_version = $9, fallback_system_prompt = $10,
       allowed_tools = $11::jsonb,
       default_mode = CASE WHEN default_mode = 'off' OR $12 = 'off' THEN default_mode ELSE $12 END,
       autonomous_hours = $13::jsonb, limits = $14::jsonb,
       objetivo = $15, objetivo_detalle = $16, updated_at = now()
     WHERE tenant_id = $1 AND id = $2`,
    [
      input.tenantId,
      input.agentId,
      c.name,
      c.personality,
      c.language,
      c.provider,
      c.model,
      c.promptName,
      c.promptVersion,
      c.fallbackSystemPrompt,
      JSON.stringify(c.allowedTools),
      c.defaultMode,
      JSON.stringify(c.autonomousHours),
      JSON.stringify(c.limits),
      c.objetivo,
      c.objetivoDetalle,
    ],
  );
  await guardarFoto(client, { ...input, vuelveA: input.numero });
  await rastro(client, input, 'agents.version.restore', { numero: input.numero });
}

async function rastro(client: PoolClient, input: Cambio, action: string, metadata: Record<string, unknown>) {
  await writeAudit(client, {
    tenantId: input.tenantId,
    actor: input.actor,
    actorKind: 'user',
    action,
    resource: 'agent',
    resourceId: input.agentId,
    result: 'ok',
    requestId: input.requestId,
    metadata,
  });
}
