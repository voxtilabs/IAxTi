import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createPool, runMigrations, withTenant } from '@iaxti/db';
import { createAgent, listAgents, type Agent } from '../application/agents';
import { activeAgent, quienAtiende } from '../application/copilot';
import { elegirQuienAtiende, NoAtiendeClientes } from '../application/quien-atiende';

/**
 * «Que atienda este» (#1429): con dos asistentes de clientes, contestaba el
 * primero creado y el segundo existía sin atender a nadie. Elegir uno lo deja
 * atendiendo —según la MISMA regla que usa el despacho— y apaga a los otros
 * de clientes; los del dueño no se tocan.
 */
const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://iaxti:iaxti@127.0.0.1:5432/iaxti';

let admin: Pool;
let tenant: string;
let sofia: Agent;
let precios: Agent;
let numeros: Agent;

const crear = (input: Partial<Parameters<typeof createAgent>[1]> & { name: string }) =>
  withTenant(admin, tenant, (c) => createAgent(c, { tenantId: tenant, actor: 'test', ...input }));
const lista = () => withTenant(admin, tenant, (c) => listAgents(c, tenant));

beforeAll(async () => {
  admin = createPool(ADMIN_URL);
  await runMigrations(admin);
  tenant = (await admin.query(`INSERT INTO tenants (name) VALUES ('quien-atiende-${Date.now()}') RETURNING id`)).rows[0].id;
  // El orden de creación importa: es lo que hoy decide quién atiende.
  sofia = await crear({ name: 'Sofía', objetivo: 'agendar', defaultMode: 'autonomous' });
  precios = await crear({ name: 'Precios', objetivo: 'informar', defaultMode: 'off' });
  numeros = await crear({ name: 'Números', objetivo: 'estadisticas' });
});

afterAll(async () => {
  // audit_log es append-only: el tenant queda con su rastro (nombre único).
  await admin.query('DELETE FROM agents WHERE tenant_id = $1', [tenant]);
  await admin.end();
});

describe('quién atiende a los clientes (#1429)', () => {
  it('antes de elegir, atiende el primero creado y la regla pura dice lo mismo que el despacho', async () => {
    const agentes = await lista();
    expect(quienAtiende(agentes)?.id).toBe(sofia.id);
    const despacho = await withTenant(admin, tenant, (c) => activeAgent(c, tenant));
    expect(despacho?.id).toBe(sofia.id);
  });

  it('elegir a otro lo deja atendiendo, apaga al de antes y no toca al del dueño', async () => {
    const queda = await withTenant(admin, tenant, (c) =>
      elegirQuienAtiende(c, { tenantId: tenant, agentId: precios.id, actor: 'test', requestId: 'req_quien' }),
    );
    expect(queda.id).toBe(precios.id);
    // Estaba «apagado» (off): queda en el modo prudente, no en autónomo.
    expect(queda.defaultMode).toBe('assist');

    const agentes = await lista();
    const de = (id: string) => agentes.find((a) => a.id === id)!;
    expect(de(sofia.id).active).toBe(false);
    expect(de(numeros.id).active).toBe(true);
    expect(quienAtiende(agentes)?.id).toBe(precios.id);
    const despacho = await withTenant(admin, tenant, (c) => activeAgent(c, tenant));
    expect(despacho?.id).toBe(precios.id);

    const rastro = await admin.query(
      `SELECT actor, metadata FROM audit_log WHERE tenant_id = $1 AND action = 'agents.atiende_clientes' AND request_id = 'req_quien'`,
      [tenant],
    );
    expect(rastro.rowCount).toBe(1);
    expect(rastro.rows[0].actor).toBe('test');
    expect(rastro.rows[0].metadata.apagados).toEqual([sofia.id]);
  });

  it('volver a elegir al primero lo recupera: la decisión es reversible', async () => {
    await withTenant(admin, tenant, (c) =>
      elegirQuienAtiende(c, { tenantId: tenant, agentId: sofia.id, actor: 'test' }),
    );
    const agentes = await lista();
    expect(quienAtiende(agentes)?.id).toBe(sofia.id);
    // Sofía ya contestaba sola: se le respeta el modo.
    expect(agentes.find((a) => a.id === sofia.id)!.defaultMode).toBe('autonomous');
    expect(agentes.find((a) => a.id === precios.id)!.active).toBe(false);
  });

  it('un asistente del dueño no puede atender clientes, y no se cambia nada', async () => {
    const antes = await lista();
    await expect(
      withTenant(admin, tenant, (c) => elegirQuienAtiende(c, { tenantId: tenant, agentId: numeros.id, actor: 'test' })),
    ).rejects.toBeInstanceOf(NoAtiendeClientes);
    const despues = await lista();
    expect(despues.map((a) => [a.id, a.active, a.defaultMode])).toEqual(
      antes.map((a) => [a.id, a.active, a.defaultMode]),
    );
  });

  it('un asistente que no existe responde que no lo encontramos', async () => {
    await expect(
      withTenant(admin, tenant, (c) =>
        elegirQuienAtiende(c, { tenantId: tenant, agentId: '00000000-0000-0000-0000-000000000000', actor: 'test' }),
      ),
    ).rejects.toThrow(/No encontramos/);
  });
});
