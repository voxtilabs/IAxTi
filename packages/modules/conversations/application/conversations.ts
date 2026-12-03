import type { PoolClient } from 'pg';
import { publishEvent } from '@iaxti/core';
import { writeAudit, type ActorKind } from '@iaxti/module-audit';
import { incrementUsage, periodStart } from '@iaxti/module-organizations';
import { ensureContactByIdentity } from '@iaxti/module-crm';
import type { ContactOrigin } from '@iaxti/module-crm';
import type { Contact } from '@iaxti/module-crm';
import { assertConversationTransition, assertDeliveryAdvance, salePorProveedor } from '../domain/state';
import type { ConversationState, DeliveryStatus } from '../domain/state';
import { quienesSon, quienFue, type Quien } from '@iaxti/module-identity';
import { PRIORIDADES, type Prioridad } from '../domain/prioridad';

export type Channel = 'whatsapp' | 'webchat' | 'simulador' | 'instagram' | 'messenger';

export type MessageType =
  | 'texto'
  | 'imagen'
  | 'audio'
  | 'documento'
  | 'ubicacion'
  | 'contacto'
  | 'plantilla'
  | 'interactivo'
  // Los dos que faltaban (#1266). El adaptador de Zavu los producía desde
  // siempre y la tabla los rechazaba, así que un video o un 👍 del cliente
  // reventaban la transacción y se perdían con su contacto y su conversación.
  | 'video'
  | 'reaccion';

export type AuthorKind = 'contact' | 'user' | 'agent' | 'system';

/**
 * Los tipos que la tabla acepta, y la red que impide perder un mensaje por
 * uno que no conoce (#1266).
 *
 * Esta lista y el CHECK de la migración son la MISMA declaración en dos
 * idiomas, y separarlas ya costó caro: el adaptador producía `video` y
 * `reaccion`, la tabla los rechazaba, y cada video de un cliente se llevaba
 * por delante su contacto y su conversación.
 *
 * Ensanchar el CHECK arregla los dos que faltaban. Esto arregla el PRÓXIMO:
 * el día que el proveedor estrene un tipo —y lo va a hacer—, el mensaje entra
 * como `texto` y se ve en la bandeja. Un mensaje con el tipo equivocado es
 * infinitamente mejor que un mensaje perdido con su ficha.
 */
const TIPOS_QUE_LA_TABLA_ACEPTA: readonly MessageType[] = [
  'texto',
  'imagen',
  'audio',
  'documento',
  'ubicacion',
  'contacto',
  'plantilla',
  'interactivo',
  'video',
  'reaccion',
];

export function tipoQueSePuedeGuardar(
  tipo: string | undefined,
  avisar?: (desconocido: string) => void,
): MessageType {
  if (!tipo) return 'texto';
  if ((TIPOS_QUE_LA_TABLA_ACEPTA as readonly string[]).includes(tipo)) return tipo as MessageType;
  avisar?.(tipo);
  return 'texto';
}

export interface Conversation {
  id: string;
  tenantId: string;
  contactId: string;
  channel: Channel;
  state: ConversationState;
  ownerId: string | null;
  priority: 'baja' | 'normal' | 'alta' | 'urgente';
  dealId: string | null;
  lastInboundAt: Date | null;
  lastMessageAt: Date | null;
  /**
   * Los primeros 160 caracteres del último mensaje, para que la lista de la
   * bandeja diga algo sin abrir cada conversación. Lo mantiene el mismo
   * trigger que `last_message_at`.
   *
   * `null` cuando el último mensaje no es texto (una imagen, un audio): el
   * preview anterior sería decir que lo último que dijo el cliente es algo
   * que no dijo.
   */
  lastMessagePreview: string | null;
  firstResponseAt: Date | null;
  snoozedUntil: Date | null;
  archivedAt: Date | null;
}

export interface Message {
  id: string;
  tenantId: string;
  conversationId: string;
  direction: 'in' | 'out';
  type: MessageType;
  body: string | null;
  deliveryStatus: DeliveryStatus | null;
  /**
   * El orden dentro de la conversación, y el cursor para pedir lo anterior
   * (#581). Viaja porque sin él quien lee no puede pedir la página siguiente:
   * tendría que adivinar por fecha, y dos mensajes del mismo milisegundo se
   * saltan o se repiten.
   */
  seq: number;
  /**
   * Por qué NO salió, en la voz de Pulso (#645).
   *
   * Se guardaba en `meta.error` desde siempre —lo escribe
   * `updateDeliveryStatus` con la traducción de `causaLegible`, que convierte
   * el código de Meta en una frase que se puede leer— y esta función no lo
   * proyectaba. La bandeja recibía `deliveryStatus: 'failed'` y nada más, así
   * que dibujaba «No llegó» y un botón de reintentar, once veces seguidas,
   * mientras la explicación estaba escrita en la base esperando.
   */
  error: string | null;
  authorKind: AuthorKind;
  authorId: string | null;
  providerMessageId: string | null;
  /**
   * Lo que viajó con el mensaje, ya en R2 y con prefijo por tenant (#42).
   * Se proyecta —antes se guardaba y nadie lo miraba, así que un mensaje
   * con foto se veía vacío en la bandeja (#460).
   */
  attachments: Array<{ key: string; name: string; contentType: string }>;
  /** Lo escribió el negocio desde su teléfono, no desde IAxTi (#1449). */
  desdeElTelefono: boolean;
  /** Lo que dice el audio, transcrito (#48). Se proyecta desde #1444. */
  transcription: string | null;
  /**
   * Cuántos llegaron y NO se alcanzaron a guardar. El inbound tolera que la
   * descarga falle —perder el texto por un adjunto sería peor— y las URLs
   * del proveedor caducan, así que después no hay nada que abrir. Decirlo
   * es mejor que una burbuja vacía sin explicación.
   */
  lostAttachments: number;
  createdAt: Date;
}

/**
 * Los adjuntos tal como quedaron guardados. Lo que no tiene llave no se
 * pudo guardar: se cuenta aparte en `lostAttachments`, porque de eso no
 * hay nada que abrir pero sí algo que decir.
 */
function adjuntosDeLaFila(valor: unknown): Message['attachments'] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((a) => {
    const adjunto = a as { key?: unknown; name?: unknown; filename?: unknown; contentType?: unknown };
    if (typeof adjunto.key !== 'string') return [];
    return [
      {
        key: adjunto.key,
        name:
          (typeof adjunto.name === 'string' && adjunto.name) ||
          (typeof adjunto.filename === 'string' && adjunto.filename) ||
          adjunto.key.split('/').pop() ||
          'adjunto',
        contentType:
          typeof adjunto.contentType === 'string' ? adjunto.contentType : 'application/octet-stream',
      },
    ];
  });
}

function rowToConversation(row: Record<string, unknown>): Conversation {
  return {
    id: row.id as string,
    tenantId: row.tenant_id as string,
    contactId: row.contact_id as string,
    channel: row.channel as Channel,
    state: row.state as ConversationState,
    ownerId: (row.owner_id as string) ?? null,
    priority: row.priority as Conversation['priority'],
    dealId: (row.deal_id as string) ?? null,
    lastInboundAt: (row.last_inbound_at as Date) ?? null,
    lastMessageAt: (row.last_message_at as Date) ?? null,
    lastMessagePreview: (row.last_message_preview as string) ?? null,
    firstResponseAt: (row.first_response_at as Date) ?? null,
    snoozedUntil: (row.snoozed_until as Date) ?? null,
    archivedAt: (row.archived_at as Date) ?? null,
  };
}

/** El motivo del fallo, que vive en `meta.error` desde #43. */
function errorDeLaFila(meta: unknown): string | null {
  if (!meta || typeof meta !== 'object') return null;
  const e = (meta as { error?: unknown }).error;
  return typeof e === 'string' && e.trim() !== '' ? e : null;
}

function rowToMessage(row: Record<string, unknown>): Message {
  return {
    id: row.id as string,
    tenantId: row.tenant_id as string,
    conversationId: row.conversation_id as string,
    direction: row.direction as Message['direction'],
    type: row.type as MessageType,
    body: (row.body as string) ?? null,
    deliveryStatus: (row.delivery_status as DeliveryStatus) ?? null,
    seq: Number(row.seq),
    error: errorDeLaFila(row.meta),
    authorKind: row.author_kind as AuthorKind,
    authorId: (row.author_id as string) ?? null,
    providerMessageId: (row.provider_message_id as string) ?? null,
    attachments: adjuntosDeLaFila(row.attachments),
    transcription: (row.transcription as string) ?? null,
    desdeElTelefono: (row.meta as { eco?: unknown } | null)?.eco === '1',
    lostAttachments:
      (Array.isArray(row.attachments) ? row.attachments.length : 0) -
      adjuntosDeLaFila(row.attachments).length,
    createdAt: row.created_at as Date,
  };
}

async function getConversation(
  client: PoolClient,
  tenantId: string,
  conversationId: string,
  forUpdate = false,
): Promise<Conversation> {
  const r = await client.query(
    `SELECT * FROM conversations WHERE tenant_id = $1 AND id = $2 ${forUpdate ? 'FOR UPDATE' : ''}`,
    [tenantId, conversationId],
  );
  if (r.rowCount === 0) throw new Error('No encontramos esa conversación. Puede que se haya archivado.');
  return rowToConversation(r.rows[0]);
}

export { getConversation };

/**
 * ¿Está abierta la ventana del canal para este contacto? (#587)
 *
 * Devuelve cuándo escribió por última vez por ese canal, o `null` si no hay
 * conversación — y `null` ya es la respuesta: quien nunca escribió tiene la
 * ventana cerrada por definición.
 *
 * Existe para poder contestar «por qué no sale un mensaje a este número» ANTES
 * de intentar mandarlo. Hasta ahora la ventana se evaluaba con la conversación
 * en la mano (`getOutboundContext`, que parte de un mensaje ya guardado), y una
 * prueba de envío no tiene mensaje: tiene un teléfono que alguien escribió en
 * una pantalla.
 *
 * Mira TODAS las conversaciones del contacto en ese canal y toma la más
 * reciente, no «la abierta»: la ventana de 24 h la define el último mensaje
 * entrante, y una conversación resuelta ayer la deja abierta igual.
 */
export async function ventanaDelContacto(
  client: PoolClient,
  input: { tenantId: string; contactId: string; channel: Channel; channelAccountId?: string },
): Promise<{ conversationId: string; lastInboundAt: Date | null } | null> {
  const r = await client.query(
    `SELECT id, last_inbound_at FROM conversations
      WHERE tenant_id = $1 AND contact_id = $2 AND channel = $3
        AND ($4::uuid IS NULL OR channel_account_id = $4)
      ORDER BY last_inbound_at DESC NULLS LAST, created_at DESC
      LIMIT 1`,
    [input.tenantId, input.contactId, input.channel, input.channelAccountId ?? null],
  );
  if (r.rowCount === 0) return null;
  return {
    conversationId: r.rows[0].id as string,
    lastInboundAt: (r.rows[0].last_inbound_at as Date) ?? null,
  };
}

export interface InboundInput {
  tenantId: string;
  /** Identidad de quien escribe EN SU CANAL: teléfono, correo o id de chat. */
  phone: string;
  channel?: Channel;
  channelAccountId?: string;
  type?: MessageType;
  body?: string;
  attachments?: unknown[];
  providerMessageId?: string;
  requestId?: string;
}

export interface InboundResult {
  contact: Contact;
  contactCreated: boolean;
  conversation: Conversation;
  conversationCreated: boolean;
  reopened: boolean;
  message: Message;
}

/**
 * Fallo del camino de entrada en el formato único de la plataforma
 * ({code, message, requestId, details}). Existe porque el inbound NO entra
 * por un controller: entra por un job de la cola, y ahí no hay filtro de
 * errores que le ponga código ni requestId. Un `new Error(...)` suelto se
 * convertía en una línea de log sin código, sin requestId y con el mensaje
 * crudo del sistema; con esto el fallo se puede buscar, contar y explicar.
 */
export class InboundError extends Error {
  readonly code: string;
  readonly requestId: string;
  readonly details: unknown[];

  constructor(code: string, message: string, requestId?: string, details: unknown[] = []) {
    super(message);
    this.name = 'InboundError';
    this.code = code;
    this.requestId = requestId ?? '';
    this.details = details;
  }
}

/**
 * La identidad de quien escribe es PII y la regla de seguridad manda
 * minimizarla en logs: se deja lo justo para cruzarla con el registro del
 * proveedor (los últimos 4) y nada más.
 */
function identidadEnmascarada(identidad: string): string {
  const limpia = identidad.trim();
  if (limpia.length <= 4) return '*'.repeat(limpia.length);
  return `${'*'.repeat(limpia.length - 4)}${limpia.slice(-4)}`;
}

/**
 * El camino de entrada (SPEC §10/§11): un mensaje de un teléfono desconocido
 * crea el contacto y la conversación; la oportunidad NO se crea sola. Una
 * conversación `resolved` que recibe mensaje vuelve a `open` con el mismo
 * dueño, o a `new` si no tenía. Lo llaman el simulador (#36) y los canales
 * reales (Fase 3), que antes pasan el texto por el consentimiento de crm.
 */
export async function receiveInbound(client: PoolClient, input: InboundInput): Promise<InboundResult> {
  const channel = input.channel ?? 'whatsapp';
  // El simulador imita WhatsApp; el resto nace con el origen de su propio
  // canal. `phone` trae la identidad del canal: teléfono en WhatsApp, id de
  // chat en Instagram y Messenger (#74).
  const origin: ContactOrigin =
    channel === 'webchat' || channel === 'instagram' || channel === 'messenger'
      ? channel
      : 'whatsapp';
  // Sin identidad no hay a quién responderle: `phone` vacío (o solo espacios)
  // le pedía a crm crear un contacto con identidad en blanco, y ese contacto
  // se lo quedaba el SIGUIENTE que llegara igual de vacío. Se corta acá.
  if (!input.phone || input.phone.trim() === '') {
    throw new InboundError(
      'INBOUND_IDENTIDAD_NO_RESUELTA',
      `Llegó un mensaje por ${channel} sin la identidad de quien escribe, así que no entró a la bandeja. ` +
        'Revisa qué nos está mandando el canal en ese campo y reintenta el job con este requestId: ' +
        'el mensaje no se perdió, quedó en la cola de fallidos.',
      input.requestId,
      [{ campo: 'phone', canal: channel, identidad: null }],
    );
  }
  let resuelto: Awaited<ReturnType<typeof ensureContactByIdentity>>;
  try {
    resuelto = await ensureContactByIdentity(client, {
      tenantId: input.tenantId,
      channel: channel === 'simulador' ? 'simulador' : channel,
      identity: input.phone,
      origin,
      requestId: input.requestId,
    });
  } catch (err) {
    // POR QUÉ este catch: `phone` es "la identidad en su canal", pero para
    // whatsapp y el simulador crm la trata como teléfono y la pasa por
    // normalizePhone, que revienta con el mensaje crudo del sistema
    // ("Teléfono inválido: ..."). Ese error subía tal cual hasta el worker
    // después de que el webhook ya había respondido 200, sin código, sin
    // requestId y sin dejar rastro de qué mensaje se quedó afuera: el cliente
    // escribía y nadie en la pyme se enteraba nunca.
    //
    // Acá se decide FALLAR RUIDOSO y DEJAR RASTRO, no tragárselo: el job
    // revienta (BullMQ lo reintenta y lo deja en la cola de fallidos, así que
    // el mensaje es recuperable), la causa cruda queda en el log con el
    // requestId para quien diagnostica, y hacia afuera va el formato único.
    // Inventarle un contacto sería peor: dejaría el hilo pegado a una
    // identidad falsa y no se podría responder.
    //
    // El arreglo DE FONDO —resolver la identidad por canal en vez de parsearla
    // siempre como teléfono chileno— vive en crm (`ensureContactByIdentity`) y
    // no acá. Lo único que este lado no puede hacer es ENCUBRIRLO.
    console.error(
      `[${input.requestId ?? 'sin-request-id'}] inbound: identidad sin resolver —` +
        ` tenant=${input.tenantId} canal=${channel} identidad=${identidadEnmascarada(input.phone)}:` +
        ` ${(err as Error).message}`,
    );
    throw new InboundError(
      'INBOUND_IDENTIDAD_NO_RESUELTA',
      `No pudimos identificar a quien escribió por ${channel}, así que el mensaje no entró a la bandeja. ` +
        'Revisa cómo el canal manda la identidad de quien escribe y reintenta el job con este requestId: ' +
        'el mensaje no se perdió, quedó en la cola de fallidos.',
      input.requestId,
      [{ campo: 'phone', canal: channel, identidad: identidadEnmascarada(input.phone) }],
    );
  }
  const { contact, created: contactCreated } = resuelto;
  const nucleo = await ingestInbound(client, { ...input, channel, contactId: contact.id });
  return { contact, contactCreated, ...nucleo };
}

interface IngestInput {
  tenantId: string;
  contactId: string;
  channel: Channel;
  channelAccountId?: string;
  type?: MessageType;
  body?: string;
  attachments?: unknown[];
  providerMessageId?: string;
  requestId?: string;
}

/**
 * La conversación donde dejar un mensaje que INICIA el negocio (#1081).
 *
 * Las campañas saltaban a cualquier contacto sin una conversación previa de
 * WhatsApp —`skipped · sin conversación abierta por ese canal`— y eso dejaba
 * afuera justo a quien se quiere alcanzar: el que llenó un formulario, el que
 * entró por el webchat, la base importada con opt-in. El consentimiento se
 * verifica aparte y antes (`canReceiveBusinessInitiated`), y la ventana de
 * 24 h no lo justifica: fuera de la ventana sale plantilla aprobada, que es
 * exactamente lo que una campaña manda. El motivo lo delataba solo: decía
 * «sin conversación ABIERTA» y la consulta no filtraba por estado, o sea que
 * la intención era la ventana y lo escrito era «sin conversación nunca».
 *
 * Tres cosas que esta función hace a propósito y conviene no deshacer:
 *
 * **No reabre una archivada.** Mismo criterio que el camino de entrada
 * (`archived_at IS NULL`): archivar es una decisión del negocio y una campaña
 * no la revierte.
 *
 * **No escribe `last_inbound_at`.** Es lo que mantiene CERRADA la ventana de
 * 24 h: el negocio escribió primero, así que hasta que la persona conteste
 * solo puede salir plantilla. Ponerlo abriría una ventana que nadie abrió.
 *
 * **No publica `conversation.created`.** Y esta es la decisión de verdad: ese
 * evento dispara las reglas de automatización (`automations/engine.ts:299`) y
 * los webhooks salientes. Una campaña de 600 personas publicaría 600 eventos,
 * y una regla tan común como «al crear una conversación, saluda» le mandaría
 * un segundo mensaje a toda la campaña. Lo que acá ocurre no es «llegó una
 * conversación nueva» —nadie escribió— y el hecho de la campaña ya tiene su
 * propio evento, `campaign.sent`. Si algún día hace falta avisarlo, va con un
 * nombre propio y no reusando el del camino de entrada.
 *
 * Tampoco asigna: `autoAssignNew` lo llama quien recibe un mensaje. Cuando la
 * persona conteste, el camino de entrada encuentra ESTA conversación y hace
 * lo suyo —asignar, abrir la ventana— sobre el hilo que ya existe.
 */
export async function conversacionParaIniciar(
  client: PoolClient,
  input: {
    tenantId: string;
    contactId: string;
    channel?: string;
    channelAccountId?: string | null;
  },
): Promise<{ conversationId: string; creada: boolean }> {
  const channel = input.channel ?? 'whatsapp';
  const viva = await client.query(
    `SELECT id FROM conversations
      WHERE tenant_id = $1 AND contact_id = $2 AND channel = $3 AND archived_at IS NULL
      ORDER BY last_message_at DESC NULLS LAST, created_at DESC LIMIT 1`,
    [input.tenantId, input.contactId, channel],
  );
  if (viva.rowCount) return { conversationId: viva.rows[0].id as string, creada: false };

  const creada = await client.query(
    `INSERT INTO conversations (tenant_id, contact_id, channel, channel_account_id)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [input.tenantId, input.contactId, channel, input.channelAccountId ?? null],
  );
  return { conversationId: creada.rows[0].id as string, creada: true };
}

/** El núcleo del camino de entrada, ya con contacto resuelto. */
async function ingestInbound(
  client: PoolClient,
  input: IngestInput,
): Promise<Omit<InboundResult, 'contact' | 'contactCreated'>> {
  const channel = input.channel;
  const contact = { id: input.contactId };
  // La conversación viva del contacto en este canal; las archivadas no reviven.
  const existing = await client.query(
    `SELECT * FROM conversations
     WHERE tenant_id = $1 AND contact_id = $2 AND channel = $3 AND archived_at IS NULL
     ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
    [input.tenantId, contact.id, channel],
  );

  let conversation: Conversation;
  let conversationCreated = false;
  let reopened = false;

  if (existing.rowCount === 0) {
    const r = await client.query(
      `INSERT INTO conversations (tenant_id, contact_id, channel, channel_account_id)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [input.tenantId, contact.id, channel, input.channelAccountId ?? null],
    );
    conversation = rowToConversation(r.rows[0]);
    conversationCreated = true;
    await publishEvent(client, {
      name: 'conversation.created',
      tenantId: input.tenantId,
      payload: { conversationId: conversation.id, contactId: contact.id, channel },
      actor: 'system',
      requestId: input.requestId,
    });
  } else {
    conversation = rowToConversation(existing.rows[0]);
    // El emisor del hilo es el de la ÚLTIMA vez, no el de la primera. La regla
    // del canal es explícita: el `senderId` que se devuelve al responder es el
    // sender que atendió el hilo por última vez. Pero `channel_account_id` se
    // escribía SOLO en el INSERT de más arriba y no se tocaba nunca más, y así
    // se veía el desastre en una pyme con dos números: el cliente ya tenía hilo
    // vivo por VENTAS, escribía al de SOPORTE, el mensaje caía en el hilo viejo
    // —la búsqueda de arriba ni mira por qué cuenta entró— y la respuesta salía
    // por VENTAS, porque getOutboundContext despacha por la cuenta de la
    // conversación. El cliente veía contestar a un número al que nunca escribió.
    //
    // El hilo NO se parte (misma historia, mismo dueño, misma ventana de 24 h):
    // se muda al emisor por el que entró el mensaje. Si el adaptador no nos dice
    // por qué cuenta entró, se deja la que había — borrarla dejaría el hilo sin
    // por dónde responder.
    const cuentaAnterior = (existing.rows[0].channel_account_id as string | null) ?? null;
    if (input.channelAccountId && input.channelAccountId !== cuentaAnterior) {
      await client.query(
        `UPDATE conversations SET channel_account_id = $3, updated_at = now()
          WHERE tenant_id = $1 AND id = $2`,
        [input.tenantId, conversation.id, input.channelAccountId],
      );
      // Cambia POR DÓNDE le hablamos al cliente: mutación importante, así que
      // queda en audit_log en la MISMA transacción que el mensaje que la causó.
      await writeAudit(client, {
        tenantId: input.tenantId,
        actor: 'system',
        actorKind: 'system',
        action: 'conversation.sender_changed',
        resource: 'conversation',
        resourceId: conversation.id,
        result: 'success',
        requestId: input.requestId,
        metadata: { channel, from: cuentaAnterior, to: input.channelAccountId },
      });
    }
    if (conversation.state === 'resolved' || conversation.state === 'snoozed') {
      // Con dueño vuelve a sus manos; sin dueño, a la cola. La disponibilidad
      // real del dueño (horarios) llega con la asignación automática (#38).
      const destino: ConversationState = conversation.ownerId ? 'open' : 'new';
      conversation = await changeConversationState(client, {
        tenantId: input.tenantId,
        conversationId: conversation.id,
        state: destino,
        actor: 'system',
        requestId: input.requestId,
      });
      reopened = true;
    }
  }

  const m = await client.query(
    `INSERT INTO messages (tenant_id, conversation_id, direction, type, body,
                           attachments, author_kind, provider_message_id)
     VALUES ($1, $2, 'in', $3, $4, $5, 'contact', $6) RETURNING *`,
    [
      input.tenantId,
      conversation.id,
      tipoQueSePuedeGuardar(input.type, (t) =>
        console.warn(
          `conversaciones: el canal mandó el tipo "${t}", que la tabla no conoce. ` +
            'Entra como texto para no perder el mensaje; si se repite, ensancha el CHECK (#1266).',
        ),
      ),
      input.body ?? null,
      JSON.stringify(input.attachments ?? []),
      input.providerMessageId ?? null,
    ],
  );
  const message = rowToMessage(m.rows[0]);

  // Conversación ACTIVA del ciclo (SPEC §9): se cuenta UNA vez por ciclo, la
  // primera vez que entra algo. El UPDATE es la dedupe: si cambió la fila,
  // es la primera vez; si no, ya estaba contada. El simulador no cuenta —
  // es la herramienta de prueba, no un cliente.
  if (input.channel !== 'simulador') {
    const contada = await client.query(
      `UPDATE conversations SET usage_period = $3
        WHERE tenant_id = $1 AND id = $2 AND usage_period IS DISTINCT FROM $3
        RETURNING id`,
      [input.tenantId, conversation.id, periodStart()],
    );
    if ((contada.rowCount ?? 0) > 0) {
      await incrementUsage(client, input.tenantId, 'conversations');
    }
  }

  await publishEvent(client, {
    name: 'message.received',
    tenantId: input.tenantId,
    payload: { conversationId: conversation.id, messageId: message.id, contactId: contact.id },
    actor: 'system',
    requestId: input.requestId,
  });

  conversation = await getConversation(client, input.tenantId, conversation.id);
  return { conversation, conversationCreated, reopened, message };
}

/**
 * Entrada con contacto YA resuelto (#46): el webchat identifica al
 * visitante por teléfono o correo (crm.ensureWebContact) y entra por aquí
 * al MISMO modelo y la misma bandeja.
 */
export async function receiveInboundForContact(
  client: PoolClient,
  input: IngestInput,
): Promise<Omit<InboundResult, 'contact' | 'contactCreated'>> {
  return ingestInbound(client, input);
}

export type OutboundPolicy = 'reply' | 'business' | 'transactional';

export interface SendMessageInput {
  tenantId: string;
  conversationId: string;
  authorKind: Exclude<AuthorKind, 'contact'>;
  authorId?: string;
  type?: MessageType;
  body?: string;
  /** Sello durable recibido del productor de plantillas (#906). */
  plantilla?: {
    id: string; providerId: string; name: string; language: string;
    category: string; valores: string[];
  };
  attachments?: unknown[];
  requestId?: string;
  /** Pedido durable a outbound; opcional durante la migración de emisores (#380). */
  delivery?: OutboundPolicy;
  actorKind?: ActorKind;
  /**
   * Sello del mensaje, en `meta` (#1210). Hasta acá `meta` solo guardaba la
   * plantilla y cualquier otra cosa se perdía: sin un sello, un mensaje que el
   * agente mandó por su cuenta no se distingue después de uno que contestó, y
   * entonces no se puede contar ni topear.
   */
  meta?: Record<string, unknown>;
}

/**
 * Encola un mensaje saliente (`queued`); el canal (o el simulador) lo avanza
 * con updateDeliveryStatus. La primera respuesta humana o del agente marca
 * `first_response_at` para el SLA (#38).
 */
export async function sendMessage(client: PoolClient, input: SendMessageInput): Promise<Message> {
  if (input.delivery !== undefined && !['reply', 'business', 'transactional'].includes(input.delivery)) {
    throw new Error('La política de salida no se reconoce.');
  }
  if (input.plantilla && !input.plantilla.providerId.trim()) {
    throw new Error('La plantilla necesita el identificador del proveedor.');
  }
  const conversation = await getConversation(client, input.tenantId, input.conversationId, true);
  const m = await client.query(
    `INSERT INTO messages (tenant_id, conversation_id, direction, type, body,
                           attachments, delivery_status, author_kind, author_id, meta)
     VALUES ($1, $2, 'out', $3, $4, $5, 'queued', $6, $7, $8::jsonb) RETURNING *`,
    [
      input.tenantId,
      conversation.id,
      input.plantilla ? 'plantilla' : tipoQueSePuedeGuardar(input.type),
      input.body ?? null,
      JSON.stringify(input.attachments ?? []),
      input.authorKind,
      input.authorId ?? null,
      JSON.stringify({ ...(input.meta ?? {}), ...(input.plantilla ? { plantilla: input.plantilla } : {}) }),
    ],
  );
  if (input.authorKind !== 'system') {
    await client.query(
      `UPDATE conversations SET first_response_at = COALESCE(first_response_at, now())
       WHERE tenant_id = $1 AND id = $2`,
      [input.tenantId, conversation.id],
    );
  }
  const message = rowToMessage(m.rows[0]);
  if (input.delivery && salePorProveedor(conversation.channel)) {
    const actor = input.authorId ?? input.authorKind;
    await publishEvent(client, {
      name: 'message.delivery_requested', tenantId: input.tenantId,
      payload: { messageId: message.id, policy: input.delivery },
      actor, requestId: input.requestId, propagateTrace: true,
    });
    await writeAudit(client, {
      tenantId: input.tenantId, actor, actorKind: input.actorKind ?? input.authorKind,
      action: 'message.delivery_requested', resource: 'message', resourceId: message.id,
      result: 'success', requestId: input.requestId,
      metadata: {
        conversationId: conversation.id, policy: input.delivery,
        ...(input.plantilla ? { templateId: input.plantilla.id, templateProviderId: input.plantilla.providerId } : {}),
      },
    });
  }
  return message;
}

/** El canal reporta el avance de entrega; publica message.sent y message.failed. */
export async function updateDeliveryStatus(
  client: PoolClient,
  input: {
    tenantId: string;
    messageId: string;
    status: DeliveryStatus;
    providerMessageId?: string;
    error?: string;
    requestId?: string;
  },
): Promise<Message> {
  const r = await client.query(
    "SELECT * FROM messages WHERE tenant_id = $1 AND id = $2 AND direction = 'out' FOR UPDATE",
    [input.tenantId, input.messageId],
  );
  if (r.rowCount === 0) throw new Error('No encontramos ese mensaje saliente.');
  const actual = rowToMessage(r.rows[0]);
  assertDeliveryAdvance(actual.deliveryStatus as DeliveryStatus, input.status);

  const u = await client.query(
    `UPDATE messages SET
       delivery_status = $3,
       provider_message_id = COALESCE($4, provider_message_id),
       meta = meta || COALESCE($5::jsonb, '{}'::jsonb)
     WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    [
      input.tenantId,
      input.messageId,
      input.status,
      input.providerMessageId ?? null,
      input.error ? JSON.stringify({ error: input.error }) : null,
    ],
  );
  const message = rowToMessage(u.rows[0]);

  const base = { tenantId: input.tenantId, actor: 'system', requestId: input.requestId };
  if (input.status === 'sent') {
    await publishEvent(client, {
      ...base,
      name: 'message.sent',
      payload: { messageId: message.id, conversationId: message.conversationId },
    });
  }
  if (input.status === 'failed') {
    await publishEvent(client, {
      ...base,
      name: 'message.failed',
      payload: { messageId: message.id, conversationId: message.conversationId, error: input.error ?? null },
    });
  }
  return message;
}

/** Asigna dueño con historial y motivo (SPEC §11); new pasa a open. */
export async function assignConversation(
  client: PoolClient,
  input: {
    tenantId: string;
    conversationId: string;
    toOwnerId: string;
    reason?: string;
    actor?: string;
    requestId?: string;
  },
): Promise<Conversation> {
  const conversation = await getConversation(client, input.tenantId, input.conversationId, true);
  const r = await client.query(
    `UPDATE conversations SET
       owner_id = $3,
       state = CASE WHEN state = 'new' THEN 'open' ELSE state END,
       updated_at = now()
     WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    [input.tenantId, input.conversationId, input.toOwnerId],
  );
  await client.query(
    `INSERT INTO assignments (tenant_id, conversation_id, from_owner_id, to_owner_id, reason, actor)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      input.tenantId,
      input.conversationId,
      conversation.ownerId,
      input.toOwnerId,
      input.reason ?? null,
      input.actor ?? null,
    ],
  );
  await publishEvent(client, {
    name: 'conversation.assigned',
    tenantId: input.tenantId,
    payload: {
      conversationId: input.conversationId,
      from: conversation.ownerId,
      to: input.toOwnerId,
      reason: input.reason ?? null,
    },
    actor: input.actor,
    requestId: input.requestId,
  });
  const nueva = rowToConversation(r.rows[0]);
  if (conversation.state === 'new' && nueva.state === 'open') {
    await publishEvent(client, {
      name: 'conversation.state_changed',
      tenantId: input.tenantId,
      payload: { conversationId: input.conversationId, from: 'new', to: 'open' },
      actor: input.actor,
      requestId: input.requestId,
    });
  }
  return nueva;
}

/** Cambia el estado validando la máquina (SPEC §11); snoozed exige fecha. */
export async function changeConversationState(
  client: PoolClient,
  input: {
    tenantId: string;
    conversationId: string;
    state: ConversationState;
    snoozedUntil?: Date;
    actor?: string;
    requestId?: string;
  },
): Promise<Conversation> {
  const conversation = await getConversation(client, input.tenantId, input.conversationId, true);
  if (conversation.state === input.state) return conversation;
  assertConversationTransition(conversation.state, input.state);
  if (input.state === 'snoozed' && !input.snoozedUntil) {
    throw new Error('Para posponer dinos hasta cuándo.');
  }
  const r = await client.query(
    `UPDATE conversations SET
       state = $3,
       snoozed_until = CASE WHEN $3 = 'snoozed' THEN $4::timestamptz ELSE NULL END,
       owner_id = CASE WHEN $3 = 'new' THEN NULL ELSE owner_id END,
       updated_at = now()
     WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    [input.tenantId, input.conversationId, input.state, input.snoozedUntil ?? null],
  );
  await publishEvent(client, {
    name: 'conversation.state_changed',
    tenantId: input.tenantId,
    payload: { conversationId: input.conversationId, from: conversation.state, to: input.state },
    actor: input.actor,
    requestId: input.requestId,
  });
  return rowToConversation(r.rows[0]);
}

/** Los últimos mensajes de la conversación, más nuevo primero. */
/**
 * Los mensajes de una conversación, con cursor para leer hacia atrás (#581).
 *
 * Antes devolvía los últimos 50 y ahí se terminaba: **no había forma de pedir
 * los anteriores**. Una conversación de tres meses mostraba su último pedazo y
 * el resto no estaba al alcance de nadie — ni de quien toma una conversación
 * que atendía otra persona y necesita ver qué se le prometió al cliente, ni del
 * copiloto, que arma su contexto con lo que hay.
 *
 * El cursor es `seq` y no la fecha, y eso importa: `seq` es estrictamente
 * creciente por conversación, así que paginar por él no puede saltarse ni
 * repetir un mensaje aunque dos lleguen en el mismo milisegundo. Con
 * `created_at` sí puede, y en WhatsApp llegan ráfagas.
 *
 * `antesDe` es EXCLUSIVO: se pide «lo anterior a este», con el `seq` del mensaje
 * más viejo que ya se tiene. Es la forma que no necesita que quien llama sepa
 * cuántos trajo la página anterior.
 */
export async function listMessages(
  client: PoolClient,
  tenantId: string,
  conversationId: string,
  limit = 50,
  antesDe?: number | null,
): Promise<Message[]> {
  const tope = Math.min(Math.max(limit, 1), 100);
  const r = await client.query(
    `SELECT * FROM messages
      WHERE tenant_id = $1 AND conversation_id = $2
        AND ($4::bigint IS NULL OR seq < $4::bigint)
      ORDER BY seq DESC LIMIT $3`,
    [tenantId, conversationId, tope, antesDe ?? null],
  );
  return r.rows.map(rowToMessage);
}

/**
 * El webhook de estados del canal (#43): ubica el mensaje por el id del
 * proveedor y avanza la entrega. Meta manda estados fuera de orden y
 * repetidos: lo no-avanzable se IGNORA en silencio (no es un error).
 * El costo de Meta, cuando viene, queda en meta.costo.
 */
/**
 * Qué pasó con un estado que llegó del canal (#1265).
 *
 * Antes esto devolvía `Message | null`, y ese `null` significaba tres cosas a
 * la vez: «no es un mensaje nuestro», «el estado no avanza» y «algo reventó».
 * Las tres se trataban igual —en silencio—, y la primera resultó ser la puerta
 * por la que se perdía todo lo que el dueño manda desde su teléfono.
 */
export type ResultadoDeEstado =
  | { estado: 'aplicado'; message: Message }
  | { estado: 'no_avanzable'; actual: DeliveryStatus | null }
  | { estado: 'desconocido' };

export interface SalienteDelCanalInput {
  tenantId: string;
  conversationId: string;
  /** El id del PROVEEDOR. Es lo que da la idempotencia. */
  providerMessageId: string;
  /** Como lo reportó el canal. Nunca `queued`: esto ya salió. */
  deliveryStatus: Exclude<DeliveryStatus, 'queued'>;
  type?: MessageType;
  body?: string | null;
  channelAccountId?: string | null;
  meta?: Record<string, unknown>;
  requestId?: string;
}

/**
 * Registra un saliente que el negocio mandó POR FUERA de IAxTi (#1265).
 *
 * El caso real: el dueño contesta desde la aplicación de WhatsApp de su
 * teléfono. El proveedor lo guarda y avisa —como el estado de un mensaje que
 * no conocemos—, y ese aviso se descartaba. El resultado era una bandeja
 * que muestra media conversación, y un bot que no sabe que ya le
 * contestaron.
 *
 * Lo que esta función NO hace, y es la mitad del diseño:
 *
 * - **No mueve la ventana de 24 h.** La abre el cliente, no el negocio. El
 *   trigger solo toca `last_inbound_at` con `direction='in'` y así se queda:
 *   refrescarla haría que mandáramos mensajes libres fuera de ventana, que
 *   Meta rechaza con 131047.
 * - **No publica `message.sent`.** Ese evento suma `mensajes_enviados` y su
 *   costo en analytics como si lo hubiéramos mandado nosotros, y le tilda a
 *   `organizations` el paso `first_message` del onboarding.
 * - **No publica `message.received`.** Dispararía el camino del copiloto: el
 *   bot contestándole al dueño su propio mensaje.
 * - **No vuelve a enviarlo.** Nace con el estado que ya traía del canal, y
 *   `processOutbound` solo despacha lo que está en `queued`.
 *
 * `author_kind = 'user'` no es una etiqueta cómoda: es el valor que ya leen
 * las guardas de autonomía para saber que habló una persona del negocio.
 */
export async function registrarSalienteDelCanal(
  client: PoolClient,
  input: SalienteDelCanalInput,
): Promise<{ message: Message; creado: boolean }> {
  const meta = { ...(input.meta ?? {}), eco: '1' };
  /**
   * El conflicto se absorbe acá y no se evita con un SELECT previo: los tres
   * eventos del mismo mensaje (`sent`, `delivered`, `read`) llegan casi
   * juntos, y entre el SELECT y el INSERT caben los otros dos.
   *
   * El `WHERE` del `ON CONFLICT` es obligatorio: `messages_provider_id_idx`
   * es un índice PARCIAL y sin el predicado Postgres no lo infiere.
   */
  const insertado = await client.query(
    `INSERT INTO messages
       (tenant_id, conversation_id, direction, type, body, author_kind,
        provider_message_id, delivery_status, meta)
     VALUES ($1, $2, 'out', $3, $4, 'user', $5, $6, $7)
     ON CONFLICT (tenant_id, provider_message_id)
       WHERE provider_message_id IS NOT NULL
       DO NOTHING
     RETURNING *`,
    [
      input.tenantId,
      input.conversationId,
      tipoQueSePuedeGuardar(input.type, (t) =>
        console.warn(
          `conversaciones: el canal mandó el tipo "${t}", que la tabla no conoce. ` +
            'Entra como texto para no perder el mensaje; si se repite, ensancha el CHECK (#1266).',
        ),
      ),
      input.body ?? null,
      input.providerMessageId,
      input.deliveryStatus,
      JSON.stringify(meta),
    ],
  );
  if (insertado.rowCount === 0) {
    const ya = await client.query(
      `SELECT * FROM messages WHERE tenant_id = $1 AND provider_message_id = $2`,
      [input.tenantId, input.providerMessageId],
    );
    return { message: rowToMessage(ya.rows[0]), creado: false };
  }
  const message = rowToMessage(insertado.rows[0]);

  // El dueño contestó: el incumplimiento de SLA se detiene. Igual que
  // `sendMessage`, y con COALESCE para no pisar una respuesta anterior.
  await client.query(
    `UPDATE conversations
        SET first_response_at = COALESCE(first_response_at, now()), updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [input.tenantId, input.conversationId],
  );

  // Siempre, no bajo condición: importar a la bandeja algo que el negocio
  // mandó por fuera es una mutación importante, y es el ÚNICO registro de que
  // esa fila no la escribió IAxTi.
  await writeAudit(client, {
    tenantId: input.tenantId,
    actor: 'system',
    actorKind: 'system',
    ...(input.requestId ? { requestId: input.requestId } : {}),
    action: 'conversation.message_imported_from_channel',
    resource: 'message',
    resourceId: message.id,
    result: 'ok',
    metadata: { conversationId: input.conversationId, canal: input.channelAccountId ?? null },
  });

  await publishEvent(client, {
    name: 'message.imported_from_channel',
    tenantId: input.tenantId,
    payload: { conversationId: input.conversationId, messageId: message.id },
    actor: 'system',
    ...(input.requestId ? { requestId: input.requestId } : {}),
  });
  return { message, creado: true };
}

/** La conversación más reciente de un teléfono en un canal (#1449). No crea
 *  ninguna: escribirle a alguien desde el teléfono no abre una acá. */
export async function conversacionDeTelefono(
  client: PoolClient,
  input: { tenantId: string; phone: string; channel: string },
): Promise<string | null> {
  const r = await client.query(
    `SELECT c.id FROM conversations c
       JOIN contacts k ON k.tenant_id = c.tenant_id AND k.id = c.contact_id
      WHERE c.tenant_id = $1 AND k.phone = $2 AND c.channel = $3 AND c.archived_at IS NULL
      ORDER BY c.last_message_at DESC NULLS LAST LIMIT 1`,
    [input.tenantId, input.phone, input.channel],
  );
  return (r.rows[0]?.id as string) ?? null;
}

export async function updateDeliveryStatusByProviderId(
  client: PoolClient,
  input: {
    tenantId: string;
    providerMessageId: string;
    status: DeliveryStatus;
    error?: string;
    cost?: Record<string, unknown>;
    requestId?: string;
  },
): Promise<ResultadoDeEstado> {
  const r = await client.query(
    `SELECT id, delivery_status FROM messages
      WHERE tenant_id = $1 AND provider_message_id = $2 AND direction = 'out'
      FOR UPDATE`,
    [input.tenantId, input.providerMessageId],
  );
  // Desconocido NO es un error: puede ser el eco de algo que el negocio mandó
  // por fuera de IAxTi. Quien llama decide qué hacer con eso.
  if (r.rowCount === 0) return { estado: 'desconocido' };
  const actual = (r.rows[0].delivery_status as DeliveryStatus | null) ?? null;
  try {
    const message = await updateDeliveryStatus(client, {
      tenantId: input.tenantId,
      messageId: r.rows[0].id,
      status: input.status,
      error: input.error,
      requestId: input.requestId,
    });
    if (input.cost) {
      await client.query(
        `UPDATE messages SET meta = meta || jsonb_build_object('costo', $3::jsonb)
          WHERE tenant_id = $1 AND id = $2`,
        [input.tenantId, r.rows[0].id, JSON.stringify(input.cost)],
      );
    }
    return { estado: 'aplicado', message };
  } catch (err) {
    /**
     * Antes este `catch` era pelado y devolvía `null`.
     *
     * Se comía dos cosas distintas: un estado que retrocede —que es normal,
     * Meta reintenta y nosotros no lloramos— y cualquier error de Postgres.
     * Y como `withTenant` abre UNA transacción para todo el lote, un error de
     * verdad dejaba a los estados siguientes del mismo job devolviendo `null`
     * sin que nadie se enterara.
     *
     * Ahora solo se absorbe lo que `assertDeliveryAdvance` rechaza; lo demás
     * se propaga y rompe el job, que es lo correcto.
     */
    if (err instanceof Error && /avanz|retroced|estado/i.test(err.message)) {
      return { estado: 'no_avanzable', actual };
    }
    throw err;
  }
}

/** Lo que el worker de salida necesita para entregar un mensaje (#43). */
export async function getOutboundContext(
  client: PoolClient,
  tenantId: string,
  messageId: string,
): Promise<{
  conversationId: string;
  contactId: string;
  lastInboundAt: Date | null;
  optedOutAt: Date | null;
  deliveryStatus: DeliveryStatus;
  providerMessageId: string | null;
  channel: Channel;
  channelAccountId: string | null;
  phone: string;
  body: string | null;
  type: MessageType;
  /**
   * Los adjuntos del mensaje (#458). Viajan como los guardó quien respondió
   * —la llave en R2, el nombre y el tipo—; quien los DESPACHA es el que
   * sabe convertir eso en una URL que el proveedor pueda bajar, porque la
   * llave es privada y la firma dura poco.
   */
  attachments: unknown[];
  /**
   * Datos propios del canal que el adaptador necesita. Hoy: la plantilla
   * aprobada con la que sale un mensaje fuera de la ventana (#44). Viaja en
   * `meta` del mensaje porque es del mensaje, no de la conversación.
   */
  extra: Record<string, unknown> | null;
} | null> {
  const r = await client.query(
    // Se responde por DONDE escribió: la identidad del canal manda y el
    // teléfono queda de respaldo para los contactos anteriores al #74.
    `SELECT m.conversation_id, m.body, m.type, m.meta, m.attachments, m.delivery_status,
            m.provider_message_id,
            c.channel, c.channel_account_id, c.contact_id, c.last_inbound_at, k.opted_out_at,
            COALESCE(i.identity, k.phone) AS phone
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id AND c.tenant_id = m.tenant_id
       JOIN contacts k ON k.id = c.contact_id AND k.tenant_id = m.tenant_id
       LEFT JOIN contact_identities i
         ON i.tenant_id = m.tenant_id AND i.contact_id = k.id AND i.channel = c.channel
      WHERE m.tenant_id = $1 AND m.id = $2 AND m.direction = 'out'
      FOR UPDATE OF m`,
    [tenantId, messageId],
  );
  if (r.rowCount === 0) return null;
  const row = r.rows[0];
  return {
    conversationId: row.conversation_id,
    contactId: row.contact_id,
    lastInboundAt: row.last_inbound_at ?? null,
    optedOutAt: row.opted_out_at ?? null,
    deliveryStatus: row.delivery_status,
    providerMessageId: row.provider_message_id ?? null,
    channel: row.channel,
    channelAccountId: row.channel_account_id ?? null,
    phone: row.phone,
    body: row.body ?? null,
    type: row.type,
    attachments: (row.attachments as unknown[]) ?? [],
    extra: (row.meta as { plantilla?: unknown })?.plantilla
      ? { plantilla: (row.meta as { plantilla: unknown }).plantilla }
      : null,
  };
}

/**
 * El contexto para la IA (#48, §40 palanca nº 1): los últimos N mensajes
 * tal cual + el RESUMEN RODANTE del resto — nunca el hilo completo.
 */
export async function getContext(
  client: PoolClient,
  tenantId: string,
  conversationId: string,
  lastN = 8,
): Promise<{
  contact: { id: string; name: string | null; phone: string | null };
  state: ConversationState;
  summary: string | null;
  summarySeq: number | null;
  /** Mensajes viejos SIN resumir aún (para refrescar el resumen). */
  unsummarized: number;
  /**
   * El `id` viaja desde #1204: el copiloto ancla en él las propuestas que
   * todavía no se enviaron, para intercalarlas en el orden correcto.
   */
  lastMessages: Array<{ id: string; direction: 'in' | 'out'; body: string | null; seq: number }>;
}> {
  const conv = await client.query(
    `SELECT c.state, c.summary, c.summary_seq, k.id AS contact_id, k.name, k.phone
       FROM conversations c JOIN contacts k ON k.id = c.contact_id
      WHERE c.tenant_id = $1 AND c.id = $2`,
    [tenantId, conversationId],
  );
  if (conv.rowCount === 0) throw new Error('No encontramos esa conversación. Puede que se haya archivado.');
  const row = conv.rows[0];
  const ultimos = await client.query(
    `SELECT id, direction, COALESCE(body, transcription) AS body, seq FROM messages
      WHERE tenant_id = $1 AND conversation_id = $2
      ORDER BY seq DESC LIMIT $3`,
    [tenantId, conversationId, lastN],
  );
  const minSeq = ultimos.rows.at(-1)?.seq ?? null;
  const sinResumir = minSeq === null
    ? { rows: [{ n: 0 }] }
    : await client.query(
        `SELECT count(*)::int AS n FROM messages
          WHERE tenant_id = $1 AND conversation_id = $2
            AND seq < $3 AND seq > COALESCE($4, 0)`,
        [tenantId, conversationId, minSeq, row.summary_seq],
      );
  return {
    contact: { id: row.contact_id, name: row.name ?? null, phone: row.phone ?? null },
    state: row.state,
    summary: row.summary ?? null,
    summarySeq: row.summary_seq === null ? null : Number(row.summary_seq),
    unsummarized: sinResumir.rows[0].n,
    lastMessages: ultimos.rows.reverse().map((m) => ({
      id: m.id as string,
      direction: m.direction,
      body: m.body ?? null,
      seq: Number(m.seq),
    })),
  };
}

/** Guarda el resumen rodante hasta `seq` (lo escribe el copiloto, #48). */
export async function updateSummary(
  client: PoolClient,
  input: { tenantId: string; conversationId: string; summary: string; seq: number },
): Promise<void> {
  await client.query(
    `UPDATE conversations SET summary = $3, summary_seq = $4, updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [input.tenantId, input.conversationId, input.summary, input.seq],
  );
}

/** La transcripción del audio queda como texto BUSCABLE (#48; el índice
 *  de búsqueda de #39 ya la incluye). */
export async function updateTranscription(
  client: PoolClient,
  input: { tenantId: string; messageId: string; transcription: string },
): Promise<void> {
  await client.query(
    `UPDATE messages SET transcription = $3
      WHERE tenant_id = $1 AND id = $2 AND type = 'audio'`,
    [input.tenantId, input.messageId, input.transcription],
  );
}

/**
 * Pedir humano (#49): publica `conversation.handoff_requested` y, si la
 * regla del tenant nombra a alguien, asigna. Sin regla queda en la cola
 * (owner null) para que el equipo la tome. La llama el copiloto al escalar
 * y también sirve para el "quiero hablar con una persona" del cliente.
 */
export async function requestHandoff(
  client: PoolClient,
  input: {
    tenantId: string;
    conversationId: string;
    toOwnerId?: string | null;
    reason: string;
    actor: string;
    requestId?: string;
  },
): Promise<void> {
  if (input.toOwnerId) {
    await assignConversation(client, {
      tenantId: input.tenantId,
      conversationId: input.conversationId,
      toOwnerId: input.toOwnerId,
      reason: input.reason,
      actor: input.actor,
      requestId: input.requestId,
    });
  }
  await publishEvent(client, {
    name: 'conversation.handoff_requested',
    tenantId: input.tenantId,
    payload: {
      conversationId: input.conversationId,
      toOwnerId: input.toOwnerId ?? null,
      reason: input.reason,
    },
    actor: input.actor,
    requestId: input.requestId,
  });
}

/**
 * A quién se le quitó la conversación, y quién la tiene (#697).
 *
 * `.claude/rules/negocio.md` pide «un dueño por conversación; **reasignar deja
 * rastro**». El rastro se escribía desde el primer día —la tabla
 * `assignments` guarda de quién a quién, con motivo— y **ninguna consulta la
 * leía**: la regla estaba escrita, la escritura estaba hecha, y lo escrito no
 * se podía ver desde el producto.
 *
 * «Esta conversación era mía y ya no» es la pregunta del día a día de un
 * equipo chico, y hasta acá se contestaba con Auditoría o con nada.
 */
export interface Reasignacion {
  /** De quién era. `null` cuando no tenía dueño: la primera asignación. */
  de: Quien | null;
  /** A quién pasó. `null` si se dejó sin dueño. */
  a: Quien | null;
  /** El motivo cuando se escribió. */
  motivo: string | null;
  /** Quién hizo el movimiento: una persona, `automation` o `system`. */
  actor: string | null;
  cuando: Date;
}

export async function historialDeAsignaciones(
  client: PoolClient,
  tenantId: string,
  conversationId: string,
): Promise<Reasignacion[]> {
  const r = await client.query(
    `SELECT from_owner_id, to_owner_id, reason, actor, created_at
       FROM assignments
      WHERE tenant_id = $1 AND conversation_id = $2
      ORDER BY created_at DESC, id DESC
      LIMIT 50`,
    [tenantId, conversationId],
  );
  const quien = await quienesSon(client, tenantId, [
    ...r.rows.map((f) => f.from_owner_id as string | null),
    ...r.rows.map((f) => f.to_owner_id as string | null),
  ]);
  return r.rows.map((f) => ({
    de: quienFue(quien, f.from_owner_id),
    a: quienFue(quien, f.to_owner_id),
    motivo: (f.reason as string) ?? null,
    actor: (f.actor as string) ?? null,
    cuando: f.created_at as Date,
  }));
}

export interface ConversacionesDelPeriodo {
  /**
   * El ciclo, como `AAAA-MM-01`.
   *
   * Es el valor crudo de `usage_period`, que es el MISMO que
   * `usage_meters.period_start`: así el desglose y el contador se pueden
   * comparar por la llave, sin convertir nada en el medio. Convertirlo a
   * `AAAA-MM` acá haría que calzaran «casi», que es la peor forma de calzar.
   */
  periodo: string;
  conversaciones: number;
}

/**
 * Cuántas conversaciones activas tuvo cada ciclo (#702).
 *
 * `usage_period` es la marca que se estampa la primera vez que una conversación
 * entra en el ciclo, y ya se leía: en el `WHERE ... IS DISTINCT FROM` del
 * `UPDATE` que la estampa, que es exactamente lo que hace que cada conversación
 * se cuente UNA vez. Lo que faltaba era poder LISTARLA.
 *
 * Importa porque `.claude/rules/negocio.md` pide «costos visibles, sin margen
 * escondido»: un contador que no se puede abrir no es verificable, ni por el
 * cliente ni por nosotros. Esto es lo que permite decir «estas N conversaciones,
 * en este período, suman esto» y que el número calce con el del medidor —los dos
 * salen del mismo hecho.
 *
 * Vive acá y no en `billing` porque la tabla es de `conversations`: billing
 * compone esto con el tope del plan por los contratos de cada módulo.
 */
export async function conversacionesPorPeriodo(
  client: PoolClient,
  tenantId: string,
  meses = 6,
): Promise<ConversacionesDelPeriodo[]> {
  const tope = Math.min(Math.max(Math.trunc(Number(meses) || 6), 1), 24);
  const r = await client.query(
    `SELECT usage_period AS periodo, count(*)::int AS conversaciones
       FROM conversations
      WHERE tenant_id = $1 AND usage_period IS NOT NULL
      GROUP BY usage_period
      ORDER BY usage_period DESC
      LIMIT $2`,
    [tenantId, tope],
  );
  return r.rows.map((f) => ({
    periodo: f.periodo as string,
    conversaciones: f.conversaciones as number,
  }));
}

/**
 * Cambia la prioridad de una conversación (#550).
 *
 * `conversations.priority` existía desde la primera migración con su CHECK
 * completo, estaba en el SPEC, estaba en el tipo y **la API la devolvía en cada
 * conversación de la bandeja**. Cero escrituras: siempre `'normal'`.
 *
 * Era peor que si no existiera. El campo viajaba en la respuesta, así que quien
 * consumiera la API dibujaba un selector o una insignia que el backend nunca iba
 * a poder cambiar: todo se veía «normal» y no había nada que explicara por qué.
 *
 * Por qué vale construirlo y no sacarlo: la bandeja ya tiene «sin responder» y
 * «mi cola», que son las dos vistas de triage derivadas del tiempo. La prioridad
 * es la única que el equipo puede **decidir**. Para una pyme con doscientas
 * conversaciones el día de una promoción, es la diferencia entre atender por
 * orden de llegada y atender al que reclama.
 *
 * Queda auditado con quién: cambiar el orden en que se atiende a los clientes es
 * una decisión del negocio, y la pregunta «¿quién puso esto arriba?» tiene que
 * tener respuesta — es lo mismo que #697 pedía para las otras nueve columnas.
 */
export async function cambiarPrioridad(
  client: PoolClient,
  input: {
    tenantId: string;
    conversationId: string;
    prioridad: Prioridad;
    actor: string;
    actorKind?: ActorKind;
    requestId?: string;
  },
): Promise<Conversation> {
  if (!PRIORIDADES.includes(input.prioridad)) {
    throw new Error(`La prioridad es una de: ${PRIORIDADES.join(', ')}.`);
  }
  const antes = await getConversation(client, input.tenantId, input.conversationId, true);
  const r = await client.query(
    `UPDATE conversations SET priority = $3, updated_at = now()
      WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    [input.tenantId, input.conversationId, input.prioridad],
  );
  // En la MISMA transacción (CLAUDE.md §3). El `from` va en el metadata porque
  // «la subió a urgente» y «la bajó a baja» no son la misma decisión.
  await writeAudit(client, {
    tenantId: input.tenantId,
    actor: input.actor,
    actorKind: input.actorKind ?? 'user',
    action: 'conversation.prioridad_cambiada',
    resource: 'conversation',
    resourceId: input.conversationId,
    result: 'ok',
    requestId: input.requestId,
    metadata: { from: antes.priority, to: input.prioridad },
  });
  return rowToConversation(r.rows[0]);
}

/**
 * Las conversaciones que un agente podría RETOMAR, con lo que hace falta para
 * decidirlo (#1210).
 *
 * Vive acá y no en `agents` por la regla de módulos: `conversations`,
 * `contacts` y `messages` son de este módulo, y una consulta de agents sobre
 * ellas es justo el cruce que el trinquete de #784 no deja pasar. Lo que no
 * vive acá es el CRITERIO —cada cuánto, hasta qué hora, con qué tope—: eso es
 * del agente, se prueba aparte, y acá no se podría explicar.
 *
 * Lo que sí se filtra es lo que no es cuestión de criterio: cerradas,
 * archivadas, y quien pidió que no le escriban más.
 */
export interface ParaRetomar {
  conversationId: string;
  canal: string;
  ultimoEntrante: Date | null;
  ultimoSaliente: Date | null;
  /** Cuántos mensajes de este tipo ya recibió: `meta->>'pulso' = '1'`. */
  pulsosEnviados: number;
}

export async function conversacionesParaRetomar(
  client: PoolClient,
  tenantId: string,
  limite = 200,
): Promise<ParaRetomar[]> {
  const r = await client.query(
    `SELECT c.id, c.channel, c.last_inbound_at,
            (SELECT max(m.created_at) FROM messages m
              WHERE m.tenant_id = c.tenant_id AND m.conversation_id = c.id
                AND m.direction = 'out') AS ultimo_saliente,
            (SELECT count(*) FROM messages m
              WHERE m.tenant_id = c.tenant_id AND m.conversation_id = c.id
                AND m.direction = 'out' AND m.meta->>'pulso' = '1') AS pulsos
       FROM conversations c
       JOIN contacts k ON k.id = c.contact_id
      WHERE c.tenant_id = $1
        AND c.state IN ('new','open')
        AND c.archived_at IS NULL
        AND k.opted_out_at IS NULL
        AND c.last_inbound_at IS NOT NULL
      ORDER BY c.last_inbound_at DESC
      LIMIT $2`,
    [tenantId, limite],
  );
  return r.rows.map((f) => ({
    conversationId: f.id as string,
    canal: f.channel as string,
    ultimoEntrante: (f.last_inbound_at as Date | null) ?? null,
    ultimoSaliente: (f.ultimo_saliente as Date | null) ?? null,
    pulsosEnviados: Number(f.pulsos ?? 0),
  }));
}

/**
 * Cuántos salientes aceptó el proveedor en el día del cupo (#1248).
 *
 * El tope diario de WhatsApp es **del canal entero**, no por conversación ni
 * por contacto: medido el 3 de noviembre, con el cupo gastado no pasaba ni un
 * mensaje de servicio dentro de la ventana de 24 h.
 *
 * El día es **UTC** y no el local del negocio, y eso está medido, no supuesto:
 * el cupo se reinició a las 21:00 de Chile, que es medianoche UTC. Contar por
 * día local dejaría el contador desfasado tres o cuatro horas — en Chile, cada
 * noche entre las 21:00 y la medianoche el contador diría «ayer» mientras el
 * proveedor ya empezó a contar «hoy», y los automatismos se diferirían con el
 * cupo recién renovado.
 *
 * Cuenta los que tienen `provider_message_id`, o sea los que el proveedor
 * ACEPTÓ, y no todas las filas salientes. Un mensaje que falló o que todavía
 * está en la cola no gastó cupo, y contarlo haría diferir automatismos por un
 * cupo que nadie usó.
 */
export async function salientesDelDia(
  client: PoolClient,
  input: { tenantId: string; channelAccountId: string; ahora?: Date },
): Promise<number> {
  const r = await client.query(
    // El canal es de la CONVERSACIÓN y no del mensaje: `messages` no tiene
    // `channel_account_id`. Las dos tablas son de este módulo, así que el
    // cruce se hace acá y no por el contrato de otro.
    `SELECT count(*)::int AS n
       FROM messages m
       JOIN conversations c ON c.tenant_id = m.tenant_id AND c.id = m.conversation_id
      WHERE m.tenant_id = $1
        AND c.channel_account_id = $2
        AND m.direction = 'out'
        AND m.provider_message_id IS NOT NULL
        AND m.created_at >= date_trunc('day', $3::timestamptz AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    [input.tenantId, input.channelAccountId, input.ahora ?? new Date()],
  );
  return r.rows[0].n as number;
}
