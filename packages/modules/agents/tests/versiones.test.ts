import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createPool, runMigrations, withTenant } from '@iaxti/db';
import { createAgent, getAgent, updateAgent, type Agent } from '../application/agents';
import { archivarAsistente } from '../application/archivar-asistente';
import { listarVersiones, nombrarVersionDeHoy, volverAVersion } from '../application/versiones';

/**
 * El historial de un asistente (#1439). Lo que protege es poder VOLVER: que el
 * primer cambio de un asistente viejo se pueda deshacer, que volver no prenda
 * a nadie y que lo de un negocio no lo toque otro.
 */
const URL_BASE = process.env.DATABASE_URL ?? 'postgres://iaxti:iaxti@127.0.0.1:5432/iaxti';

let admin: Pool;
let tenant: string;
let otro: string;

const en = <T,>(f: Parameters<typeof withTenant<T>>[2]) => withTenant<T>(admin, tenant, f);
const de = (agentId: string, tenantId = tenant) => ({ tenantId, agentId, actor: 'test' });
const nuevo = (extra: Partial<Parameters<typeof createAgent>[1]> = {}) =>
  en((c) => createAgent(c, { tenantId: tenant, actor: 'test', name: 'Ana', ...extra }));
const cambiar = (a: Agent, extra: object) => en((c) => updateAgent(c, { ...de(a.id), ...extra }));
const numeros = async (a: Agent) => (await en((c) => listarVersiones(c, de(a.id)))).versiones.map((v) => v.numero);
const ver = (a: Agent) => en((c) => getAgent(c, tenant, a.id));
const volver = (a: Agent, numero: number) => en((c) => volverAVersion(c, { ...de(a.id), numero }));

beforeAll(async () => {
  admin = createPool(URL_BASE);
  await runMigrations(admin);
  const negocio = async (n: string) =>
    (await admin.query('INSERT INTO tenants (name) VALUES ($1) RETURNING id', [`${n}-${Date.now()}`])).rows[0].id as string;
  tenant = await negocio('versiones');
  otro = await negocio('versiones-otro');
});

afterAll(async () => {
  await admin.query('DELETE FROM agents WHERE tenant_id = ANY($1)', [[tenant, otro]]);
  await admin.end();
});

describe('cada cambio queda', () => {
  it('crear es la 1, un cambio real es la 2 y uno que no cambia nada no cuenta', async () => {
    const a = await nuevo();
    await cambiar(a, { personality: 'Cercana' });
    await cambiar(a, { personality: 'Cercana' });
    expect(await numeros(a)).toEqual([2, 1]);
  });

  it('un asistente de antes, sin historial: su primer cambio guarda cómo estaba', async () => {
    const a = await nuevo({ personality: 'La de siempre' });
    await admin.query('DELETE FROM agent_versions WHERE agent_id = $1', [a.id]);
    await cambiar(a, { personality: 'La nueva' });
    await volver(a, 1);
    expect((await ver(a)).personality).toBe('La de siempre');
  });

  it('lo que escribió una versión anterior de la app también queda antes de pisarse', async () => {
    const a = await nuevo({ personality: 'Uno' });
    await admin.query("UPDATE agents SET personality = 'Por fuera' WHERE id = $1", [a.id]);
    await cambiar(a, { personality: 'Dos' });
    await volver(a, 2);
    expect((await ver(a)).personality).toBe('Por fuera');
  });

  it('dos cambios a la vez no chocan en el número', async () => {
    const a = await nuevo();
    await Promise.all(['x', 'y', 'z'].map((personality) => cambiar(a, { personality })));
    expect(await numeros(a)).toEqual([4, 3, 2, 1]);
  });
});

describe('volver', () => {
  it('restaura todo, incluido lo que estaba vacío, y se puede volver del volver', async () => {
    const a = await nuevo({ limits: { max_agent_turns: 8 } });
    await cambiar(a, { name: 'Navidad', personality: 'Festiva', objetivo: 'calificar', limits: { max_agent_turns: 3 } });
    await volver(a, 1);
    expect(await ver(a)).toMatchObject({ name: 'Ana', personality: null, objetivo: null, limits: { max_agent_turns: 8 } });
    await volver(a, 2);
    expect(await ver(a)).toMatchObject({ name: 'Navidad', personality: 'Festiva', objetivo: 'calificar' });
    const { versiones } = await en((c) => listarVersiones(c, de(a.id)));
    expect(versiones.map((v) => v.vuelveA)).toEqual([2, 1, null, null]);
  });

  it('no prende al que está apagado ni apaga al que está prendido', async () => {
    const a = await nuevo({ defaultMode: 'autonomous' });
    await cambiar(a, { defaultMode: 'off', personality: 'x', active: false });
    await volver(a, 1);
    expect(await ver(a)).toMatchObject({ defaultMode: 'off', active: false, personality: null });

    const b = await nuevo({ defaultMode: 'off' });
    await cambiar(b, { defaultMode: 'assist', personality: 'x' });
    await volver(b, 1);
    expect(await ver(b)).toMatchObject({ defaultMode: 'assist', active: true, personality: null });
  });

  it('entre «te propone» y «responde solo» sí vuelve', async () => {
    const a = await nuevo({ defaultMode: 'assist' });
    await cambiar(a, { defaultMode: 'autonomous' });
    await volver(a, 1);
    expect((await ver(a)).defaultMode).toBe('assist');
  });

  it('a un archivado no se vuelve, y a una versión que no existe tampoco', async () => {
    const a = await nuevo();
    await expect(volver(a, 9)).rejects.toThrow(/No encontramos esa versión/);
    await en((c) => archivarAsistente(c, de(a.id)));
    await expect(volver(a, 1)).rejects.toThrow(/No encontramos ese asistente/);
  });

  it('deja rastro', async () => {
    const a = await nuevo();
    await cambiar(a, { personality: 'x' });
    await volver(a, 1);
    const r = await admin.query(
      "SELECT metadata FROM audit_log WHERE tenant_id = $1 AND action = 'agents.version.restore' AND resource_id = $2",
      [tenant, a.id],
    );
    expect(r.rows.map((x) => x.metadata.numero)).toEqual([1]);
  });
});

describe('el nombre del evento', () => {
  it('nombra cómo está hoy, aunque nadie lo haya cambiado antes', async () => {
    const a = await nuevo();
    await admin.query('DELETE FROM agent_versions WHERE agent_id = $1', [a.id]);
    const v = await en((c) => nombrarVersionDeHoy(c, { ...de(a.id), nombre: '  Cyber  ' }));
    expect(v).toMatchObject({ numero: 1, nombre: 'Cyber' });
  });

  it('vacío o muy largo no', async () => {
    const a = await nuevo();
    for (const nombre of ['   ', 'x'.repeat(61)]) {
      await expect(en((c) => nombrarVersionDeHoy(c, { ...de(a.id), nombre }))).rejects.toThrow(/de 1 a 60/);
    }
  });
});

describe('lo de un negocio no lo toca otro', () => {
  it('ni lo lista, ni lo nombra, ni vuelve', async () => {
    const a = await nuevo();
    const desdeOtro = <T,>(f: Parameters<typeof withTenant<T>>[2]) => withTenant<T>(admin, otro, f);
    expect((await desdeOtro((c) => listarVersiones(c, de(a.id, otro)))).versiones).toEqual([]);
    await expect(desdeOtro((c) => volverAVersion(c, { ...de(a.id, otro), numero: 1 }))).rejects.toThrow(/No encontramos/);
    await expect(desdeOtro((c) => nombrarVersionDeHoy(c, { ...de(a.id, otro), nombre: 'x' }))).rejects.toThrow(/No encontramos/);
  });

  it('el rol SIN BYPASSRLS tampoco las ve: la política es la que aísla', async () => {
    const a = await nuevo();
    await admin.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'iaxti_versiones_test') THEN
        CREATE ROLE iaxti_versiones_test LOGIN PASSWORD 'iaxti_versiones_test' NOSUPERUSER NOBYPASSRLS;
      END IF;
    END $$`);
    await admin.query('GRANT USAGE ON SCHEMA public TO iaxti_versiones_test');
    await admin.query('GRANT SELECT ON agent_versions TO iaxti_versiones_test');
    const app = createPool(URL_BASE.replace(/\/\/[^@]+@/, '//iaxti_versiones_test:iaxti_versiones_test@'));
    try {
      const contar = async (t: string) =>
        (await withTenant(app, t, (c) => c.query('SELECT 1 FROM agent_versions WHERE agent_id = $1', [a.id]))).rowCount;
      expect(await contar(tenant)).toBe(1);
      expect(await contar(otro)).toBe(0);
    } finally {
      await app.end();
    }
  });
});
