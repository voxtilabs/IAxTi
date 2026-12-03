// Única puerta pública del módulo conversations (SPEC §26).
export const MODULE_ID = 'conversations' as const;
export { OutboundRetryError, retryOutboundDelivery } from './application/delivery';
export {
  conversacionDeTelefono,
  registrarSalienteDelCanal,
  receiveInbound,
  tipoQueSePuedeGuardar,
  receiveInboundForContact,
  sendMessage,
  updateDeliveryStatus,
  getOutboundContext,
  getContext,
  updateSummary,
  updateTranscription,
  assignConversation,
  requestHandoff,
  changeConversationState,
  getConversation,
  ventanaDelContacto,
  listMessages,
  conversacionesParaRetomar,
} from './application/conversations';
export type { ParaRetomar } from './application/conversations';
export type {
  Conversation,
  Message,
  Channel,
  MessageType,
  AuthorKind,
  InboundInput,
  InboundResult,
  SendMessageInput,
  OutboundPolicy,
} from './application/conversations';
export { listInbox, getConversationDetail, huboAlgunaConversacion } from './application/inbox';
export { autoAssignNew } from './application/assignment';
export {
  createQuickReply,
  listQuickReplies,
  deleteQuickReply,
  addInternalNote,
  listInternalNotes,
  searchConversations,
} from './application/equipo';
export type { QuickReply, InternalNote, SearchHit } from './application/equipo';
export { renderQuickReply, quickReplyVariables, extractMentions } from './domain/plantillas';
export { checkConversationAlerts } from './application/sla';
export {
  bandejaSettings,
  minutosHabilesEntre,
  enSilencio,
  msHastaFinDeSilencio,
  DEFAULT_HORARIO,
  DEFAULT_SILENCIO,
} from './domain/horario';
export type { AssignmentMode, BandejaSettings, BusinessHours, QuietHours } from './domain/horario';
export type { InboxItem, InboxFilters, ConversationDetail } from './application/inbox';
export {
  assertConversationTransition,
  assertDeliveryAdvance,
  isWithin24hWindow,
  cierreDeLaVentana,
  isWithinWindow,
  salePorProveedor,
  CANALES_POR_PROVEEDOR,
  VENTANA_HORAS,
  CONVERSATION_STATES,
} from './domain/state';
export type { ConversationState, DeliveryStatus } from './domain/state';
export { autoResolveTenant, archiveTenant, archivarUna } from './application/cierre';
export type { RunResult } from './application/cierre';
export { cierreSettings } from './domain/cierre';
export type { CierreSettings } from './domain/cierre';
export { onContactMerged } from './application/merge-consumer';
export {
  retentionCutoff,
  scheduleRetentionNotice,
  setRetentionOverride,
  retentionConsumers,
  purgeTenantRetention,
  deleteR2Keys,
  tenantsWithRetention,
} from './application/retention';
export type { RetentionCutoff, PurgeResult } from './application/retention';
// El rastro de la reasignación (#697): la tabla `assignments` se escribía desde
// el día uno y ninguna consulta la leía.
export { historialDeAsignaciones } from './application/conversations';
export type { Reasignacion } from './application/conversations';
// El consumo del ciclo, reconstruible (#702): `usage_period` se leía solo como
// marca de dedupe y no se podía listar.
export { conversacionesPorPeriodo, conversacionParaIniciar } from './application/conversations';
export type { ConversacionesDelPeriodo } from './application/conversations';
// La prioridad se usa (#550): existía desde la primera migración, la API la
// devolvía en cada conversación y nadie podía cambiarla ni ordenar por ella.
export { cambiarPrioridad } from './application/conversations';
export { PRIORIDADES } from './domain/prioridad';
export type { Prioridad } from './domain/prioridad';

// Supresión legal coordinada por CRM en una única transacción (#903).
export { datosParaSuprimirTitular, exportarDatosDelTitular, suprimirDatosDelTitular } from './application/titular';

// Cuánto cupo diario del canal se gastó hoy (#1248).
export { salientesDelDia } from './application/conversations';

// Escribirle de una vez a todos los que conversaron (#1247).
export {
  DifusionError,
  previsualizarDifusion,
  enviarDifusion,
  resultadoDifusion,
  reintentarDifusion,
} from './application/difusion';
export type {
  MotivoDeExclusion,
  FiltroDeDifusion,
  PreviaDeDifusion,
  DestinatarioDeDifusion,
} from './application/difusion';
