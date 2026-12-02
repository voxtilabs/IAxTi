import type { PoolClient } from 'pg';
import { writeAudit } from '@iaxti/module-audit';
import { listAgents, updateAgent, type Agent } from './agents';
import { atiendeClientes, quienAtiende } from './copilot';

/**
 * «Que atienda este» (#1429).
 *
 * El despacho contesta con UN asistente: el primero que cumple
 * `quienAtiende`. Con dos asistentes de clientes activos, el segundo existía
 * sin contestarle nunca a nadie, y nada en la app lo decía. Para el MVP la
 * regla queda como está —atiende uno a la vez— y esto la vuelve una
 * decisión del dueño en vez de un efecto del orden de creación.
 *
 * Elegir uno apaga a los OTROS que atienden clientes: así el elegido pasa a
 * ser el primero que cumple, sin tocar el despacho. Los asistentes del dueño
 * (números, configuración) no compiten por los clientes y no se tocan.
 *
 * Todo corre en la transacción del llamador: si algo falla, nadie queda a
 * medio apagar. Cada cambio deja su `agents.update` (lo escribe
 * `updateAgent`) y la decisión entera deja un `agents.atiende_clientes`
 * con quiénes se apagaron, para que el rastro diga el porqué y no solo el qué.
 */
export class NoAtiendeClientes extends Error {
  constructor(nombre: string) {
    super(
      `${nombre} es un asistente para ti, no para tus clientes: no puede atenderlos. ` +
        'Elige uno de los que hablan con tus clientes.',
    );
    this.name = 'NoAtiendeClientes';
  }
}

export async function elegirQuienAtiende(
  client: PoolClient,
  input: { tenantId: string; agentId: string; actor: string; requestId?: string },
): Promise<Agent> {
  const agentes = await listAgents(client, input.tenantId);
  const elegido = agentes.find((a) => a.id === input.agentId);
  if (!elegido) throw new Error('No encontramos ese asistente.');
  if (!atiendeClientes(elegido)) throw new NoAtiendeClientes(elegido.name);

  const apagados: string[] = [];
  for (const otro of agentes) {
    if (otro.id === elegido.id || !otro.active || !atiendeClientes(otro)) continue;
    await updateAgent(client, {
      tenantId: input.tenantId,
      agentId: otro.id,
      active: false,
      actor: input.actor,
      requestId: input.requestId,
    });
    apagados.push(otro.id);
  }

  // Apagado (`off`) no atiende aunque esté activo: queda en «te propone y tú
  // confirmas», el modo más prudente. Si ya contestaba solo, se respeta.
  const queda = await updateAgent(client, {
    tenantId: input.tenantId,
    agentId: elegido.id,
    active: true,
    ...(elegido.defaultMode === 'off' ? { defaultMode: 'assist' as const } : {}),
    actor: input.actor,
    requestId: input.requestId,
  });

  await writeAudit(client, {
    tenantId: input.tenantId,
    actor: input.actor,
    actorKind: 'user',
    action: 'agents.atiende_clientes',
    resource: 'agent',
    resourceId: queda.id,
    result: 'ok',
    requestId: input.requestId,
    metadata: { apagados },
  });

  // La regla del despacho tiene que estar de acuerdo con lo que se acaba de
  // decidir; si no, la pantalla diría «atiende X» y contestaría otro.
  const ahora = quienAtiende(await listAgents(client, input.tenantId));
  if (ahora?.id !== queda.id) {
    throw new Error('No pudimos dejar a ese asistente atendiendo. Inténtalo de nuevo.');
  }
  return queda;
}
