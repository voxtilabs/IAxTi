import type { PoolClient } from 'pg';
import { abreSinPreguntar } from '../domain/turnos-de-la-persona';

/**
 * El saludo fijo del negocio, si toca ahora (#1452).
 *
 * Existe porque pedirle a la IA que copie un texto «tal cual» no alcanza:
 * igual le agrega frases. Es el mensaje más importante de la conversación, así
 * que lo escribe una persona y sale exacto.
 *
 * Solo si todavía no se le ha dicho NADA —ni el asistente ni una persona, ni
 * desde el teléfono— y si la persona no preguntó algo concreto.
 */
export async function saludoQueToca(
  client: PoolClient,
  input: { tenantId: string; conversationId: string; saludo: string | null },
): Promise<string | null> {
  if (!input.saludo) return null;
  const r = await client.query(
    `SELECT direction, COALESCE(body, transcription) AS body FROM messages
      WHERE tenant_id = $1 AND conversation_id = $2 ORDER BY seq LIMIT 10`,
    [input.tenantId, input.conversationId],
  );
  if (r.rows.some((m) => m.direction === 'out')) return null;
  return abreSinPreguntar(r.rows.map((m) => m.body as string | null)) ? input.saludo : null;
}
