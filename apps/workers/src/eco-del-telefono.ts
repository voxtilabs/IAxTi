import type { Pool } from 'pg';
import { withTenant } from '@iaxti/db';
import { pausarSiContestaSolo } from '@iaxti/module-agents';
import { peerDelHilo } from '@iaxti/module-channels';
import {
  conversacionDeTelefono,
  registrarSalienteDelCanal,
  type Channel,
  type MessageType,
} from '@iaxti/module-conversations';

/** Lo que el negocio escribió desde la app de su teléfono (#1449). */
export interface EcoJob {
  moduleId?: 'conversations';
  tenantId: string;
  channelAccountId: string;
  channel: Channel;
  providerMessageId: string;
  providerThreadId: string;
  type?: MessageType;
  body?: string | null;
  requestId?: string;
}

/**
 * Deja el mensaje en la conversación y calla al asistente si estaba
 * contestando solo, en la misma transacción: si una de las dos no ocurre, el
 * bot le habla encima a quien acaba de contestar.
 *
 * Un hilo que no conocemos es alguien que nunca escribió por acá: no se le
 * abre ficha ni conversación.
 */
export async function procesarEco(pool: Pool, data: EcoJob): Promise<{ messageId?: string; skipped?: string; pausado?: boolean }> {
  return withTenant(pool, data.tenantId, async (client) => {
    const phone = await peerDelHilo(client, {
      tenantId: data.tenantId,
      cuentaId: data.channelAccountId,
      hilo: data.providerThreadId,
    });
    if (!phone) return { skipped: 'ese hilo no es de una conversación de acá' };
    const conversationId = await conversacionDeTelefono(client, {
      tenantId: data.tenantId,
      phone,
      channel: data.channel,
    });
    if (!conversationId) return { skipped: 'ese contacto no tiene conversación abierta' };
    const { message, creado } = await registrarSalienteDelCanal(client, {
      tenantId: data.tenantId,
      conversationId,
      providerMessageId: data.providerMessageId,
      deliveryStatus: 'sent',
      type: data.type,
      body: data.body,
      channelAccountId: data.channelAccountId,
      requestId: data.requestId,
    });
    // Repetido: ya se pausó la primera vez, y volver a hacerlo estiraría la
    // pausa con cada reintento del proveedor.
    if (!creado) return { messageId: message.id, skipped: 'ya estaba' };
    const pausado = await pausarSiContestaSolo(client, {
      tenantId: data.tenantId,
      conversationId,
      duracion: '1h',
      actor: 'system',
      requestId: data.requestId,
    });
    return { messageId: message.id, pausado };
  });
}
