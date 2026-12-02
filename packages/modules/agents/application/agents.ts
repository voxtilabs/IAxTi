import type { PoolClient } from 'pg';
import { writeAudit } from '@iaxti/module-audit';
import { getTenantSettings } from '@iaxti/module-organizations';
import { PROVIDERS, iaSettings, type Provider } from '../domain/config';
import { esObjetivo, type Objetivo } from '../domain/objetivo';
import { providerAvailable } from './models';
import { semillaCacheada } from './defecto-de-la-plataforma';
import { guardarFoto, tomarElAsistente } from './versiones';

// Agent (#47): el asistente del tenant, con TODO configurable.

/**
 * Los modos como LISTA, no solo como tipo (#1232).
 *
 * El tipo estaba escrito a mano en tres lugares —acá, en `ConversationMode` y
 * en el `CHECK` de la migración— y un tipo no existe en ejecución: el esquema
 * que valida el PUT del asistente necesita la lista de verdad. Escribirla otra
 * vez en el controlador sería la cuarta copia, y la que se desincroniza es
 * siempre la que está más lejos de la base.
 */
export const MODOS_DEL_ASISTENTE = ['assist', 'autonomous', 'off'] as const;
export type ModoDelAsistente = (typeof MODOS_DEL_ASISTENTE)[number];

export interface Agent {
  id: string;
  tenantId: string;
  name: string;
  personality: string | null;
  language: string;
  provider: Provider;
  model: string;
  promptName: string | null;
  promptVersion: string | null;
  fallbackSystemPrompt: string | null;
  allowedTools: string[];
  defaultMode: ModoDelAsistente;
  autonomousHours: Record<string, unknown>;
  limits: Record<string, unknown>;
  /** Qué tiene que LOGRAR (#315). Null en los agentes de antes: siguen igual. */
  objetivo: Objetivo | null;
  /** La palabra del negocio: "una visita a terreno", "una reunión por Meet". */
  objetivoDetalle: string | null;
  active: boolean;
  /** Archivado (#1435): fuera de las listas y del despacho. Null si está vigente. */
  archivedAt: string | null;
}

function rowToAgent(row: Record<string, unknown>): Agent {
  return {
    id: row.id as string,
    tenantId: row.tenant_id as string,
    name: row.name as string,
    personality: (row.personality as string) ?? null,
    language: row.language as string,
    provider: row.provider as Provider,
    model: row.model as string,
    promptName: (row.prompt_name as string) ?? null,
    promptVersion: (row.prompt_version as string) ?? null,
    fallbackSystemPrompt: (row.fallback_system_prompt as string) ?? null,
    allowedTools: (row.allowed_tools as string[]) ?? [],
    defaultMode: row.default_mode as Agent['defaultMode'],
    autonomousHours: (row.autonomous_hours as Record<string, unknown>) ?? {},
    limits: (row.limits as Record<string, unknown>) ?? {},
    objetivo: esObjetivo(row.objetivo) ? row.objetivo : null,
    objetivoDetalle: (row.objetivo_detalle as string) ?? null,
    active: row.active as boolean,
    archivedAt: row.archived_at ? new Date(row.archived_at as string | Date).toISOString() : null,
  };
}

export interface AgentInput {
  name: string;
  personality?: string;
  language?: string;
  provider?: Provider;
  model?: string;
  promptName?: string;
  promptVersion?: string;
  fallbackSystemPrompt?: string;
  allowedTools?: string[];
  defaultMode?: Agent['defaultMode'];
  autonomousHours?: Record<string, unknown>;
  limits?: Record<string, unknown>;
  objetivo?: Objetivo | null;
  objetivoDetalle?: string | null;
}

export async function createAgent(
  client: PoolClient,
  input: AgentInput & { tenantId: string; actor?: string; requestId?: string },
): Promise<Agent> {
  if (!input.name?.trim()) throw new Error('El asistente necesita un nombre visible.');
  if (input.objetivo != null && !esObjetivo(input.objetivo)) {
    throw new Error(`Objetivo desconocido: ${input.objetivo}.`);
  }
  if (input.provider && !PROVIDERS.includes(input.provider)) {
    throw new Error(`Proveedor desconocido: ${input.provider}.`);
  }
  /**
   * El proveedor por defecto sale de la CONFIGURACIÓN, no de un COALESCE.
   *
   * Estaba escrito en el SQL: `COALESCE($5,'google')` con
   * `'gemini-flash-latest'`. Desde que el producto corre en GLM (ADR-0025
   * §7) eso significaba que cada asistente nuevo nacía apuntando a un
   * proveedor que este ambiente puede no tener configurado — y el Agente
   * General crea asistentes (#494), así que dejaba de ser un caso de
   * laboratorio.
   *
   * Sale del modelo de la tarea `sugerir`, que es la que un asistente de
   * atención hace todo el día. Así hereda también el «solo este proveedor»
   * del negocio: quien pidió solo Gemini no recibe un asistente en GLM.
   */
  const porDefecto = iaSettings(
    await getTenantSettings(client, input.tenantId),
    providerAvailable,
    undefined,
    await semillaCacheada(client),
  ).tasks.sugerir;
  const r = await client.query(
    `INSERT INTO agents
       (tenant_id, name, personality, language, provider, model, prompt_name,
        prompt_version, fallback_system_prompt, allowed_tools, default_mode,
        autonomous_hours, limits, objetivo, objetivo_detalle)
     VALUES ($1,$2,$3,COALESCE($4,'es-CL'),COALESCE($5,$16),
             COALESCE($6,$17),$7,$8,$9,$10,COALESCE($11,'assist'),$12,$13,$14,$15)
     RETURNING *`,
    [
      input.tenantId,
      input.name.trim(),
      input.personality ?? null,
      input.language ?? null,
      input.provider ?? null,
      input.model ?? null,
      input.promptName ?? null,
      input.promptVersion ?? null,
      input.fallbackSystemPrompt ?? null,
      JSON.stringify(input.allowedTools ?? []),
      input.defaultMode ?? null,
      JSON.stringify(input.autonomousHours ?? {}),
      JSON.stringify(input.limits ?? {}),
      input.objetivo ?? null,
      input.objetivoDetalle?.trim() || null,
      porDefecto.provider,
      porDefecto.model,
    ],
  );
  const agent = rowToAgent(r.rows[0]);
  await writeAudit(client, {
    tenantId: input.tenantId,
    actor: input.actor ?? 'system',
    actorKind: 'user',
    action: 'agents.create',
    resource: 'agent',
    resourceId: agent.id,
    result: 'ok',
    requestId: input.requestId,
    metadata: { name: agent.name, provider: agent.provider, model: agent.model },
  });
  await guardarFoto(client, { tenantId: input.tenantId, agentId: agent.id, actor: input.actor ?? 'system' });
  return agent;
}

export async function updateAgent(
  client: PoolClient,
  input: Partial<AgentInput> & {
    tenantId: string;
    agentId: string;
    active?: boolean;
    actor?: string;
    requestId?: string;
  },
): Promise<Agent> {
  if (input.objetivo != null && !esObjetivo(input.objetivo)) {
    throw new Error(`Objetivo desconocido: ${input.objetivo}.`);
  }
  if (input.provider && !PROVIDERS.includes(input.provider)) {
    throw new Error(`Proveedor desconocido: ${input.provider}.`);
  }
  // Cómo estaba ANTES de este cambio, si nadie lo había guardado (#1439): es a
  // lo que se va a querer volver.
  const version = { tenantId: input.tenantId, agentId: input.agentId, actor: input.actor ?? 'system' };
  await tomarElAsistente(client, version);
  await guardarFoto(client, version);
  // Renombrar reescribe el nombre viejo DENTRO del prompt configurado (#1015).
  //
  // El nombre vivía en dos lugares y el update corregía uno: el modelo abría
  // «Soy Sofía» y el worker firmaba «José». La identidad antepuesta en
  // runtime (#1032) ayudó pero quedó PARCIAL — medido 1 de 2 contra
  // gpt-5-mini: a veces el rol escrito le gana a la instrucción. Esto es
  // determinista: palabra completa (unicode), y solo si el dueño no mandó un
  // prompt nuevo en la misma llamada — si lo mandó, su texto manda tal cual.
  let fallbackReescrito: string | null = null;
  if (input.name && input.fallbackSystemPrompt === undefined) {
    const actual = await client.query(
      'SELECT name, fallback_system_prompt FROM agents WHERE tenant_id = $1 AND id = $2',
      [input.tenantId, input.agentId],
    );
    const nombreViejo: string | null = actual.rows[0]?.name ?? null;
    const prompt: string | null = actual.rows[0]?.fallback_system_prompt ?? null;
    if (nombreViejo && prompt && nombreViejo !== input.name) {
      const escapado = nombreViejo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const entero = new RegExp(`(^|[^\\p{L}\\p{N}_])${escapado}(?=$|[^\\p{L}\\p{N}_])`, 'gu');
      const reescrito = prompt.replace(entero, `$1${input.name}`);
      if (reescrito !== prompt) fallbackReescrito = reescrito;
    }
  }
  const r = await client.query(
    `UPDATE agents SET
       name = COALESCE($3, name),
       personality = COALESCE($4, personality),
       language = COALESCE($5, language),
       provider = COALESCE($6, provider),
       model = COALESCE($7, model),
       prompt_name = COALESCE($8, prompt_name),
       prompt_version = COALESCE($9, prompt_version),
       fallback_system_prompt = COALESCE($10, fallback_system_prompt),
       allowed_tools = COALESCE($11::jsonb, allowed_tools),
       default_mode = COALESCE($12, default_mode),
       autonomous_hours = COALESCE($13::jsonb, autonomous_hours),
       limits = COALESCE($14::jsonb, limits),
       objetivo = COALESCE($16, objetivo),
       objetivo_detalle = COALESCE($17, objetivo_detalle),
       active = COALESCE($15, active),
       updated_at = now()
     WHERE tenant_id = $1 AND id = $2 AND archived_at IS NULL RETURNING *`,
    [
      input.tenantId,
      input.agentId,
      input.name ?? null,
      input.personality ?? null,
      input.language ?? null,
      input.provider ?? null,
      input.model ?? null,
      input.promptName ?? null,
      input.promptVersion ?? null,
      input.fallbackSystemPrompt ?? fallbackReescrito,
      input.allowedTools ? JSON.stringify(input.allowedTools) : null,
      input.defaultMode ?? null,
      input.autonomousHours ? JSON.stringify(input.autonomousHours) : null,
      input.limits ? JSON.stringify(input.limits) : null,
      input.active ?? null,
      input.objetivo ?? null,
      input.objetivoDetalle?.trim() || null,
    ],
  );
  if (r.rowCount === 0) throw new Error('No encontramos ese asistente.');
  const agent = rowToAgent(r.rows[0]);
  await writeAudit(client, {
    tenantId: input.tenantId,
    actor: input.actor ?? 'system',
    actorKind: 'user',
    action: 'agents.update',
    resource: 'agent',
    resourceId: agent.id,
    result: 'ok',
    requestId: input.requestId,
    metadata: { provider: agent.provider, model: agent.model, mode: agent.defaultMode },
  });
  await guardarFoto(client, version);
  return agent;
}

/** Los vigentes. El despacho, el pulso y las pantallas leen de acá, así que un
 *  archivado (#1435) deja de existir para todos en un solo lugar. */
export async function listAgents(client: PoolClient, tenantId: string): Promise<Agent[]> {
  const r = await client.query(
    'SELECT * FROM agents WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY created_at',
    [tenantId],
  );
  return r.rows.map(rowToAgent);
}

/** Los archivados, el último primero (#1435). */
export async function listArchivedAgents(client: PoolClient, tenantId: string): Promise<Agent[]> {
  const r = await client.query(
    'SELECT * FROM agents WHERE tenant_id = $1 AND archived_at IS NOT NULL ORDER BY archived_at DESC',
    [tenantId],
  );
  return r.rows.map(rowToAgent);
}

export async function getAgent(
  client: PoolClient,
  tenantId: string,
  agentId: string,
): Promise<Agent> {
  const r = await client.query('SELECT * FROM agents WHERE tenant_id = $1 AND id = $2', [
    tenantId,
    agentId,
  ]);
  if (r.rowCount === 0) throw new Error('No encontramos ese asistente.');
  return rowToAgent(r.rows[0]);
}
