import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createPool, runMigrations, withTenant } from '@iaxti/db';
import { createAgent, listAgents, listArchivedAgents, updateAgent, type Agent } from '../application/agents';
import { archivarAsistente, restaurarAsistente } from '../application/archivar-asistente';
import { activeAgent } from '../application/copilot';
import { elegirQuienAtiende } from '../application/quien-atiende';

/**
 * Archivar un asistente (#1435). Lo que importa no es que desaparezca de una
 * lista: es que DEJE DE CONTESTAR en el mismo instante, que no se pueda
 * prender por otra puerta y que al volver no se ponga a hablar solo.
 */
const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://iaxti:iaxti@127.0.0.1:5432/iaxti';

let admin: Pool;
let tenant: string;
let otro: string;
let sofia: Agent;
let precios: Agent;

const enA = <T,>(f: Parameters<typeof withTenant<T>>[2]) => withTenant<T>(admin, tenant, f);
const entrada = (agentId: string, tenantId = tenant) => ({ tenantId, agentId, actor: 'test' });
const rastro = async (accion: string, id: string) =>
  (await admin.query('SELECT 1 FROM audit_log WHERE tenant_id = $1 AND action = $2 AND resource_id = $3', [tenant, accion, id])).rowCount;

beforeAll(async () => {
  admin = createPool(ADMIN_URL);
  await runMigrations(admin);
  const negocio = async (n: string) =>
    (await admin.query('INSERT INTO tenants (name) VALUES ($1) RETURNING id', [`${n}-${Date.now()}`])).rows[0].id as string;
  tenant = await negocio('archivar');
  otro = await negocio('archivar-otro');
  sofia = await enA((c) => createAgent(c, { tenantId: tenant, actor: 'test', name: 'Sofía', objetivo: 'agendar', defaultMode: 'autonomous' }));
  precios = await enA((c) => createAgent(c, { tenantId: tenant, actor: 'test', name: 'Precios', objetivo: 'informar' }));
});

afterAll(async () => {
  await admin.query('DELETE FROM agents WHERE tenant_id = ANY($1)', [[tenant, otro]]);
  await admin.end();
});

describe('archivar un asistente (#1435)', () => {
  it('otro negocio no lo puede archivar, y no cambia nada', async () => {
    await expect(withTenant(admin, otro, (c) => archivarAsistente(c, entrada(sofia.id, otro)))).rejects.toThrow(/No encontramos/);
    expect((await enA((c) => activeAgent(c, tenant)))?.id).toBe(sofia.id);
  });

  it('el archivado deja de contestar y sale de la lista', async () => {
    const queda = await enA((c) => archivarAsistente(c, entrada(sofia.id)));
    expect(queda.archivedAt).not.toBeNull();
    // Apagado además de archivado: la versión anterior no conoce la columna.
    expect(queda.active).toBe(false);
    expect((await enA((c) => listAgents(c, tenant))).map((a) => a.id)).toEqual([precios.id]);
    expect((await enA((c) => listArchivedAgents(c, tenant))).map((a) => a.id)).toEqual([sofia.id]);
    expect((await enA((c) => activeAgent(c, tenant)))?.id).toBe(precios.id);
    expect(await rastro('agents.archive', sofia.id)).toBe(1);
  });

  it('archivarlo de nuevo no escribe un segundo rastro', async () => {
    await enA((c) => archivarAsistente(c, entrada(sofia.id)));
    expect(await rastro('agents.archive', sofia.id)).toBe(1);
  });

  it('archivado no se puede editar, prender ni elegir', async () => {
    await expect(enA((c) => updateAgent(c, { ...entrada(sofia.id), active: true }))).rejects.toThrow(/No encontramos/);
    await expect(enA((c) => elegirQuienAtiende(c, entrada(sofia.id)))).rejects.toThrow(/No encontramos/);
    expect((await enA((c) => activeAgent(c, tenant)))?.id).toBe(precios.id);
  });

  it('otro negocio tampoco lo puede restaurar ni ver entre sus archivados', async () => {
    await expect(withTenant(admin, otro, (c) => restaurarAsistente(c, entrada(sofia.id, otro)))).rejects.toThrow(/No encontramos/);
    expect(await withTenant(admin, otro, (c) => listArchivedAgents(c, otro))).toEqual([]);
  });

  it('restaurado vuelve apagado: no le quita la atención a nadie', async () => {
    const queda = await enA((c) => restaurarAsistente(c, entrada(sofia.id)));
    expect(queda.archivedAt).toBeNull();
    expect(queda.active).toBe(false);
    expect((await enA((c) => activeAgent(c, tenant)))?.id).toBe(precios.id);
    expect(await rastro('agents.restore', sofia.id)).toBe(1);
  });
});
