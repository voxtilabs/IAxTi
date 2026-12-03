import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createPool, runMigrations, withTenant } from '@iaxti/db';
import { conversationMode, createAgent, updateAgent } from '@iaxti/module-agents';
import { procesarEco, type EcoJob } from '../src/eco-del-telefono';

/**
 * Lo que el negocio escribe desde su teléfono (#1449). Importan dos cosas: que
 * quede en la conversación UNA vez y sin fabricar nada más, y que el asistente
 * que contesta solo se calle.
 */
const URL_BASE = process.env.DATABASE_URL ?? 'postgres://iaxti:iaxti@127.0.0.1:5432/iaxti';
let admin: Pool;
let tenant: string;
let otro: string;
let cuenta: string;
let conversacion: string;
let agente: string;
const phone = '+56911114490';
const eco = (extra: Partial<EcoJob> = {}): EcoJob => ({
  tenantId: tenant, channelAccountId: cuenta, channel: 'whatsapp', providerMessageId: 'wamid.1',
  providerThreadId: 'hilo-1449', type: 'texto', body: 'Hola, soy Lino', ...extra,
});
const todoElDia = { start: '00:00', end: '23:59', days: [0, 1, 2, 3, 4, 5, 6] };
const uno = async (sql: string, p: unknown[]) => (await admin.query(sql, p)).rows[0];

beforeAll(async () => {
  admin = createPool(URL_BASE);
  await runMigrations(admin);
  const negocio = async (n: string) => (await uno('INSERT INTO tenants (name) VALUES ($1) RETURNING id', [`${n}-${Date.now()}`])).id as string;
  tenant = await negocio('eco');
  otro = await negocio('eco-otro');
  cuenta = (await uno("INSERT INTO channel_accounts (tenant_id, kind, provider, name, credential_ref, webhook_secret_ref) VALUES ($1,'whatsapp','zernio','eco','X','Y') RETURNING id", [tenant])).id;
  const contacto = (await uno('INSERT INTO contacts (tenant_id, phone) VALUES ($1,$2) RETURNING id', [tenant, phone])).id;
  conversacion = (await uno("INSERT INTO conversations (tenant_id, contact_id, channel) VALUES ($1,$2,'whatsapp') RETURNING id", [tenant, contacto])).id;
  await admin.query('INSERT INTO channel_threads (tenant_id, channel_account_id, peer, provider_thread_id) VALUES ($1,$2,$3,$4)', [tenant, cuenta, phone, 'hilo-1449']);
  agente = (await withTenant(admin, tenant, (c) => createAgent(c, { tenantId: tenant, actor: 'test', name: 'Bot', defaultMode: 'autonomous', autonomousHours: todoElDia }))).id;
});
afterAll(async () => { await admin.end(); });

describe('el eco del teléfono (#1449)', () => {
  it('entra como del negocio, sin abrir la ventana ni quedar por enviar, y calla al que contesta por horario', async () => {
    const r = await procesarEco(admin, eco());
    expect(r).toMatchObject({ pausado: true });
    const m = await uno('SELECT direction, author_kind, delivery_status, body, meta FROM messages WHERE id = $1', [r.messageId]);
    expect(m).toMatchObject({ direction: 'out', author_kind: 'user', delivery_status: 'sent', body: 'Hola, soy Lino', meta: { eco: '1' } });
    expect((await uno('SELECT last_inbound_at FROM conversations WHERE id = $1', [conversacion])).last_inbound_at).toBeNull();
    expect(await withTenant(admin, tenant, (c) => conversationMode(c, tenant, conversacion))).toBe('assist');
    // Ni lo cuenta como enviado por IAxTi ni despierta al asistente.
    const eventos = await admin.query("SELECT name FROM outbox WHERE tenant_id = $1 AND name IN ('message.sent','message.received','message.delivery_requested')", [tenant]);
    expect(eventos.rowCount).toBe(0);
  });

  it('el mismo aviso dos veces deja un solo mensaje y no estira la pausa', async () => {
    const antes = await uno('SELECT vuelve_el FROM agent_conversation_modes WHERE conversation_id = $1', [conversacion]);
    expect(await procesarEco(admin, eco())).toMatchObject({ skipped: 'ya estaba' });
    expect((await uno("SELECT count(*)::int n FROM messages WHERE tenant_id = $1 AND provider_message_id = 'wamid.1'", [tenant])).n).toBe(1);
    expect((await uno('SELECT vuelve_el FROM agent_conversation_modes WHERE conversation_id = $1', [conversacion])).vuelve_el).toEqual(antes.vuelve_el);
  });

  it('a alguien que nunca escribió por acá no le abre ficha ni conversación', async () => {
    const r = await procesarEco(admin, eco({ providerMessageId: 'wamid.2', providerThreadId: 'desconocido' }));
    expect(r.skipped).toMatch(/no es de una conversación/);
    expect((await uno('SELECT count(*)::int n FROM contacts WHERE tenant_id = $1', [tenant])).n).toBe(1);
  });

  it('el hilo de un negocio no sirve desde otro', async () => {
    const r = await procesarEco(admin, eco({ tenantId: otro, providerMessageId: 'wamid.3' }));
    expect(r.skipped).toBeTruthy();
    expect((await uno('SELECT count(*)::int n FROM messages WHERE tenant_id = $1', [otro])).n).toBe(0);
  });

  it('en «te propone» el mensaje entra y el modo no se toca', async () => {
    await admin.query('DELETE FROM agent_conversation_modes WHERE tenant_id = $1', [tenant]);
    await withTenant(admin, tenant, (c) => updateAgent(c, { tenantId: tenant, agentId: agente, defaultMode: 'assist' }));
    expect(await procesarEco(admin, eco({ providerMessageId: 'wamid.4' }))).toMatchObject({ pausado: false });
    expect(await withTenant(admin, tenant, (c) => conversationMode(c, tenant, conversacion))).toBeNull();
  });
});
