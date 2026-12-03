import type { PoolClient } from 'pg';
import { publishEvent } from '@iaxti/core';
import { getContext, updateSummary, updateTranscription } from '@iaxti/module-conversations';
import { getTenantSettings } from '@iaxti/module-organizations';
import { DEFAULT_TASK_MODELS, iaSettings } from '../domain/config';
import { estaCastigado } from './castigados';
import { semillaCacheada } from './defecto-de-la-plataforma';
import { FORMATO_SUGERENCIA, parseSuggestion, type AccionPropuesta } from '../domain/parser';
import { runAgentTask } from './runtime';
import type { HerramientaExpuesta, ModelPortFactory, TranscribePort } from './models';
import { aiSdkModelPort, providerAvailable, transcriberPara } from './models';
import { listAgents, type Agent } from './agents';
import { saludoQueToca } from './saludo';
import { accionEnPalabras, accionQueSePuedeProponer, accionesParaElPrompt } from './acciones-en-la-conversacion';
import { fechaDeHoy } from '../domain/contexto';
import { abrirIntento } from './objetivo-medido';
import { DEFINICIONES } from '../domain/objetivo';

// El copiloto en assist (#48): sugiere, resume, clasifica y califica —
// el humano manda con un toque. NUNCA crea nada solo en assist.

export interface Suggestion {
  id: string;
  conversationId: string;
  messageId: string | null;
  text: string;
  confidence: number | null;
  intent: string | null;
  leadScore: 'frio' | 'tibio' | 'caliente' | null;
  suggestDeal: boolean;
  /**
   * La acción que el asistente propone junto al texto (#1000), o `null`.
   *
   * `suggestDeal` es su antepasado: el booleano «¿creo la oportunidad?»,
   * cableado a mano para un solo caso. Se mantiene porque hay filas viejas y
   * pantallas que lo leen; lo nuevo va acá.
   */
  accion: AccionPropuesta | null;
  /**
   * La misma acción, dicha para una persona. Sale de la descripción del
   * catálogo y no de una copia en el front, que envejecería sola.
   */
  accionEnPalabras: string | null;
  status: 'pending' | 'sent' | 'dismissed' | 'expired';
  expiresAt: Date;
  feedback: 'up' | 'down' | null;
  createdAt: Date;
  /**
   * En qué se apoyó: las herramientas que consultó la corrida (#717).
   *
   * `undefined` es «no se sabe» —una sugerencia anterior a #699, cuando
   * `tools_called` no se escribía—, y `[]` es «no consultó nada». Son cosas
   * distintas y la pantalla las muestra distinto: no saber no es lo mismo que
   * saber que no.
   *
   * Solo viene cuando la consulta trae la corrida al lado; quien lee una
   * sugerencia suelta no la necesita.
   */
  herramientas?: string[];
  /**
   * En qué FUENTE del conocimiento se apoyó (#714).
   *
   * La misma distinción que `herramientas`, por la misma razón: `undefined` es
   * «no se sabe» —una sugerencia anterior a este cambio, o una tarea que no
   * consulta conocimiento— y `[]` es «lo dijo sin consultar ninguna fuente».
   * Mostrar lo segundo cuando pasa lo primero sería afirmar algo que no sabemos.
   *
   * Lleva el nombre guardado, no un join: es el acta de ese momento. Si la
   * fuente se renombró o se sacó del conocimiento, el nombre sigue diciendo de
   * dónde salió, y el `id` sirve para abrirla cuando todavía está.
   */
  fuentes?: Array<{ id: string; nombre: string }>;
}

function rowToSuggestion(row: Record<string, unknown>): Suggestion {
  return {
    id: row.id as string,
    conversationId: row.conversation_id as string,
    messageId: (row.message_id as string) ?? null,
    text: row.text as string,
    confidence: row.confidence === null ? null : Number(row.confidence),
    intent: (row.intent as string) ?? null,
    leadScore: (row.lead_score as Suggestion['leadScore']) ?? null,
    suggestDeal: row.suggest_deal as boolean,
    accion: (row.accion as AccionPropuesta) ?? null,
    accionEnPalabras: accionEnPalabras((row.accion as AccionPropuesta) ?? null),
    status: row.status as Suggestion['status'],
    expiresAt: row.expires_at as Date,
    feedback: (row.feedback as Suggestion['feedback']) ?? null,
    createdAt: row.created_at as Date,
    // En qué se apoyó, si la consulta lo trajo (#717). `undefined` no es lo
    // mismo que `[]`: lo primero es «no se sabe» —una sugerencia anterior a
    // #699, cuando `tools_called` no se escribía— y lo segundo es «no consultó
    // nada». La pantalla los muestra distinto, porque no saber no es lo mismo
    // que saber que no.
    herramientas: Array.isArray(row.tools_called) ? (row.tools_called as string[]) : undefined,
    // Acá el `null` SÍ importa y por eso se pregunta por el arreglo y no por la
    // presencia de la columna: `sources_used` es nullable a propósito (#714).
    fuentes: Array.isArray(row.sources_used)
      ? (row.sources_used as Array<{ id: string; nombre: string }>)
      : undefined,
  };
}

/** El agente activo del tenant en modo assist o autónomo (no off). */
/**
 * El asistente que ATIENDE, o sea el que le habla al cliente del negocio.
 *
 * Desde #410 un tenant puede tener asistentes que NO atienden a nadie: el
 * que le responde al dueño sobre sus números vive adentro del producto.
 * Este busca "el primero activo", y los ordena `created_at`, así que si el
 * dueño creaba primero el de estadísticas —o apagaba el de ventas— el
 * copiloto tomaba ESE para contestarle a un cliente por WhatsApp: con la
 * instrucción de reportar cifras y con las herramientas de analytics
 * colgadas. Los números del negocio, a un cliente, sin que nadie lo pida.
 *
 * El filtro es por DESTINATARIO y no por una lista de objetivos: el
 * próximo asistente del dueño queda cubierto sin que nadie se acuerde de
 * agregarlo acá.
 */
export async function activeAgent(client: PoolClient, tenantId: string): Promise<Agent | null> {
  return quienAtiende(await listAgents(client, tenantId));
}

/**
 * De todos los asistentes del negocio, el que le contesta a sus clientes hoy
 * (#1429). Es la regla de `activeAgent` sin la base, para que la pantalla
 * «Tus asistentes» diga lo MISMO que hace el despacho: si las dos la
 * escribieran por separado, el día que una cambie la pantalla mentiría.
 *
 * Gana el PRIMERO (`listAgents` ordena por creación) que está activo, no
 * apagado y atiende clientes; los demás que cumplen también existen, pero no
 * contestan. Para el MVP atiende uno a la vez (ver `elegirQuienAtiende`).
 */
export function quienAtiende<T extends Pick<Agent, 'active' | 'defaultMode' | 'objetivo'>>(
  agentes: T[],
): T | null {
  return agentes.find((a) => a.active && a.defaultMode !== 'off' && atiendeClientes(a)) ?? null;
}

/** ¿Este asistente le habla al cliente del negocio? Sin objetivo, sí: es
 *  como funcionaban todos antes de que el eje existiera. */
export function atiendeClientes(agent: Pick<Agent, 'objetivo'>): boolean {
  if (!agent.objetivo) return true;
  const d = DEFINICIONES[agent.objetivo];
  return d ? d.destinatario === 'cliente' : true;
}

/**
 * El contexto con el resumen rodante al día — palanca de costo nº 1 (§40):
 * si quedó cola sin resumir, se comprime ANTES de generar; el hilo completo
 * jamás viaja al modelo. Lo comparten sugerir (#48) y responder (#49).
 */
export async function refreshedContext(
  client: PoolClient,
  input: {
    tenantId: string;
    conversationId: string;
    requestId?: string;
    activeModules?: readonly string[];
  },
  agent: Agent,
  modelPortFactory: ModelPortFactory,
): Promise<Awaited<ReturnType<typeof getContext>>> {
  let ctx = await getContext(client, input.tenantId, input.conversationId);
  if (ctx.unsummarized > 0) {
    const minSeq = ctx.lastMessages[0]?.seq ?? 0;
    const viejos = await client.query(
      `SELECT direction, body FROM messages
        WHERE tenant_id = $1 AND conversation_id = $2
          AND seq < $3 AND seq > COALESCE($4, 0)
        ORDER BY seq`,
      [input.tenantId, input.conversationId, minSeq, ctx.summarySeq],
    );
    const texto = viejos.rows
      .map((m) => `${m.direction === 'in' ? 'Cliente' : 'Negocio'}: ${m.body ?? '[adjunto]'}`)
      .join('\n');
    const resumen = await runAgentTask(
      client,
      {
        tenantId: input.tenantId,
        agent,
        task: 'resumir',
        // El resumen se arma CON el texto de la conversación, dentro del
        // prompt: la fila tiene que morir con ella (#1079).
        conversationId: input.conversationId,
        ...(input.activeModules ? { activeModules: input.activeModules } : {}),
        prompt: `Resume en 3 frases lo esencial de esta parte de la conversación (acuerdos, datos del cliente, pendientes):\n${ctx.summary ? `Resumen previo: ${ctx.summary}\n` : ''}${texto}`,
        requestId: input.requestId,
      },
      modelPortFactory,
    );
    // Un resumen cortado NO se guarda, y es el caso más sigiloso de todos:
    // `updateSummary` deja `summarySeq = minSeq - 1`, así que esos mensajes
    // quedan marcados como resumidos y no se vuelven a leer NUNCA. El
    // resumen a medias pasa a ser el único registro de esa parte de la
    // conversación, y encima se inyecta como contexto en cada llamada
    // siguiente. Se pierde información de verdad.
    //
    // Prefiero quedarme con el resumen viejo: los mensajes siguen ahí y el
    // próximo intento los resume completos.
    if (resumen.truncada) {
      console.warn(
        `[${input.requestId ?? 'sin-request'}] resumen cortado por el tope de salida en ` +
          `conversación ${input.conversationId}: se conserva el anterior y se reintenta después.`,
      );
    } else if (resumen.status === 'ok' && resumen.text) {
      await updateSummary(client, {
        tenantId: input.tenantId,
        conversationId: input.conversationId,
        summary: resumen.text.trim(),
        seq: minSeq - 1,
      });
      ctx = { ...ctx, summary: resumen.text.trim() };
    }
  }
  return ctx;
}

/**
 * La corrida del copiloto por mensaje entrante: contexto con N pequeño +
 * resumen rodante (refrescado aquí mismo cuando hay cola vieja), UNA
 * generación que devuelve sugerencia + intención + calificación +
 * "¿creo la oportunidad?" — y jamás actúa sola en assist.
 */
export async function suggestForInbound(
  client: PoolClient,
  input: {
    tenantId: string;
    conversationId: string;
    messageId?: string;
    /** Bloque de conocimiento del negocio con citas (#51), si el módulo está activo. */
    knowledge?: string | null;
    /**
     * Las fuentes detrás de ese bloque de conocimiento (#714). El worker las
     * arma con `fuentesCitadas`; sin ellas la corrida queda en «no se sabe», que
     * es la verdad cuando el módulo de conocimiento está apagado.
     */
    fuentes?: Array<{ id: string; nombre: string }>;
    requestId?: string;
    /**
     * Las herramientas de lectura que el modelo puede pedir (#240). Las arma
     * el worker con `herramientasExpuestas`, que ya lleva adentro el permiso
     * de la persona y el rastro. Si no vienen, el copiloto sugiere con lo
     * que tiene, como hasta ahora.
     */
    tools?: HerramientaExpuesta[];
    /** Módulos activos: el objetivo del agente se resuelve contra ellos (#315). */
    activeModules?: readonly string[];
  },
  modelPortFactory: ModelPortFactory = aiSdkModelPort,
): Promise<Suggestion | null> {
  const agent = await activeAgent(client, input.tenantId);
  if (!agent) return null;

  const fijo = (agent.limits as { saludo?: unknown }).saludo;
  const saludo = await saludoQueToca(client, {
    tenantId: input.tenantId,
    conversationId: input.conversationId,
    saludo: typeof fijo === 'string' && fijo.trim() !== '' ? fijo.trim() : null,
  });
  if (saludo) return guardarSaludoPropuesto(client, { ...input, agent, saludo });

  const ctx = await refreshedContext(client, input, agent, modelPortFactory);
  const propuestas = await propuestasSinEnviar(client, input.tenantId, input.conversationId);

  const contexto = [
    // La misma ancla temporal del modo autónomo (#1049): una acción de
    // agenda sin saber qué día es no puede dar fechas ISO.
    `Hoy es ${fechaDeHoy(new Date())}.`,
    `Cliente: ${ctx.contact.name ?? 'sin nombre'}${ctx.contact.phone ? ` (${ctx.contact.phone})` : ''}.`,
    ctx.summary ? `Resumen de lo anterior: ${ctx.summary}` : null,
    input.knowledge ?? null,
    'Últimos mensajes:',
    /**
     * Intercaladas y no en un bloque al final (#1204): si las propuestas van
     * todas juntas después, el modelo no puede saber qué vino antes de qué.
     *
     * Y marcadas como PROPUESTO y no como enviado: son cosas distintas. Si lo
     * lee como enviado, puede dar por hecho que el cliente ya lo vio y
     * referirse a algo que nunca recibió.
     */
    ...ctx.lastMessages.flatMap((m) => {
      const linea = `${m.direction === 'in' ? 'Cliente' : 'Negocio'}: ${m.body ?? '[adjunto]'}`;
      const propuesta = propuestas.porMensaje.get(m.id);
      return propuesta ? [linea, `Propuesto por ti, SIN ENVIAR todavía: ${propuesta}`] : [linea];
    }),
    ...propuestas.sueltas.map((t) => `Propuesto por ti, SIN ENVIAR todavía: ${t}`),
  ]
    .filter(Boolean)
    .join('\n');

  // El intento se abre acá: el agente está trabajando esta conversación con
  // un objetivo (#319). Idempotente — lo que importa es cuándo EMPEZÓ.
  if (agent.objetivo) {
    await abrirIntento(client, {
      tenantId: input.tenantId,
      conversationId: input.conversationId,
      contactId: ctx.contact.id,
      agentId: agent.id,
      objetivo: agent.objetivo,
      objetivoDetalle: agent.objetivoDetalle,
    });
  }

  const res = await runAgentTask(
    client,
    {
      tenantId: input.tenantId,
      agent,
      task: 'sugerir',
      context: contexto,
      conversationId: input.conversationId,
      // El formato más el catálogo de lo proponible (#1020): sin la lista, el
      // modelo tenía que adivinar los nombres y el filtro se comía casi todo.
      prompt: [FORMATO_SUGERENCIA, accionesParaElPrompt(input.activeModules)]
        .filter(Boolean)
        .join('\n\n'),
      requestId: input.requestId,
      ...(input.activeModules ? { activeModules: input.activeModules } : {}),
      ...(input.tools?.length ? { tools: input.tools } : {}),
      // `...(x ? {} : {})` y no `fuentes: input.fuentes` (#714): con
      // `exactOptionalPropertyTypes` pasar `undefined` explícito no es lo mismo
      // que no pasar la propiedad, y acá esa diferencia es justo la que
      // distingue «no se sabe» de «no se apoyó en nada».
      ...(input.fuentes ? { fuentes: input.fuentes } : {}),
    },
    modelPortFactory,
  );
  if (res.status === 'failed' || !res.text) return null;
  // La respuesta vino cortada por el tope de salida: no hay sugerencia que
  // mostrar. Mejor que la bandeja no ofrezca nada a que ofrezca media frase
  // —o JSON crudo— para mandarle a un cliente.
  if (res.truncada) {
    console.warn(
      `[${input.requestId ?? 'sin-request'}] sugerencia descartada: el modelo ` +
        'se quedó sin espacio de salida. Subir maxOutputTokens o acortar el contexto.',
    );
    return null;
  }

  const payload = parseSuggestion(res.text);
  if (!payload.sugerencia.trim()) return null;
  const fila = await client.query(
    `INSERT INTO suggestions
       (tenant_id, agent_id, conversation_id, message_id, execution_id, text,
        confidence, intent, lead_score, suggest_deal, accion)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [
      input.tenantId,
      agent.id,
      input.conversationId,
      input.messageId ?? null,
      res.executionId,
      payload.sugerencia,
      payload.confianza,
      payload.intencion,
      payload.calificacion,
      payload.crearOportunidad,
      accionQueSePuedeProponer(payload.accion),
    ],
  );
  await publishEvent(client, {
    name: 'agent.suggested',
    tenantId: input.tenantId,
    payload: {
      suggestionId: fila.rows[0].id,
      conversationId: input.conversationId,
      confidence: payload.confianza,
      suggestDeal: payload.crearOportunidad,
    },
    actor: 'system',
    requestId: input.requestId,
  });
  return rowToSuggestion(fila.rows[0]);
}

/** El saludo fijo como sugerencia (#1452): en «te propone», hasta lo que escribió
 *  el propio negocio espera su visto bueno. Sin confianza: no la calculó nadie. */
async function guardarSaludoPropuesto(
  client: PoolClient,
  input: { tenantId: string; conversationId: string; messageId?: string; requestId?: string; agent: Agent; saludo: string },
): Promise<Suggestion> {
  const fila = await client.query(
    `INSERT INTO suggestions (tenant_id, agent_id, conversation_id, message_id, text, suggest_deal)
     VALUES ($1,$2,$3,$4,$5,false) RETURNING *`,
    [input.tenantId, input.agent.id, input.conversationId, input.messageId ?? null, input.saludo],
  );
  await publishEvent(client, {
    name: 'agent.suggested',
    tenantId: input.tenantId,
    payload: {
      suggestionId: fila.rows[0].id,
      conversationId: input.conversationId,
      confidence: null,
      suggestDeal: false,
    },
    actor: 'system',
    requestId: input.requestId,
  });
  return rowToSuggestion(fila.rows[0]);
}

/** La sugerencia vigente de la conversación (pendiente y sin expirar). */
/**
 * Lo que el agente ya PROPUSO en esta conversación y no se envió (#1204).
 *
 * Reproducido de punta a punta el 02-11: en modo `assist` las sugerencias
 * quedan en `pending`, así que no son mensajes y no aparecían en
 * `ctx.lastMessages`. El agente veía solo líneas de `Cliente:` —ninguna de
 * `Negocio:`— y concluía, con razón, que nunca había saludado. Resultado: se
 * presentaba de nuevo en cada turno y repreguntaba lo que el cliente acababa
 * de contestar.
 *
 * Agregar instrucciones al prompt no lo arreglaba: el prompt YA decía «si ya
 * saludaste no repitas quién eres». El dato no estaba.
 *
 * Las `sent` se excluyen porque ya están entre los mensajes: incluirlas sería
 * contar la misma cosa dos veces y hacerle creer al modelo que dijo todo dos
 * veces.
 */
export async function propuestasSinEnviar(
  client: PoolClient,
  tenantId: string,
  conversationId: string,
): Promise<{ porMensaje: Map<string, string>; sueltas: string[] }> {
  const r = await client.query<{ message_id: string | null; text: string }>(
    `SELECT message_id, text FROM suggestions
      WHERE tenant_id = $1 AND conversation_id = $2 AND status <> 'sent'
      ORDER BY created_at`,
    [tenantId, conversationId],
  );
  const porMensaje = new Map<string, string>();
  // `message_id` es opcional en la tabla: una propuesta sin mensaje asociado no
  // se puede anclar, y dejarla afuera la perdería EN SILENCIO — que es el
  // defecto que este arreglo persigue. Van al final, que es donde caen por
  // orden de creación.
  const sueltas: string[] = [];
  for (const f of r.rows) {
    if (!f.text) continue;
    if (f.message_id) porMensaje.set(f.message_id, f.text);
    else sueltas.push(f.text);
  }
  return { porMensaje, sueltas };
}

export async function pendingSuggestion(
  client: PoolClient,
  tenantId: string,
  conversationId: string,
): Promise<Suggestion | null> {
  await client.query(
    `UPDATE suggestions SET status = 'expired', updated_at = now()
      WHERE tenant_id = $1 AND conversation_id = $2 AND status = 'pending' AND expires_at < now()`,
    [tenantId, conversationId],
  );
  // Con la corrida al lado: en qué se apoyó (#717).
  //
  // El dato ya estaba —`suggestions.execution_id` apunta a la corrida y la
  // corrida guarda `tools_called` desde #699— y no llegaba a la pantalla. Una
  // sugerencia respaldada por el conocimiento del negocio y una dicha de
  // memoria se veían idénticas, y quien aprieta «Enviar» es quien se hace
  // responsable de lo que sale.
  //
  // LEFT JOIN y no JOIN: una sugerencia sin corrida registrada sigue
  // mostrándose. Perder la sugerencia por no poder decir en qué se apoyó sería
  // peor que no decirlo.
  const r = await client.query(
    `SELECT s.*, e.tools_called, e.sources_used
       FROM suggestions s
       LEFT JOIN agent_executions e
              ON e.id = s.execution_id AND e.tenant_id = s.tenant_id
      WHERE s.tenant_id = $1 AND s.conversation_id = $2 AND s.status = 'pending'
      ORDER BY s.created_at DESC LIMIT 1`,
    [tenantId, conversationId],
  );
  return r.rowCount === 0 ? null : rowToSuggestion(r.rows[0]);
}

export async function resolveSuggestion(
  client: PoolClient,
  input: { tenantId: string; suggestionId: string; status: 'sent' | 'dismissed' },
): Promise<Suggestion> {
  const r = await client.query(
    `UPDATE suggestions SET status = $3, updated_at = now()
      WHERE tenant_id = $1 AND id = $2 AND status = 'pending' RETURNING *`,
    [input.tenantId, input.suggestionId, input.status],
  );
  if (r.rowCount === 0) throw new Error('Esa sugerencia ya no está vigente.');
  return rowToSuggestion(r.rows[0]);
}

/** 👍/👎 con motivo opcional: el dataset de evaluación (#53) come de aquí. */
export async function feedbackSuggestion(
  client: PoolClient,
  input: { tenantId: string; suggestionId: string; feedback: 'up' | 'down'; reason?: string },
): Promise<void> {
  const r = await client.query(
    `UPDATE suggestions SET feedback = $3, feedback_reason = $4, updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [input.tenantId, input.suggestionId, input.feedback, input.reason ?? null],
  );
  if (r.rowCount === 0) throw new Error('No encontramos esa sugerencia.');
}

/** El análisis para la ficha (#48): última lectura de la IA + acciones. */
export async function conversationAnalysis(
  client: PoolClient,
  tenantId: string,
  conversationId: string,
): Promise<{
  summary: string | null;
  intent: string | null;
  leadScore: string | null;
  suggestDeal: boolean;
  acciones: Array<{ at: Date; que: string; estado: string; feedback: string | null }>;
}> {
  const conv = await client.query(
    'SELECT summary FROM conversations WHERE tenant_id = $1 AND id = $2',
    [tenantId, conversationId],
  );
  const ultimas = await client.query(
    `SELECT text, intent, lead_score, suggest_deal, status, feedback, created_at
       FROM suggestions WHERE tenant_id = $1 AND conversation_id = $2
      ORDER BY created_at DESC LIMIT 10`,
    [tenantId, conversationId],
  );
  const ultima = ultimas.rows[0];
  return {
    summary: conv.rows[0]?.summary ?? null,
    intent: ultima?.intent ?? null,
    leadScore: ultima?.lead_score ?? null,
    suggestDeal: ultima?.suggest_deal ?? false,
    acciones: ultimas.rows.map((s) => ({
      at: s.created_at,
      que: `Sugirió: "${String(s.text).slice(0, 80)}"`,
      estado: s.status,
      feedback: s.feedback ?? null,
    })),
  };
}

/**
 * Transcribe un audio entrante (#48): la transcripción queda como texto
 * BUSCABLE en el mensaje y entra sola al contexto del copiloto. Registra
 * su Execution (task transcribir) para cuota y costo.
 */
export async function transcribeInboundAudio(
  client: PoolClient,
  input: {
    tenantId: string;
    messageId: string;
    bytes: Uint8Array;
    contentType: string;
    requestId?: string;
  },
  transcriber?: TranscribePort,
): Promise<string | null> {
  const inicio = Date.now();
  try {
    // El proveedor por TAREA, como el resto (#864): antes esto iba fijo a
    // Google aunque la plataforma moviera todo lo demás. `iaSettings` ya
    // filtra con `proveedorPermitidoParaTarea`, así que acá nunca llega un
    // proveedor que no sepa transcribir.
    if (!transcriber) {
      const settings = iaSettings(
        await getTenantSettings(client, input.tenantId),
        providerAvailable,
        estaCastigado,
        await semillaCacheada(client),
      );
      const porTarea = settings.tasks.transcribir ?? DEFAULT_TASK_MODELS.transcribir;
      transcriber = transcriberPara(porTarea.provider, porTarea.model);
    }
    const texto = await transcriber.transcribe({ bytes: input.bytes, contentType: input.contentType });
    if (!texto) return null;
    await updateTranscription(client, {
      tenantId: input.tenantId,
      messageId: input.messageId,
      transcription: texto,
    });
    await client.query(
      `INSERT INTO agent_executions
         (tenant_id, task, provider, model, input, output, latency_ms, trace_id, explanation)
       VALUES ($1,'transcribir',$2,$3,$4,$5,$6,$7,$8)`,
      [
        input.tenantId,
        // Quién transcribió DE VERDAD. Estaba escrito a mano como
        // google/gemini-flash-latest: con el proveedor por tarea
        // configurable, esa fila podía atribuirle el costo a un modelo que
        // no corrió, y "costos visibles sin margen escondido" es una
        // promesa del producto.
        transcriber.proveedor,
        transcriber.modelo,
        JSON.stringify({ messageId: input.messageId, contentType: input.contentType }),
        JSON.stringify({ chars: texto.length }),
        Date.now() - inicio,
        input.requestId ?? null,
        'Transcribió un audio entrante; el texto quedó buscable en el mensaje.',
      ],
    );
    return texto;
  } catch {
    return null; // un audio sin transcribir no frena nada
  }
}
