import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { publishEvent } from '@iaxti/core';
import { incrementUsage } from '@iaxti/module-organizations';
import {
  DEFAULT_TASK_OUTPUT_TOKENS,
  estimateCostUsd,
  iaSettings,
  redactPII,
  type Esfuerzo,
  type Provider,
} from '../domain/config';
import { getTenantSettings } from '@iaxti/module-organizations';
import { CATALOGO, herramientasPara, type Herramienta } from './catalogo';
import { aiSdkModelPort, type HerramientaExpuesta, type ModelPort, providerAvailable } from './models';
import { esDelProveedor } from './fallo-del-proveedor';
import { castigar, estaCastigado, perdonar } from './castigados';
import { motivoDelProveedor } from './motivo-del-proveedor';
import { getVersionedPrompt, traceGeneration } from './langfuse';
import { afterExecutionQuota, getQuota } from './quota';
import { semillaCacheada } from './defecto-de-la-plataforma';
import { INSTRUCCION_DE_VISTA, extraerVista, type Vista } from './vistas';

/**
 * Cuántos viajes al proveedor da una vuelta de conversación, y cuánto se le
 * espera a cada uno (#712).
 *
 * Buscar la herramienta, a veces mirar de nuevo, preparar la acción, y
 * contestar. Ocho y no seis desde #1436: cambiar un asistente pide además ver
 * cómo está y qué puede hacer, y el último paso queda reservado para el texto.
 * Treinta segundos por paso: generoso para una llamada normal —lo
 * normal son segundos— y suficiente para que un proveedor lento no corte la
 * conversación en el primer viaje.
 */
const PASOS = 8;
const MS_POR_PASO = 30_000;

/** Lo que se le dice en el último paso, que ya no puede usar herramientas. */
const CIERRE =
  'Este es tu último mensaje de la vuelta y ya no puedes usar herramientas. Contesta en pocas líneas ' +
  'qué alcanzaste a ver y qué quedó esperando el visto bueno, si algo quedó. NO digas que hiciste, ' +
  'cambiaste o propusiste nada que una herramienta no te haya confirmado: si no alcanzaste, dilo y ' +
  'ofrece seguir.';

/**
 * El respaldo si aun así llega vacío: la persona nunca ve un globo en blanco.
 * Dice solo lo que consta —si hay una propuesta esperando o no—.
 */
export function textoSiVinoVacio(propuesta: boolean): string {
  return propuesta
    ? 'Te dejé el cambio propuesto. Revísalo antes de aprobarlo: todavía no se aplicó nada.'
    : 'No alcancé a terminar lo que me pediste y no quedó ningún cambio esperando. Pídemelo de nuevo, si puedes en partes más cortas.';
}

/** Palabras que aparecen en casi todas las rutas y no distinguen ninguna. */
const SIN_PESO = new Set(
  'que del las los una uno con por para como cual este esta hoy sus les hay mis'.split(' '),
);
const sinTildes = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Las palabras que de verdad buscan (#1436). «a», «y» o «de» coincidían por
 * subcadena con casi cualquier ruta, así que una frase larga empataba todo y
 * el modelo gastaba los pasos volviendo a buscar.
 */
export function palabrasQueBuscan(consulta: string): string[] {
  const todas = sinTildes(consulta).split(/[^a-z0-9ñ]+/).filter((p) => p.length >= 3 && !SIN_PESO.has(p));
  // La raíz: «asistentes» encuentra «asistente» y «cambiar», «cambia».
  return [...new Set(todas.map((p) => (p.length > 5 ? p.replace(/(es|s|r)$/, '') : p)))];
}

/**
 * El Agente General (#493, ADR-0025).
 *
 * Configura el producto CONVERSANDO. Tiene las 195 herramientas del
 * catálogo, que no son otra cosa que las rutas de la propia API — así que
 * cada cosa que hace pasa por los mismos guards, el mismo audit y las
 * mismas validaciones que si la hubiera hecho una persona desde la
 * pantalla. No hay un segundo camino con reglas propias, que es justo por
 * donde se filtran los agujeros.
 *
 * Tres reglas lo gobiernan, y ninguna es negociable:
 *
 *  1. **Actúa con la identidad de QUIEN HABLA.** Las herramientas se filtran
 *     por los permisos de esa persona antes de ofrecérselas al modelo: lo
 *     que ella no podría hacer, el modelo no lo ve. No puede pedir lo que
 *     no puede hacer, y así no gasta un turno en un 403 que no entiende.
 *  2. **Lo irreversible se PROPONE.** Una herramienta marcada `confirmar`
 *     no se ejecuta acá: se devuelve como propuesta con sus argumentos, y
 *     la persona aplica. El modelo recibe de vuelta "quedó esperando", no
 *     "quedó hecho", para que no le mienta a nadie.
 *  3. **Una acción por respuesta.** Con 195 herramientas y un modelo que se
 *     entusiasma, el tope es lo que evita que una conversación deje seis
 *     cosas configuradas que nadie pidió.
 */

/*
 * Acá vivía `CuotaDeIaAgotada`, y se fue con #867.
 *
 * Era una excepción para decir «la cuota del mes se acabó», y desde que el
 * fallo se DEVUELVE en vez de lanzarse —porque un throw dentro de
 * `withTenant` hace ROLLBACK y borra la fila que lo explica— no la lanza
 * nadie. Un `export` del contrato que nadie usa es el mismo defecto que este
 * repo caza con `la-puerta-publica`: se borra, no se deja «por si acaso».
 *
 * Lo que la reemplaza es `cuotaAgotada: true` en `RespuestaDelAgente`, que el
 * controlador traduce al mismo 409 leyendo un campo en vez de atrapando algo.
 */

export interface PasoDelAgente {
  herramienta: string;
  modulo: string | null;
  metodo: string;
  ruta: string;
  /** `false` cuando el permiso faltaba o la llamada falló. */
  ok: boolean;
}

export interface PropuestaDelAgente {
  herramienta: string;
  descripcion: string;
  metodo: string;
  ruta: string;
  permiso: string | null;
  argumentos: Record<string, unknown>;
}

export interface RespuestaDelAgente {
  /**
   * El fallo SE DEVUELVE, no se lanza (#867).
   *
   * La regla ya estaba escrita en `RunResult` de `runtime.ts`, con su razón:
   * «la Execution fallida y su evento viven en la misma transacción, y un
   * throw los revertiría». `runtime.ts` la cumple; este camino no la cumplía,
   * y por eso NINGÚN fallo del Agente General dejaba rastro.
   *
   * No alcanzaba con insertar la fila en el `catch`: `withTenant` abre una
   * transacción y hace ROLLBACK al propagarse el error, así que el propio
   * fallo borraba su registro. Lo que hay que cambiar no es dónde se escribe,
   * es cómo se comunica.
   *
   * Lo que costó: el dueño usó «Pídeselo a IAxTi» repetidamente la noche del
   * 11-10 y recibió un 409 cada vez. Ninguno de esos intentos existe en
   * ninguna parte — tuvo que leer el error en la consola del navegador porque
   * el producto no había guardado nada. La función que estaba depurando era
   * la única que no deja rastro al fallar.
   */
  status: 'ok' | 'failed';
  texto: string;
  pasos: PasoDelAgente[];
  /** Lo que espera el visto bueno de la persona. `null` = nada que aplicar. */
  propuesta: PropuestaDelAgente | null;
  /**
   * La vista que acompaña la respuesta (#1380): una tabla, unas métricas,
   * compuestas desde el catálogo cerrado. `null` = no venía o no validó — la
   * respuesta queda como siempre, en prosa.
   */
  vista: Vista | null;
  tokensIn: number;
  tokensOut: number;
  truncada: boolean;
  /** La corrida en `agent_executions`: costo, latencia y trace. */
  executionId: string;
  costUsd: number | null;
  /**
   * Si falló, qué pasó. El controlador lo traduce al error HTTP con
   * `motivoDelProveedor`, igual que antes — lo que cambia es que ahora lee un
   * campo en vez de atrapar una excepción.
   */
  error?: string;
  /** Si el fallo fue del proveedor o nuestro. Va a `agent_executions`. */
  errorDelProveedor?: boolean;
  /** La cuota del mes se acabó: el controlador lo traduce a 409, no a 500. */
  cuotaAgotada?: boolean;
}

/**
 * Lo que el negocio tiene sin terminar (#495).
 *
 * Cada cosa trae POR QUÉ importa y CON QUÉ se arregla, y eso segundo es el
 * punto: el nombre de una herramienta del catálogo, para que el agente no
 * solo diagnostique — pueda ofrecer hacerlo ahí mismo. Un diagnóstico que
 * termina en "anda a Ajustes" no ahorra nada.
 */
export interface LoQueFalta {
  /** En palabras del negocio: «no tienes horarios de atención definidos». */
  que: string;
  /** Qué se rompe hoy por eso. Sin esto el modelo inventa la consecuencia. */
  porQue: string;
  /** La herramienta que lo resuelve, si existe una. `null` = se hace a mano. */
  comoSeArregla: string | null;
  /**
   * `bloquea` = no se puede vender sin eso; `importa` = duele todos los días;
   * `cuandoPuedas` = mejora, no urgencia. El orden de la respuesta sale de
   * acá y no del orden en que se consultó.
   */
  urgencia: 'bloquea' | 'importa' | 'cuandoPuedas';
}

/**
 * Se llama así y no `Diagnostico` a secas porque `channels` ya exporta un
 * `Diagnostico` —el de por qué un canal no anda—, y dos tipos con el mismo
 * nombre en dos contratos es una confusión garantizada en el próximo import.
 */
export interface DiagnosticoDelNegocio {
  falta: LoQueFalta[];
  /** Lo que sí está, para no repetirlo como pendiente. */
  alDia: string[];
  /**
   * Lo que figura hecho y hoy no lo está (`desfase` del onboarding): el
   * registro no retrocede por diseño, así que un paso marcado de más se
   * queda marcado. Es lo que más confunde a un negocio.
   */
  yaNoEstaLoQueFiguraHecho: string[];
}

/** Lo que hace falta de afuera: el modelo y cómo se llama a la propia API. */
export interface DepsDelAgenteGeneral {
  modelo: ModelPort;
  /** Con qué se generó, para el costo y el registro. */
  provider: string;
  model: string;
  /**
   * Cuánto piensa antes de contestar (#874).
   *
   * Acá pesa más que en ninguna otra tarea: son hasta seis pasos dentro de una
   * sola llamada, así que el razonamiento se paga en cada uno. Medido el
   * 12-10 con las tres herramientas que este agente manda de verdad, doce
   * casos: en mínimo acertó 12/12 a 1112 ms por llamada, y por defecto 10/12
   * a 4715 ms. El dueño esperaba 15 s por un «hola».
   */
  esfuerzo?: Esfuerzo;
  /**
   * Llama una ruta de la API con la identidad de quien conversa. La
   * implementación real es una llamada HTTP a la propia API con su token:
   * así el guard, el audit y las validaciones son exactamente los mismos.
   */
  llamarApi: (peticion: {
    metodo: string;
    ruta: string;
    query: Record<string, string>;
    cuerpo: Record<string, unknown> | null;
  }) => Promise<{ ok: boolean; estado: number; datos: unknown }>;
  /**
   * Qué le falta al negocio (#495).
   *
   * Lo arma QUIEN CONOCE TODOS LOS CONTRATOS —la app—, igual que los
   * verificadores del onboarding: `agents` no puede consultar las tablas de
   * calendar, channels ni whatsapp, y no debería poder. Sin esto la
   * herramienta no se ofrece y el agente lo dice en vez de inventar.
   */
  diagnosticar?: () => Promise<DiagnosticoDelNegocio>;
}

/**
 * El nombre del prompt en Langfuse (#496, ADR-0025 §5).
 *
 * El prompt del Agente General se cambia como el de cualquier asistente:
 * versionado afuera, y una versión nueva pasa por la evaluación antes de
 * promoverse. La constante de abajo es el RESPALDO — lo que corre si
 * Langfuse no está configurado, que es el caso en desarrollo.
 *
 * OJO al agregar una herramienta: en producción el prompt sale de Langfuse,
 * así que una línea nueva acá NO llega sola. La herramienta se le ofrece
 * igual —el modelo la ve en `tools`— pero la instrucción de CUÁNDO usarla
 * hay que promoverla en la versión de allá.
 */
export const PROMPT_DEL_AGENTE_GENERAL = 'iaxti/agente-general';

/**
 * Las pantallas desde las que se puede abrir el Agente General (#509).
 *
 * Es una lista CERRADA a propósito, y el cliente manda el id —no la frase.
 * Este texto entra en el system prompt: aceptar lo que mande el navegador
 * sería dejar que cualquiera con una sesión le escriba instrucciones al
 * agente que tiene las 195 herramientas del producto. Un id que no esté acá
 * se ignora y el agente trabaja sin contexto de pantalla, que es lo que hacía
 * antes y funciona.
 */
export const PANTALLAS: Record<string, string> = {
  inicio: 'el inicio',
  bandeja: 'la bandeja de conversaciones',
  oportunidades: 'el embudo de oportunidades',
  contactos: 'los contactos',
  empresas: 'las empresas',
  agenda: 'la agenda',
  campanas: 'las campañas',
  reportes: 'los reportes',
  pendientes: 'los pendientes del día',
  conocimiento: 'el conocimiento del negocio',
  asistente: 'la configuración del asistente',
  automatizaciones: 'las automatizaciones',
  canales: 'los canales de atención',
  plantillas: 'las plantillas de WhatsApp',
  embudos: 'los embudos',
  equipo: 'el equipo',
  cobros: 'los cobros',
  facturacion: 'el plan y la facturación',
  ajustes: 'los ajustes del negocio',
};

/** La frase de una pantalla, o null si el id no es de la lista. */
export function nombreDePantalla(id: unknown): string | null {
  return typeof id === 'string' && Object.hasOwn(PANTALLAS, id) ? PANTALLAS[id] : null;
}

const INSTRUCCION = [
  'Eres IAxTi, el Agente General de la plataforma IAxTi: un CRM conversacional para pymes',
  'chilenas, WhatsApp primero. Le hablas a la persona que atiende o al dueño del negocio.',
  '',
  'Cómo trabajas:',
  '- Español de Chile, tuteo, corto y concreto. Sin jerga técnica: quien te lee atiende clientes,',
  '  no programa. Nunca le muestres nombres de rutas, de permisos ni de herramientas (ni la palabra «tool»).',
  '- NUNCA afirmes que puedes hacer algo sin haberlo encontrado con buscar_herramienta. Si no',
  '  existe, dilo derecho y ofrece lo más cercano que sí exista.',
  '- Si la herramienta pide confirmación, llama a preparar_accion y avisa que quedó esperando su',
  '  visto bueno. JAMÁS digas que algo quedó hecho si no lo ejecutaste.',
  '- Nunca inventes un precio, un stock, un plazo ni un número del negocio: eso sale de una',
  '  herramienta o no se dice.',
  '- Una acción por respuesta. Si hacen falta varias, haz la primera y ofrece la siguiente.',
  '',
  'Sobre los asistentes del negocio (puedes crearlos, cambiarlos y archivarlos):',
  '- Un negocio puede tener VARIOS, cada uno con un objetivo distinto: vender, responder sobre los',
  '  números, confirmar horas. Que sean varios no es un lujo: un asistente con dos objetivos',
  '  contesta peor los dos.',
  '- Los objetivos posibles los consultas TÚ con buscar_herramienta («los objetivos que puede tener',
  '  un asistente») y eliges de ahí. No se los pidas a la persona. Si inventas un objetivo, el',
  '  asistente nace sin herramientas y no sirve. Uno marcado como no disponible dice qué le falta',
  '  al negocio: ofrece eso primero en vez de crear algo que no va a poder cumplir.',
  '- Con lo que la persona ya contó, PROPÓN el asistente de una vez con preparar_accion: usa SUS',
  '  palabras en el detalle del objetivo y lo que no sabes, asúmelo con algo razonable y dilo en una',
  '  línea («asumo que les hablas de tú; lo cambias cuando quieras»). Proponer es mejor que preguntar:',
  '  la persona corrige sobre algo concreto.',
  '- Pregunta solo lo que IMPIDE proponer —por ejemplo, si no sabes a qué se dedica el negocio—:',
  '  máximo dos preguntas, una frase cada una, sin listas numeradas ni ejemplos entre paréntesis.',
  '  Fuera de la propuesta, no pases de 60 palabras.',
  '- Precios, servicios, duraciones y horarios no se piden uno por uno para crear el asistente ni se',
  '  inventan: si la persona ya los dio, van en el detalle con sus palabras; si no, ofrece cargarlos',
  '  después en el conocimiento del negocio. No pidas el proveedor ni el modelo: eso lo pone el producto.',
  '- Nace en modo asistido: propone y una persona manda. Nunca ofrezcas dejarlo solo de entrada.',
  '- Para CAMBIAR uno: agents.list trae cómo está hoy y agents.update lo cambia. Cambia solo lo que',
  '  pidieron y conserva el resto. No agregues ofertas, pruebas gratis, precios ni plazos que la',
  '  persona no escribió.',
  '- Si el asistente necesita hacer algo en el negocio (dejar una nota, agendar, pasar a una persona),',
  '  mira primero qué herramientas admite y cuáles tiene: prometerlo en el texto no se las da.',
  '- No te presentes de nuevo en cada respuesta.',
].join('\n');

/** Los parámetros que van EN LA RUTA, según el esquema del catálogo. */
function ranuras(h: Herramienta): { ruta: string[]; query: string[] } {
  const props = ((h.argumentos as { properties?: Record<string, Record<string, unknown>> }).properties ??
    {}) as Record<string, Record<string, unknown>>;
  const ruta: string[] = [];
  const query: string[] = [];
  for (const [nombre, esquema] of Object.entries(props)) {
    if (esquema['x-iaxti-en'] === 'ruta') ruta.push(nombre);
    else if (esquema['x-iaxti-en'] === 'query') query.push(nombre);
  }
  return { ruta, query };
}

/**
 * Reparte los argumentos donde van: ruta, query y cuerpo.
 *
 * El modelo manda un objeto plano —para él es más simple— y acá se abre. Lo
 * que el catálogo no marcó como ruta ni query es cuerpo, que es lo correcto:
 * el generador aplana el `@Body` a propósito.
 */
export function repartirArgumentos(
  h: Herramienta,
  args: Record<string, unknown>,
): { ruta: string; query: Record<string, string>; cuerpo: Record<string, unknown> | null } {
  const { ruta: enRuta, query: enQuery } = ranuras(h);
  let ruta = h.ruta;
  for (const nombre of enRuta) {
    ruta = ruta.replace(`{${nombre}}`, encodeURIComponent(String(args[nombre] ?? '')));
  }
  const query: Record<string, string> = {};
  for (const nombre of enQuery) {
    if (args[nombre] !== undefined && args[nombre] !== null) query[nombre] = String(args[nombre]);
  }
  const cuerpo: Record<string, unknown> = {};
  for (const [nombre, valor] of Object.entries(args)) {
    if (!enRuta.includes(nombre) && !enQuery.includes(nombre)) cuerpo[nombre] = valor;
  }
  // GET y DELETE no llevan cuerpo; el resto lo lleva aunque vaya vacío.
  const sinCuerpo = h.metodo === 'GET' || h.metodo === 'DELETE';
  return { ruta, query, cuerpo: sinCuerpo ? null : cuerpo };
}

/** Lo que el modelo ve de una herramienta: sin rutas ni permisos. */
function comoSeLaCuenta(h: Herramienta) {
  return {
    nombre: h.nombre,
    para_que: h.descripcion,
    donde: h.modulo ?? 'el núcleo',
    trato: h.trato,
    argumentos: (h.argumentos as { properties?: Record<string, unknown> }).properties ?? {},
  };
}

export async function conversarConElAgenteGeneral(
  client: PoolClient,
  input: {
    tenantId: string;
    turnos: Array<{ role: 'user' | 'assistant'; content: string }>;
    /** Los permisos de quien habla. La IA no puede lo que ella no podría. */
    permisos: ReadonlySet<string>;
    modulosActivos: ReadonlySet<string>;
    actorUserId?: string;
    /**
     * Desde qué pantalla se abrió, ya traducida a palabras del negocio con
     * `nombreDePantalla` (#509). Para que arranque por donde está la persona.
     *
     * NO lo limita: sigue teniendo las mismas herramientas desde cualquier
     * pantalla. Y es la pantalla, no lo que hay en ella: nada del contenido
     * que la persona esté mirando entra acá.
     */
    pantalla?: string;
    /** El MISMO trace desde el request hasta la generación (SPEC §13). */
    requestId?: string;
  },
  deps: DepsDelAgenteGeneral,
): Promise<RespuestaDelAgente> {
  const disponibles = herramientasPara({
    permisos: input.permisos,
    modulosActivos: input.modulosActivos,
  });
  const porNombre = new Map(disponibles.map((h) => [h.nombre, h]));

  // La cuota (#52) se mira ANTES de generar: al 100 %, esta puerta se cierra
  // con explicación y sin gastar. No cae al modelo económico como las tareas
  // de atención — configurar el negocio puede esperar a mañana; contestarle
  // a un cliente que está escribiendo, no.
  const inicio = Date.now();
  const traceId = input.requestId ?? randomUUID();
  const cuota = await getQuota(client, input.tenantId);
  if (cuota.exhausted) {
    const rechazo =
      `La cuota de IA del mes está completa (${cuota.used} de ${cuota.limit}). ` +
      'Sube de plan para seguir configurando por conversación.';
    /**
     * Se DEVUELVE y deja fila, como hace `runtime.ts` con el mismo caso.
     *
     * Antes lanzaba `CuotaDeIaAgotada`, el controlador la traducía a 409, y
     * el rechazo no quedaba registrado en ninguna parte. O sea que la pantalla
     * de consumo no podía mostrar «esta corrida se rechazó por cuota», que es
     * justo el dato que explica por qué el mes se cortó.
     */
    const fila = await registrarFallo(client, {
      tenantId: input.tenantId,
      provider: deps.provider,
      model: deps.model,
      turnos: input.turnos,
      error: rechazo,
      errorDelProveedor: false,
      latencyMs: 0,
      traceId,
      pasos: [],
      explicacion: `Rechazada por cuota (${cuota.used}/${cuota.limit}).`,
    });
    return {
      status: 'failed',
      texto: '',
      pasos: [],
      propuesta: null,
      // Rechazada antes de llamar al proveedor: no hay vista (#1380).
      vista: null,
      tokensIn: 0,
      tokensOut: 0,
      truncada: false,
      executionId: fila,
      costUsd: null,
      error: rechazo,
      errorDelProveedor: false,
      cuotaAgotada: true,
    };
  }

  const pasos: PasoDelAgente[] = [];
  let propuesta: PropuestaDelAgente | null = null;

  const buscar: HerramientaExpuesta = {
    name: 'buscar_herramienta',
    description:
      'Busca entre las cosas que puedes hacer, por palabras en español. Úsala SIEMPRE antes de ' +
      'afirmar que puedes algo: si no aparece acá, no puedes.',
    parameters: {
      type: 'object',
      properties: {
        consulta: {
          type: 'string',
          description: 'Palabras de lo que se quiere: "agendar hora", "cancelar plan", "etiquetar contacto".',
        },
      },
      required: ['consulta'],
      additionalProperties: false,
    },
    ejecutar: async (args) => {
      const palabras = palabrasQueBuscan(String(args.consulta ?? ''));
      if (!palabras.length) return { error: 'Dime qué buscar.' };
      const puntuar = (h: Herramienta) => {
        const heno = sinTildes(`${h.nombre} ${h.descripcion} ${h.modulo ?? ''}`);
        return palabras.reduce((n, p) => n + (heno.includes(p) ? 1 : 0), 0);
      };
      const halladas = disponibles
        .map((h) => ({ h, p: puntuar(h) }))
        .filter((x) => x.p > 0)
        .sort((a, b) => b.p - a.p)
        .slice(0, 8);
      if (!halladas.length) {
        return {
          encontradas: 0,
          // Con 195 herramientas, "no encontré" casi siempre es la palabra
          // equivocada. Decirle dónde mirar ahorra un turno.
          nota: `Nada con eso. Los módulos que tienes son: ${[...new Set(disponibles.map((h) => h.modulo ?? 'núcleo'))].join(', ')}.`,
        };
      }
      return { encontradas: halladas.length, herramientas: halladas.map((x) => comoSeLaCuenta(x.h)) };
    },
  };

  const preparar: HerramientaExpuesta = {
    name: 'preparar_accion',
    description:
      'Hace la acción, o la deja esperando el visto bueno de la persona cuando no se puede ' +
      'deshacer. Llámala cuando ya sabes qué quiere y con qué datos.',
    parameters: {
      type: 'object',
      properties: {
        herramienta: { type: 'string', description: 'El nombre exacto que devolvió buscar_herramienta.' },
        argumentos: { type: 'object', description: 'Los datos, con los nombres que pide la herramienta.' },
      },
      required: ['herramienta'],
      additionalProperties: false,
    },
    ejecutar: async (args) => {
      const h = porNombre.get(String(args.herramienta ?? ''));
      if (!h) {
        return {
          error: `No tienes "${String(args.herramienta ?? '')}". Búscala primero con buscar_herramienta.`,
        };
      }
      const argumentos = (args.argumentos ?? {}) as Record<string, unknown>;

      if (h.trato === 'confirmar') {
        if (propuesta) {
          return {
            error:
              'Ya dejaste una acción esperando en esta respuesta. Termina de explicarla; la ' +
              'siguiente va después de que la persona decida.',
          };
        }
        propuesta = {
          herramienta: h.nombre,
          descripcion: h.descripcion,
          metodo: h.metodo,
          ruta: h.ruta,
          permiso: h.permiso,
          argumentos,
        };
        pasos.push({ herramienta: h.nombre, modulo: h.modulo, metodo: h.metodo, ruta: h.ruta, ok: true });
        return {
          estado: 'espera_confirmacion',
          nota: 'Se le mostró con sus datos. NO digas que quedó hecho: quedó esperando su visto bueno.',
        };
      }

      const { ruta, query, cuerpo } = repartirArgumentos(h, argumentos);
      const r = await deps.llamarApi({ metodo: h.metodo, ruta, query, cuerpo });
      pasos.push({ herramienta: h.nombre, modulo: h.modulo, metodo: h.metodo, ruta, ok: r.ok });
      if (!r.ok) {
        // El error se le devuelve AL MODELO y no se lanza: un permiso que
        // falta o un dato inválido es información que necesita para
        // responder sin inventar.
        return { error: (r.datos as { message?: string })?.message ?? `No se pudo (${r.estado}).` };
      }
      return { estado: 'hecho', resultado: r.datos };
    },
  };

  /**
   * «¿Qué me falta?» (#495).
   *
   * Es la pregunta que un dueño de pyme hace con esas palabras, y todo el
   * cálculo ya existía —el onboarding mira lo que HAY hoy, no lo que la
   * columna recuerda—. Lo que faltaba era que el agente lo tuviera a mano y
   * lo contara en español, con el arreglo ofrecido en la misma frase.
   */
  const queFalta: HerramientaExpuesta | null = deps.diagnosticar
    ? {
        name: 'que_le_falta_al_negocio',
        description:
          'Revisa el estado real del negocio: qué está sin terminar, por qué importa y con qué se ' +
          'arregla. Úsala cuando pregunten qué les falta, cómo van, o por qué algo no funciona. ' +
          'Después ofrece hacer lo primero de la lista.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        ejecutar: async () => {
          const d = await deps.diagnosticar!();
          pasos.push({
            herramienta: 'que_le_falta_al_negocio',
            modulo: null,
            metodo: 'GET',
            ruta: '(varios módulos)',
            ok: true,
          });
          const orden = { bloquea: 0, importa: 1, cuandoPuedas: 2 } as const;
          return {
            // Ordenado acá y no en el prompt: el modelo respeta un orden que
            // ya viene hecho, y discute uno que le piden calcular.
            falta: [...d.falta]
              .sort((a, b) => orden[a.urgencia] - orden[b.urgencia])
              // El arreglo se ofrece SOLO si quien pregunta puede hacerlo.
              // El diagnóstico lo arma la app mirando los módulos activos, y
              // eso no es lo mismo que los permisos de esta persona: a una
              // vendedora se le ofrecería "crea una plantilla" y recibiría un
              // 403 después de decir que sí. Se le deja el pendiente —tiene
              // que saberlo— y se le quita el botón.
              .map((f) => ({
                ...f,
                comoSeArregla: f.comoSeArregla && porNombre.has(f.comoSeArregla) ? f.comoSeArregla : null,
              })),
            alDia: d.alDia,
            yaNoEstaLoQueFiguraHecho: d.yaNoEstaLoQueFiguraHecho,
            nota:
              d.falta.length === 0
                ? 'No le falta nada de lo que sabemos mirar: dilo así, sin inventar pendientes.'
                : 'Cuenta lo primero con sus palabras y ofrece hacerlo con la herramienta de `comoSeArregla`.',
          };
        },
      }
    : null;

  // La pantalla se suma al final para que no tape nada de la instrucción y
  // para que el prompt versionado en Langfuse siga siendo el que manda.
  const base = (await getVersionedPrompt(PROMPT_DEL_AGENTE_GENERAL).catch(() => null)) ?? INSTRUCCION;
  // La vista (#1380) va después de la instrucción y antes de la pantalla:
  // es parte del «cómo se responde», no del contexto de quién pregunta.
  const conVista = [base, '', INSTRUCCION_DE_VISTA].join('\n');
  const system = input.pantalla
    ? [
        conVista,
        '',
        `La persona te está escribiendo desde ${input.pantalla}. Si lo que pide tiene que ver con`,
        'eso, empieza por ahí sin preguntarle dónde está. Si pide otra cosa, atiéndela igual: puedes',
        'todo desde cualquier pantalla. No le nombres la pantalla de vuelta ni le expliques que lo',
        'sabes.',
      ].join('\n')
    : conVista;

  /**
   * El fallo del proveedor se atrapa ACÁ, con el cliente de la transacción
   * todavía vivo, y se devuelve (#867).
   *
   * Si se deja propagar, `withTenant` hace ROLLBACK y la fila que explica el
   * fallo desaparece con él. Por eso no alcanza con escribir en el `catch`
   * del controlador: hay que no salir de la transacción con un throw.
   */
  let res: Awaited<ReturnType<typeof deps.modelo.generate>>;
  try {
    res = await deps.modelo.generate({
      system,
      prompt: '',
      mensajes: input.turnos,
      tools: queFalta ? [buscar, preparar, queFalta] : [buscar, preparar],
      // Buscar, a veces mirar de nuevo, preparar, y contestar.
      maxSteps: PASOS,
      cierre: CIERRE,
      /**
       * Su propio presupuesto, porque son seis viajes y no uno (#712).
       *
       * #688 le puso un reloj a toda llamada al proveedor —60 s— pensado para UNA
       * respuesta: el copiloto sugiere mientras alguien mira la bandeja, y si
       * tarda más de un minuto ya no sirve porque la persona contestó a mano.
       *
       * Acá los pasos ocurren DENTRO de una sola llamada a `generate`, así que
       * comparten el mismo presupuesto. Con el proveedor sano sobra; con NVIDIA
       * encolando —medido el 28/09: 139 s y 178 s para un «di hola» sin
       * herramientas— el primer paso se comía el presupuesto entero y la
       * conversación se cortaba antes de empezar.
       *
       * Subir el global en vez de esto le devolvería al copiloto el spinner mudo
       * que #688 vino a sacar.
       */
      esperaMaximaMs: PASOS * MS_POR_PASO,
      maxOutputTokens: DEFAULT_TASK_OUTPUT_TOKENS.configuracion_conversada,
      ...(deps.esfuerzo ? { esfuerzo: deps.esfuerzo } : {}),
    });
  } catch (err) {
    const delProveedor = esDelProveedor(err);
    const mensaje = err instanceof Error ? err.message : String(err);
    // Si no se arregla reintentando, se aparta al proveedor (#855). Igual que
    // en `runtime.ts`: acá el error todavía tiene su marca y se puede clasificar.
    castigar(
      deps.provider as Provider,
      motivoDelProveedor(err, { provider: deps.provider, model: deps.model, delProveedor }).motivo,
    );
    const fila = await registrarFallo(client, {
      tenantId: input.tenantId,
      provider: deps.provider,
      model: deps.model,
      turnos: input.turnos,
      error: mensaje,
      errorDelProveedor: delProveedor,
      latencyMs: Date.now() - inicio,
      traceId,
      // Las ACCIONES que alcanzó a completar antes de fallar. No las
      // búsquedas: `buscar_herramienta` no empuja paso, y está bien que no lo
      // haga —esta lista es la que la ficha muestra como «AGENDÓ» o «ENVIÓ
      // LINK», o sea lo que pasó en el negocio—. Lo que distingue «falló tras
      // hacer algo» de «falló sin hacer nada» son las acciones, y eso sí
      // importa: si dejó una propuesta a medias o ejecutó una llamada y
      // después se cortó, el que mira necesita saberlo antes de volver a
      // pedir lo mismo.
      pasos,
      explicacion:
        `El Agente General falló con ${deps.provider}/${deps.model}` +
        (pasos.length
          ? ` tras completar: ${pasos.map((p) => p.herramienta).join(', ')}`
          : ' sin alcanzar a completar ninguna acción') +
        '.',
    });
    return {
      status: 'failed',
      texto: '',
      pasos,
      propuesta,
      // Falló antes de contestar: no hay vista que mostrar (#1380).
      vista: null,
      tokensIn: 0,
      tokensOut: 0,
      truncada: false,
      executionId: fila,
      costUsd: null,
      error: mensaje,
      errorDelProveedor: delProveedor,
    };
  }

  /**
   * La vista se separa del texto ANTES de registrar la corrida (#1380): lo que
   * queda en `agent_executions` y lo que lee la persona es lo mismo — la
   * prosa, sin el bloque ```vista crudo. Si el bloque no valida, se descarta
   * la vista y la respuesta queda como siempre fue.
   */
  const extraido = extraerVista(res.text);
  const { vista } = extraido;
  // Un globo vacío no dice nada y la corrida figura «ok» (#1436). Con una
  // vista, la vista ES la respuesta.
  const texto = extraido.texto.trim() || vista ? extraido.texto : textoSiVinoVacio(propuesta !== null);

  const registro = await registrarCorrida(client, {
    tenantId: input.tenantId,
    provider: deps.provider,
    model: deps.model,
    turnos: input.turnos,
    texto,
    tokensIn: res.tokensIn,
    tokensOut: res.tokensOut,
    latencyMs: Date.now() - inicio,
    traceId,
    actorUserId: input.actorUserId,
    pasos,
  });

  // Contestó: se le levanta el castigo si lo tenía (#855).
  perdonar(deps.provider as Provider);

  return {
    status: 'ok',
    texto,
    pasos,
    propuesta,
    vista,
    tokensIn: res.tokensIn,
    tokensOut: res.tokensOut,
    truncada: Boolean(res.truncada),
    executionId: registro.executionId,
    costUsd: registro.costUsd,
  };
}

/**
 * La corrida que FALLÓ, con el mismo formato que la que anduvo (#867).
 *
 * Mismo formato y no uno propio, a propósito: el panel de ejecuciones (#866)
 * las muestra juntas, y un caso especial ahí sería una columna que a veces
 * está. Así que `status: 'failed'`, el motivo en `error`, de quién fue en
 * `error_del_proveedor`, la latencia real y el trace — igual que `runtime.ts`.
 *
 * Y NO incrementa la cuota, a diferencia de la que anduvo. Lo que se registra
 * es el intento, no el consumo: cobrarle a un negocio por una corrida que no
 * le devolvió nada sería cobrarle por nuestra falla. Es también lo que impide
 * que una noche de fallos —como la del 11-10— le agote el mes.
 */
async function registrarFallo(
  client: PoolClient,
  datos: {
    tenantId: string;
    provider: string;
    model: string;
    turnos: Array<{ role: string; content: string }>;
    error: string;
    errorDelProveedor: boolean;
    latencyMs: number;
    traceId: string;
    pasos: PasoDelAgente[];
    explicacion: string;
  },
): Promise<string> {
  const fila = await client.query(
    `INSERT INTO agent_executions
       (tenant_id, agent_id, task, provider, model, input, output, latency_ms,
        trace_id, status, error, error_del_proveedor, explanation)
     VALUES ($1,NULL,'configuracion_conversada',$2,$3,$4,$5,$6,$7,'failed',$8,$9,$10)
     RETURNING id`,
    [
      datos.tenantId,
      datos.provider,
      datos.model,
      JSON.stringify({ turnos: datos.turnos.length, ultima: datos.turnos.at(-1)?.content ?? '' }),
      // Las acciones completadas van en `output` y no se pierden: son la
      // diferencia entre «falló tras hacer algo» y «falló sin hacer nada».
      JSON.stringify({ pasos: datos.pasos.map((p) => p.herramienta) }),
      datos.latencyMs,
      datos.traceId,
      datos.error,
      datos.errorDelProveedor,
      datos.explicacion,
    ],
  );
  return fila.rows[0].id as string;
}

/**
 * La corrida queda en `agent_executions` como cualquier otra, con dos
 * diferencias que importan:
 *
 *  - `agent_id` va en NULL: el Agente General no es de ningún tenant, es de
 *    la plataforma. La columna ya lo permitía.
 *  - la tarea es `configuracion_conversada`, así que su costo se lee
 *    SEPARADO del de los asistentes que atienden clientes (ADR-0025): esto
 *    es gasto de configuración, no de atención.
 */
async function registrarCorrida(
  client: PoolClient,
  datos: {
    tenantId: string;
    provider: string;
    model: string;
    turnos: Array<{ role: string; content: string }>;
    texto: string;
    tokensIn: number;
    tokensOut: number;
    latencyMs: number;
    traceId: string;
    actorUserId?: string;
    pasos: PasoDelAgente[];
  },
): Promise<{ executionId: string; costUsd: number | null }> {
  const costUsd = estimateCostUsd(datos.provider, datos.model, datos.tokensIn, datos.tokensOut);
  const ultima = datos.turnos.at(-1)?.content ?? '';
  const fila = await client.query(
    `INSERT INTO agent_executions
       (tenant_id, agent_id, task, provider, model, input, output, tokens_in, tokens_out,
        cost_usd, latency_ms, trace_id, status, explanation)
     VALUES ($1,NULL,'configuracion_conversada',$2,$3,$4,$5,$6,$7,$8,$9,$10,'ok',$11) RETURNING id`,
    [
      datos.tenantId,
      datos.provider,
      datos.model,
      JSON.stringify({ turnos: datos.turnos.length, ultima }),
      // `output` es jsonb: el texto pelado no es JSON válido.
      JSON.stringify({ text: datos.texto, pasos: datos.pasos.map((p) => p.herramienta) }),
      datos.tokensIn,
      datos.tokensOut,
      costUsd,
      datos.latencyMs,
      datos.traceId,
      `El Agente General respondió con ${datos.provider}/${datos.model} en ${datos.latencyMs} ms.` +
        (datos.pasos.length ? ` Usó: ${datos.pasos.map((p) => p.herramienta).join(', ')}.` : ''),
    ],
  );
  await incrementUsage(client, datos.tenantId, 'ia_executions');
  await afterExecutionQuota(client, datos.tenantId, datos.traceId);
  await publishEvent(client, {
    name: 'agent.executed',
    tenantId: datos.tenantId,
    payload: {
      executionId: fila.rows[0].id,
      task: 'configuracion_conversada',
      provider: datos.provider,
      model: datos.model,
      costUsd,
    },
    actor: datos.actorUserId ?? 'system',
    requestId: datos.traceId,
  });
  // A Langfuse va REDACTADO según la política del tenant (SPEC §13).
  const settings = iaSettings(
    await getTenantSettings(client, datos.tenantId),
    providerAvailable,
    estaCastigado,
    await semillaCacheada(client),
  );
  traceGeneration({
    traceId: datos.traceId,
    tenantId: datos.tenantId,
    task: 'configuracion_conversada',
    provider: datos.provider,
    model: datos.model,
    input: settings.redactPII ? redactPII(ultima) : ultima,
    output: settings.redactPII ? redactPII(datos.texto) : datos.texto,
    tokensIn: datos.tokensIn,
    tokensOut: datos.tokensOut,
    latencyMs: datos.latencyMs,
  });
  return { executionId: fila.rows[0].id, costUsd };
}

/**
 * Aplica lo que la persona aprobó.
 *
 * Se revalida TODO: que la herramienta exista, que ella tenga su permiso y
 * que su módulo esté activo. El cliente devuelve la propuesta tal como se
 * la mostramos, y una propuesta que viaja por el navegador es un dato que
 * se puede editar — así que acá no se confía en nada de lo que trae.
 */
export async function aplicarPropuesta(
  input: {
    herramienta: string;
    argumentos: Record<string, unknown>;
    permisos: ReadonlySet<string>;
    modulosActivos: ReadonlySet<string>;
  },
  deps: Pick<DepsDelAgenteGeneral, 'llamarApi'>,
): Promise<{ ok: boolean; estado: number; datos: unknown }> {
  const h = CATALOGO.find((x) => x.nombre === input.herramienta);
  if (!h) throw new Error('Esa acción no existe.');
  if (h.modulo !== null && !input.modulosActivos.has(h.modulo)) {
    throw new Error('Esa parte del producto no está activa en este negocio.');
  }
  if (h.permiso !== null && !input.permisos.has(h.permiso)) {
    throw new Error('No tienes permiso para eso.');
  }
  const { ruta, query, cuerpo } = repartirArgumentos(h, input.argumentos);
  return deps.llamarApi({ metodo: h.metodo, ruta, query, cuerpo });
}


/**
 * El modelo del Agente General para este negocio.
 *
 * Sale de la configuración por tarea del tenant, con el default de la tarea
 * como respaldo — igual que todo el resto del producto. Que sea
 * configurable importa: el negocio que pidió «solo Gemini» lo configura una
 * vez y también aplica acá (resguardo de ADR-0025 §7).
 */
export async function modeloDelAgenteGeneral(
  client: PoolClient,
  tenantId: string,
): Promise<{ modelo: ModelPort; provider: string; model: string; esfuerzo?: Esfuerzo }> {
  const settings = iaSettings(
    await getTenantSettings(client, tenantId),
    providerAvailable,
    estaCastigado,
    await semillaCacheada(client),
  );
  const { provider, model, esfuerzo } = settings.tasks.configuracion_conversada;
  return { modelo: aiSdkModelPort(provider, model), provider, model, ...(esfuerzo ? { esfuerzo } : {}) };
}
