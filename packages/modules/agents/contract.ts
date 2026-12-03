// Única puerta pública del módulo agents (SPEC §26).
export const MODULE_ID = 'agents' as const;
export {
  PROVIDERS,
  TASKS,
  DEFAULT_TASK_MODELS,
  iaSettings,
  redactPII,
  estimateCostUsd,
} from './domain/config';
export type { Provider, AgentTask, TaskModel, IaSettings } from './domain/config';
export {
  createAgent,
  updateAgent,
  listAgents,
  listArchivedAgents,
  getAgent,
  MODOS_DEL_ASISTENTE,
} from './application/agents';
export type { Agent, AgentInput, ModoDelAsistente } from './application/agents';
export { runAgentTask, listExecutions, allowedToolsFor } from './application/runtime';
export {
  abrirIntento,
  marcarLogrado,
  marcarLogradoPorElAgente,
  marcarPerdido,
  tasaDeObjetivo,
  // El respaldo de la tasa (#701): qué evento la logró, cuánto tardó, y lo que
  // llegó fuera de la ventana de atribución.
  intentosLogrados,
  casiLogrados,
  objetivoConsumers,
  eventosDeExito,
  VENTANA_ATRIBUCION_DIAS,
} from './application/objetivo-medido';
export type { TasaDeObjetivo } from './application/objetivo-medido';
/*
 * Solo lo que se usa desde FUERA del módulo (#664): los cuatro que llama el
 * controlador y la purga que corre el worker. `tituloDesdeElPrimerTurno` y
 * `DIAS_DE_RETENCION` son internos — un contrato que expone lo que nadie
 * abre deja de ser una decisión.
 */
export {
  listarHilos,
  leerHilo,
  guardarHilo,
  borrarHilo,
  purgarHilosViejos,
} from './application/hilos-del-agente';
export type { Hilo, HiloResumen } from './application/hilos-del-agente';
export { OBJETIVOS, DEFINICIONES, esObjetivo, resolverObjetivo, componerPrompt } from './domain/objetivo';
// Qué le podemos mandar a un proveedor sin garantías de datos (ADR-0023).
export { vaRedactadoAlProveedor, proveedorPermitidoParaTarea } from './domain/config';
export type { Objetivo, DefinicionObjetivo, ObjetivoResuelto } from './domain/objetivo';
export type { RunInput, RunResult } from './application/runtime';
export { aiSdkModelPort, providerAvailable } from './application/models';
export type { ModelPort, ModelPortFactory, GenerateArgs, GenerateResult } from './application/models';
export { getVersionedPrompt, traceGeneration, langfuse, resetLangfuse } from './application/langfuse';
export {
  getQuota,
  afterExecutionQuota,
  isAutonomousPaused,
  costPerDay,
  costThisCycle,
} from './application/quota';
export type { QuotaState } from './application/quota';
export {
  suggestForInbound,
  pendingSuggestion,
  resolveSuggestion,
  feedbackSuggestion,
  conversationAnalysis,
  activeAgent,
  atiendeClientes,
  quienAtiende,
  transcribeInboundAudio,
} from './application/copilot';
export type { Suggestion } from './application/copilot';
export { elegirQuienAtiende, NoAtiendeClientes } from './application/quien-atiende';
export {
  LARGO_DEL_NOMBRE,
  leerVersion,
  listarVersiones,
  nombrarVersionDeHoy,
  volverAVersion,
} from './application/versiones';
export { esperaParaTerminar } from './domain/turnos-de-la-persona';
export { archivarAsistente, restaurarAsistente } from './application/archivar-asistente';
export { parseSuggestion, FORMATO_SUGERENCIA } from './domain/parser';
export type { AccionPropuesta } from './domain/parser';
export { aplicarAccionDeLaSugerencia } from './application/acciones-que-se-proponen';
export type { SuggestionPayload } from './domain/parser';
export { aiSdkTranscriber } from './application/models';
export type { TranscribePort } from './application/models';
export {
  conversationMode,
  setConversationMode,
  pausarAutonomoPorEscritura,
  restaurarPausasVencidas,
  type PausaPorEscritura,
  effectiveMode,
  inAutonomousHours,
  guardrailLimits,
  escalate,
  autoRespondForInbound,
  laIaLaEstaAtendiendo,
} from './application/autonomous';
export { leTocaFirma, firmaDelAgente } from './application/autonomous';
export type { ConversationMode, AutonomousOutcome } from './application/autonomous';
export { detectEscalation, parseAutonomous, formatoAutonomo } from './domain/escalation';
// `configDelPulso` y `FORMATO_RETOMAR` NO salen: los usa `pulso.ts` por
// dentro y sus pruebas por su ruta interna. Un contrato que expone lo que
// nadie abre deja de ser una decisión (#664).
export { tocaPulso, agenteConPulso, textoParaRetomar, negociosDelPulso } from './application/pulso';
export type { PulsoConfig, MotivoDelPulso } from './application/pulso';
// Aprender de los chats del negocio (#1406, ADR-0039). El dominio es la
// ÚNICA puerta de lo que sale hacia el proveedor; el caso de uso lo llama por
// el mismo camino de IA de siempre, y el job de workers solo mapea lo que
// trae el canal.
export {
  MAX_CHATS,
  MAX_MENSAJES_POR_CHAT,
} from './domain/aprender-de-chats';
export type { ChatParaAprender, MensajeDeChat, LoAprendido } from './domain/aprender-de-chats';
export { aprenderDeLosChats } from './application/aprender';
export type { ResultadoDelAprendizaje } from './application/aprender';
// `gatillosDeLimits` NO sale: lo lee `guardrailLimits` por dentro y su tipo es
// lo único que un consumidor necesita nombrar (#664).
export type { EscalationReason, AutonomousPayload, GatillosDelNegocio } from './domain/escalation';
export {
  snapshotConfig,
  proposeConfiguration,
  agenteQueConfigura,
  getProposal,
  pendingProposal,
  applyProposal,
  dismissProposal,
} from './application/configurator';
export type { Proposal } from './application/configurator';
export {
  VERTICALS,
  VERTICAL_BASES,
  parseConfiguration,
  buildDiff,
  formatoConfiguracion,
} from './domain/configurator';
export type { Vertical, ConfigProposal, ConfigDiff, ConfigDiffItem, ConfigSnapshot } from './domain/configurator';
export {
  harvestFeedbackCases,
  listEvalCases,
  runEvaluation,
  listEvalRuns,
  latestScoreFor,
  evalGate,
} from './application/evaluation';
export type { EvalRun } from './application/evaluation';
export { formatoJuez, parseJudge } from './domain/judge';
export type { JudgeScores, EvalCase } from './domain/judge';
export {
  ejecutarHerramienta,
  HERRAMIENTAS_DE_LECTURA,
  HERRAMIENTAS_QUE_ESCRIBEN,
  HERRAMIENTAS_QUE_ESCRIBEN_HABILITADAS,
  HERRAMIENTAS_PENDIENTES,
} from './application/herramientas';
export type { ResultadoHerramienta, DepsHerramientas } from './application/herramientas';
export { herramientasExpuestas, ESQUEMAS } from './application/herramientas-expuestas';
export type { HerramientaExpuesta } from './application/models';
// Por qué NO contestó el proveedor, con nombre y con qué hacer (#402).
// El Agente General (#493, ADR-0025): configura el producto conversando.
export {
  conversarConElAgenteGeneral,
  aplicarPropuesta,
  modeloDelAgenteGeneral,
  repartirArgumentos,
  nombreDePantalla,
  PANTALLAS,
} from './application/agente-general';
export type {
  RespuestaDelAgente,
  PasoDelAgente,
  PropuestaDelAgente,
  DepsDelAgenteGeneral,
  DiagnosticoDelNegocio,
  LoQueFalta,
} from './application/agente-general';
// Nada de `application/vistas` sale por acá. El contract es un BARRIL: quien
// lo importa se lleva runtime, proveedores y pg. La web necesita el catálogo y
// su revalidación —que solo dependen de @json-render/core y zod— y los pide
// por la entrada `./vistas` del package.json, que apunta a la hoja limpia
// (#1380).

// El catálogo de herramientas del Agente General (#492, ADR-0025). La
// mitad generada del código, la mitad curada por una persona.
export { CATALOGO, herramientasPara, nombreDeHerramienta, tratoDe } from './application/catalogo';
export type { Herramienta, TratoDeLaHerramienta } from './application/catalogo';
export { NO_SON_HERRAMIENTA, SIN_CONFIRMACION } from './application/catalogo-curado';

export { motivoDelProveedor } from './application/motivo-del-proveedor';
/**
 * Probar la IA de verdad (#869). Sale por el contrato porque el controlador la
 * llama: es la única forma de preguntarle al producto si la IA FUNCIONA, en vez
 * de si está configurada.
 */
export { probarLaIa } from './application/probar-la-ia';
/**
 * Las sugerencias de arranque que ESTE actor puede ejecutar (#584). Sale por
 * el contrato porque la llama el controlador: el filtro es el mismo que el
 * agente usa para sus herramientas, así que no hay sugerencia que falle.
 */
export { sugerenciasPara } from './application/catalogo';
// De quién fue el error (#684) NO se exporta. La marca la pone el puerto del
// modelo y la leen el runtime y el traductor del fallo, los dos DENTRO de este
// módulo. Las publiqué en el contrato por costumbre y el trinquete de #664 las
// cazó al día siguiente: un contrato que expone lo que nadie abre deja de ser
// una decisión. Si algún día otro módulo necesita preguntar de quién fue un
// error, se agrega entonces y con su consumidor.
export type { QuienFallo } from './application/motivo-del-proveedor';
export type { MotivoDelProveedor, DiagnosticoDelProveedor } from './application/motivo-del-proveedor';
export type { ResultadoDeLaPrueba } from './application/probar-la-ia';
// Por qué esta conversación no tiene sugerencia (#436).
export { porQueNoHaySugerencia, describirSinSugerencia } from './application/por-que-no-sugirio';
export type { SinSugerencia, CodigoSinSugerencia } from './application/por-que-no-sugirio';

// Por qué la IA no hace nada (#614): el mismo diagnóstico que tiene el canal.
export { diagnosticarLaIa } from './application/diagnostico-ia';
export type { DiagnosticoDeLaIa, PasoDeLaIa } from './application/diagnostico-ia';
// Quién puso la conversación en autónomo (#697): `set_by` se escribía y la
// bandeja mostraba solo el modo.
export { modoConQuienLoPuso } from './application/autonomous';
export type { ModoDeLaConversacion } from './application/autonomous';

// El defecto de IA de la PLATAFORMA, fuera del código (#858). El panel del
// SuperAdmin lo lee y lo cambia; el rastro lo escribe quien llama, porque
// `platform_audit` es de otro módulo.
// Solo lo que se consume DESDE AFUERA: `semillaEfectiva`, `semillaCacheada` y
// `olvidarLaSemilla` las usan el propio módulo y sus pruebas, que importan del
// archivo. Exportar de más por si acaso es lo que la guarda de la puerta
// pública (#664) viene a impedir: un contrato dice qué promete el módulo, y
// una promesa que nadie usa igual hay que sostenerla.
export {
  defectosDeLaPlataforma,
  fijarDefectoDeLaTarea,
  // La usa el controlador de ajustes para decirle al negocio con qué se está
  // atendiendo: sin el defecto de la base, mostraría el del código y mentiría
  // justo donde el cliente va a mirar.
  semillaCacheada,
  PROVEEDORES_QUE_PUEDEN_SER_DEFECTO,
  ProveedorSinFilaDeCompliance,
  TareaQueElProveedorNoAtiende,
} from './application/defecto-de-la-plataforma';
export type { DefectoDeLaTarea } from './application/defecto-de-la-plataforma';

// Supresión legal coordinada por CRM en una única transacción (#903).
export { suprimirDatosDelTitular } from './application/titular';

// Qué puede hacer el asistente, dicho para el dueño (#1285).
export {
  CATALOGO_PARA_EL_DUENO,
  sirveParaEseAsistente,
} from './domain/catalogo-para-el-dueno';
export type { HerramientaParaElDueno } from './domain/catalogo-para-el-dueno';
