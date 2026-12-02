import type { PoolClient } from 'pg';
import { writeAudit } from '@iaxti/module-audit';
import { getAgent, type Agent } from './agents';

/**
 * Archivar y restaurar un asistente (#1435).
 *
 * Nada se borra desde la interfaz (SPEC §39): el asistente sale de las listas,
 * deja de contestar y no se puede editar, pero su historial —corridas,
 * evaluaciones, lo que logró— queda donde estaba.
 *
 * Archivar también lo APAGA, y restaurar NO lo vuelve a prender: un asistente
 * que vuelve de lo archivado contestándole a clientes es una sorpresa que
 * nadie pidió. Se prende después, con «Que atienda este».
 *
 * Las dos son idempotentes: repetirlas no escribe un segundo rastro.
 */
interface Entrada {
  tenantId: string;
  agentId: string;
  actor: string;
  requestId?: string;
}

async function cambiar(
  client: PoolClient,
  input: Entrada,
  que: { sql: string; accion: string },
): Promise<Agent> {
  const r = await client.query(que.sql, [input.tenantId, input.agentId]);
  // Sin filas: o ya estaba así, o no existe acá. `getAgent` distingue las dos.
  const agente = await getAgent(client, input.tenantId, input.agentId);
  if (r.rowCount === 0) return agente;
  await writeAudit(client, {
    tenantId: input.tenantId,
    actor: input.actor,
    actorKind: 'user',
    action: que.accion,
    resource: 'agent',
    resourceId: agente.id,
    result: 'ok',
    requestId: input.requestId,
    metadata: { name: agente.name },
  });
  return agente;
}

export function archivarAsistente(client: PoolClient, input: Entrada): Promise<Agent> {
  return cambiar(client, input, {
    sql: `UPDATE agents SET archived_at = now(), active = false, updated_at = now()
           WHERE tenant_id = $1 AND id = $2 AND archived_at IS NULL`,
    accion: 'agents.archive',
  });
}

export function restaurarAsistente(client: PoolClient, input: Entrada): Promise<Agent> {
  return cambiar(client, input, {
    sql: `UPDATE agents SET archived_at = NULL, active = false, updated_at = now()
           WHERE tenant_id = $1 AND id = $2 AND archived_at IS NOT NULL`,
    accion: 'agents.restore',
  });
}
