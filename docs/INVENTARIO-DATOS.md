# Inventario de datos personales

Qué guarda cada tabla, de quién es, y qué le pasa cuando alguien ejerce un
derecho. Es el "registro de actividades de tratamiento" que pide la Ley
21.719 y la fila que quedaba pendiente en
[COMPLIANCE_BASELINE.md](./COMPLIANCE_BASELINE.md).

**Este documento no puede quedar desactualizado en silencio**: hay un test
(`packages/db/tests/inventario.test.ts`) que falla si aparece una tabla con
`tenant_id` que no esté acá. Agregar una tabla obliga a decir qué guarda.

## Cómo leer las columnas

- **PII** — ¿guarda datos de una persona identificable? `directa` (nombre,
  teléfono, correo, RUT, contenido de sus mensajes), `indirecta` (identifica
  a través de otra tabla) o `no`.
- **De quién** — del *cliente final* (la persona que le escribe al negocio),
  del *equipo* (quien trabaja en el negocio) o del *negocio*.
- **Exporta** — sale en la exportación del tenant (#222) o del titular.
- **Suprime** — qué le pasa cuando el titular pide su supresión (#235).

## Personas que le escriben al negocio

El alta inicial conserva una referencia operativa propia del equipo:

| Tabla | Qué guarda | PII | De quién | Exporta | Suprime |
|---|---|---|---|---|---|
| `initial_business_registrations` | id del usuario autenticado y negocio de su alta inicial; evita duplicados y no concede acceso | indirecta | equipo | no: referencia interna; tenant y membresías se exportan por sus tablas | se elimina al borrar físicamente el tenant; revocar membresía conserva la referencia y no restaura acceso |

| Tabla | Qué guarda | PII | De quién | Exporta | Suprime |
|---|---|---|---|---|---|
| `contacts` | nombre, teléfono, correo, RUT, campos propios del negocio, consentimiento y su evidencia | directa | cliente final | sí | se despersonaliza: la fila queda, la persona no |
| `contact_identities` | la identidad por canal (teléfono, id de Instagram) | directa | cliente final | sí | se borran |
| `contact_tags` | qué etiquetas tiene | indirecta | cliente final | sí | se van con el contacto |
| `conversations` | el hilo, sus tiempos y su estado | indirecta | cliente final | sí | queda vacía y archivada: el negocio sabe que hubo un trato |
| `messages` | **el contenido de los mensajes**, adjuntos y transcripciones | directa | cliente final | sí | se borran |
| `internal_notes` | lo que el equipo anota sobre la conversación | directa | ambos | sí | se borran |
| `suggestions` | lo que la IA propuso responder | directa | cliente final | sí | se borran |
| `agent_executions` | **lo que se le mandó al modelo y lo que respondió** | directa | cliente final | sí | se vacía el contenido; queda la medición (tokens, costo) |
| `agent_general_threads` | **la conversación de configuración con el Agente General**: lo que la persona contó de su negocio y lo que el agente propuso tocar | directa | equipo | sí: es texto que la persona escribió | se borran; además caducan solas a los 30 días sin actividad (ADR-0031, barrido `agents.threads.purge`) |
| `agent_versions` | cómo estuvo configurado cada asistente en cada cambio, y quién lo cambió | ninguna del cliente | equipo | sí | quedan: son la configuración del negocio y la vuelta atrás |
| `agent_goal_attempts` | si el agente logró su objetivo en esa conversación, y si lo cerró él o una persona | indirecta | cliente final | sí | se van con el contacto |
| `response_samples` | muestras de tiempos de respuesta | indirecta | negocio | sí | se borran |
| `assignments` | quién atendió qué | indirecta | equipo | sí | quedan |
| `deals` | oportunidades: título, valor, etapa | indirecta | negocio | sí | quedan: registro comercial |
| `deal_stage_history` | el paso por cada etapa | indirecta | negocio | sí | queda |
| `activities` | tareas y notas sobre esa persona | directa | ambos | sí | se borran |
| `appointments` | la cita de una persona: cuándo, con quién y cómo terminó | indirecta | cliente final | sí | se van con el contacto |
| `time_off` | los días que el negocio no abre, y el motivo que escribió el dueño («vacaciones») | ninguna del cliente | negocio | sí | queda: es configuración de la agenda, no un dato de una persona |
| `webchat_sessions` | la sesión del visitante y su nombre si lo dio | directa | cliente final | sí | se van con el contacto |
| `payment_links` | monto, concepto y estado del cobro | indirecta | negocio | sí | se vacía el concepto; montos y fechas quedan por obligación de guarda |
| `payments` | el pago recibido | indirecta | negocio | sí | queda: registro contable |

## El equipo del negocio

| Tabla | Qué guarda | PII | De quién | Exporta | Suprime |
|---|---|---|---|---|---|
| `google_oauth_attempts` | hashes y vencimiento de un intento OAuth personal, sin código ni verifier | indirecta | equipo | no: autenticación efímera | el worker purga al vencer |
| `google_oauth_grants` | subject verificado, scopes, estado y referencia a Secret Manager; ningún token | indirecta | equipo | no: custodia personal | revocación desde la app; rastro en audit |
| `google_secret_versions` | referencias pendientes de destrucción, sin payload | indirecta | equipo | no: cola operativa | se retiran al destruir la versión |
| `calendar_connections` | usuario y calendario conectado, revisión de sincronización | indirecta | equipo | sí | se borra al revocar |
| `calendar_google_watches` | hashes de credenciales del canal push y vencimiento | indirecta | equipo | no: transporte | se retiran al vencer o revocar |
| `calendar_freebusy_cache` | intervalos ocupados, sin título ni asistentes, caché de 60 segundos | indirecta | equipo | no: caché personal | invalida push; purga worker y revocación |
| `user_roles` | quién pertenece al negocio y con qué rol | indirecta | equipo | sí | no aplica |
| `invitations` | correo y teléfono de quien se invitó | directa | equipo | sí, **sin el token** | no aplica |
| `teams` | equipos de trabajo | no | negocio | sí | no aplica |
| `notifications` | los avisos de la campana | indirecta | equipo | sí | no aplica |
| `notification_preferences` | qué avisos quiere cada quien | no | equipo | sí | no aplica |
| `push_subscriptions` | las llaves del navegador para el aviso push | indirecta | equipo | **no**: no sirven fuera de ese navegador | no aplica |
| `api_keys` | el **hash** de la credencial, nunca la credencial | no | negocio | **no**: un hash no se exporta | no aplica |

## Configuración y operación del negocio

| Tabla | Qué guarda | PII | De quién | Exporta | Suprime |
|---|---|---|---|---|---|
| `tenants` | el negocio, su plan, su estado y sus ajustes | no | negocio | sí | no aplica |
| `pipelines`, `stages`, `loss_reasons` | la forma del embudo | no | negocio | sí | no aplica |
| `tags`, `custom_fields`, `products` | catálogos del negocio | no | negocio | sí | no aplica |
| `companies` | las empresas cliente: nombre, RUT y sus campos declarados | indirecta² | negocio | sí | queda: la empresa no es la persona |
| `quick_replies`, `saved_filters` | atajos del equipo | no | negocio | sí | no aplica |
| `rules`, `rule_runs`, `sequences`, `sequence_enrollments` | automatizaciones y a quién se le aplicaron | indirecta | negocio | sí | quedan |
| `segments` | los filtros de un segmento de la cartera, sin personas adentro | no | negocio | sí | no aplica |
| `campaigns` | la campaña: plantilla, filtros congelados y estado | no | negocio | sí | queda |
| `campaign_recipients` | **a quién se le mandó una campaña y qué pasó con cada uno** | indirecta | cliente final | sí | se van con el contacto |
| `difusiones` | el envío desde la bandeja a varios (#1247): el texto exacto, el filtro y el resumen de quiénes quedaron fuera | no | negocio | sí | queda |
| `difusion_destinatarios` | **a quién le llegó una difusión**, el mensaje que se le creó y por qué quedó fuera si no entró | indirecta | cliente final | sí | el mensaje se borra con la supresión y el destinatario queda sin él (`ON DELETE SET NULL`); la purga por retención lo borra con su conversación |
| `agents`, `agent_conversation_modes` | configuración del copiloto | no | negocio | sí | no aplica |
| `availability` | los horarios que atiende cada persona del equipo | no | negocio | sí | no aplica |
| `whatsapp_templates` | las plantillas aprobadas por Meta y su texto | no¹ | negocio | sí | quedan: son del negocio, no de una persona |
| `sources`, `chunks` | la base de conocimiento y sus trozos indexados | no¹ | negocio | sí | no aplica |
| `source_links` | los `[[enlaces]]` entre fuentes de un markdown importado (#714) | no | negocio | sí | no aplica |
| `channel_accounts`, `whatsapp_numbers`, `webchat_widgets` | canales conectados y **referencias** a credenciales | no | negocio | sí | no aplica |
| `whatsapp_partner_invitations`, `whatsapp_partner_events`, `whatsapp_partner_secrets` | correlación proyecto/invitación/tenant, actor, estado e intenciones/referencias SM; sin enlace, token ni secreto en SQL | indirecta | equipo | no: custodia y correlación operativa | conserva trazabilidad local; enlaces retirados al completar/vencer y recursos huérfanos destruidos por barrido. Refs activas no se destruyen por reintento |
| `channel_senders` | dueño del emisor del transporte (`zernio:<id>` en las cuentas de Zernio, ADR-0033; las filas de la época de Zavu conservan su historia) y cuenta receptora del webhook compartido; ningún secreto | no | negocio | sí | no aplica: configuración del negocio; conserva la reserva al archivar y se elimina al borrar su cuenta receptora |
| `channel_threads` | el id de la conversación del lado del proveedor (Zernio), por cuenta y destinatario: por dónde contestar | indirecta | negocio | sí | no aplica: es del transporte; se va con su cuenta (ADR-0033) |
| `webhook_endpoints` | a dónde avisar, **sin el secreto** | no | negocio | sí, sin el secreto | no aplica |
| `payment_providers` | qué pasarela usa el negocio y la **referencia** a su credencial | no | negocio | sí | no aplica |
| `webhook_deliveries` | lo que se le mandó a un tercero | directa² | cliente final | sí | se vacía el payload |
| `subscriptions`, `invoices` | la suscripción y las facturas | no | negocio | sí | quedan: obligación de guarda |
| `usage_meters`, `daily_metrics` | consumo y métricas agregadas | no | negocio | sí | quedan |
| `custom_fields` | qué campos declara el negocio | no | negocio | sí | no aplica |

¹ Salvo que el negocio suba un documento con datos de personas: ahí el
contenido es responsabilidad suya y la retención la fija su plan.
² El payload lleva el contenido del evento, y eso incluye mensajes.

## Mecánica interna (no es dato del negocio)

| Tabla | Por qué no se exporta |
|---|---|
| `audit_log` | tiene su propia exportación firmada y encadenada (#72) |
| `outbox`, `processed_events` | la cola de eventos: mecánica nuestra |
| `idempotency_keys` | llaves de reintento con vida de 24 h |
| `knowledge_query_cache` | caché: se reconstruye sola |
| `pending_file_deletions` | anotación NUESTRA de un borrado de archivo en curso: la llave del objeto, para poder reconciliar si el proceso muere a medias (#751) |
| `platform_support_sessions` | registro NUESTRO de cuándo miramos la cuenta |
| `agente_general_apagado` | interruptor NUESTRO: si la configuración por conversación está pausada para esta cuenta, y por qué |
| `eval_cases`, `eval_runs` | nuestras pruebas de calidad del copiloto |
| `agent_quota_alerts` | marcas internas para no avisar dos veces |
| `agent_proposals` | propuestas de configuración del copiloto |
| `roles` | roles custom del tenant (se exportan con `user_roles`) |
| `contact_tags` | se exporta, listada arriba |

## Dónde se guarda

| Dónde | Qué | Región |
|---|---|---|
| Postgres (Supabase) | todo lo de las tablas de arriba | declarada en el proyecto |
| Cloudflare R2 | adjuntos de los mensajes, por tenant | global con URLs firmadas de vida corta |
| Redis | colas y contadores de límite; **sin contenido de mensajes** | el del despliegue |
| Proveedor de canales (Zernio) | el contenido de los mensajes pasa por él | ver ADR-0032 |
| Proveedor de IA | lo que se le manda, con `redactPII` aplicado antes | ver ADR-0011 |
