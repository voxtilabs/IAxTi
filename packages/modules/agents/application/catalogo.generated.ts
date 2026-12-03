// Generado por scripts/generar-catalogo-herramientas.mjs desde el OpenAPI
// de la app levantada y el AST de los controladores. NO editar a mano:
// la descripción en español y si la acción es reversible viven en
// `catalogo-curado.ts`, que es lo único que escribe una persona.

export interface OperacionDeLaApi {
  metodo: string;
  /** Tal como la publica el documento, con `{id}`. */
  ruta: string;
  resumen: string;
  /** El que exige `RequirePermission`. `null` = no exige ninguno. */
  permiso: string | null;
  /** El módulo dueño: apagado, la operación no existe para ese tenant. */
  modulo: string | null;
  /** Solo pide sesión, sin tenant ni permiso (`RequireAuth`). */
  soloSesion: boolean;
  /** JSON Schema de los argumentos, sacado de los decoradores del método. */
  argumentos: Record<string, unknown>;
}

export const OPERACIONES_DE_LA_API: Record<string, OperacionDeLaApi> = {
  "AgendaController_agendar": {
    "metodo": "POST",
    "ruta": "/v1/agenda",
    "resumen": "Agenda una cita",
    "permiso": "calendar.book",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "contactId": {
          "type": "string",
          "minLength": 1
        },
        "inicio": {
          "type": "string",
          "minLength": 1
        },
        "fin": {
          "type": "string",
          "minLength": 1
        },
        "ownerId": {
          "type": "string"
        },
        "title": {
          "type": "string"
        },
        "conversationId": {
          "type": "string"
        },
        "confirmada": {
          "type": "boolean"
        }
      },
      "required": [
        "contactId",
        "inicio",
        "fin"
      ],
      "additionalProperties": false
    }
  },
  "AgendaController_borrarDisponibilidad": {
    "metodo": "DELETE",
    "ruta": "/v1/agenda/disponibilidad/{id}",
    "resumen": "Quita una franja horaria",
    "permiso": "calendar.manage_availability",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "ownerId": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgendaController_cancelaciones": {
    "metodo": "GET",
    "ruta": "/v1/agenda/cancelaciones",
    "resumen": "Los motivos de cancelación del período, agrupados",
    "permiso": "calendar.read",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "from": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "to": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "AgendaController_cerrar": {
    "metodo": "POST",
    "ruta": "/v1/agenda/cierres",
    "resumen": "Cierra un día o un rango: feriado, vacaciones, el día que no se abre",
    "permiso": "calendar.manage_availability",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "desde": {
          "type": "string",
          "minLength": 1,
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
        },
        "hasta": {
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
        },
        "motivo": {
          "type": "string"
        },
        "ownerId": {
          "type": "string"
        },
        "todoElNegocio": {
          "type": "boolean"
        }
      },
      "required": [
        "desde"
      ],
      "additionalProperties": false
    }
  },
  "AgendaController_cierres": {
    "metodo": "GET",
    "ruta": "/v1/agenda/cierres",
    "resumen": "Los días cerrados de alguien del equipo y los del negocio",
    "permiso": "calendar.manage_availability",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "ownerId": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "incluirPasados": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "AgendaController_disponibilidad": {
    "metodo": "POST",
    "ruta": "/v1/agenda/disponibilidad",
    "resumen": "Define los horarios que atiende alguien del equipo",
    "permiso": "calendar.manage_availability",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "ownerId": {
          "type": "string"
        },
        "weekday": {
          "type": "number"
        },
        "inicio": {
          "type": "string"
        },
        "fin": {
          "type": "string"
        },
        "duracion": {
          "type": "number"
        },
        "respiro": {
          "type": "number"
        },
        "anticipacionMin": {
          "type": "number"
        }
      },
      "additionalProperties": false
    }
  },
  "AgendaController_estado": {
    "metodo": "POST",
    "ruta": "/v1/agenda/{id}/estado",
    "resumen": "Confirma, marca asistida o no-show, o cancela",
    "permiso": "calendar.book",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "estado": {
          "type": "string"
        },
        "motivo": {
          "type": "string"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgendaController_guardarRecordatorios": {
    "metodo": "PUT",
    "ruta": "/v1/agenda/recordatorios",
    "resumen": "Elige la plantilla de cada recordatorio (o la quita)",
    "permiso": "tenant.settings",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "24h": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ]
        },
        "2h": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ]
        },
        "zona": {
          "type": "string"
        }
      },
      "additionalProperties": false
    }
  },
  "AgendaController_huecos": {
    "metodo": "GET",
    "ruta": "/v1/agenda/huecos",
    "resumen": "Horarios libres de un día, en la hora del negocio",
    "permiso": "calendar.read",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "dia": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "ownerId": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "AgendaController_listar": {
    "metodo": "GET",
    "ruta": "/v1/agenda",
    "resumen": "Citas entre dos fechas",
    "permiso": "calendar.read",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "desde": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "hasta": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "ownerId": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "AgendaController_mover": {
    "metodo": "POST",
    "ruta": "/v1/agenda/{id}/mover",
    "resumen": "Mueve una cita a otra hora; por llave de API, contra el horario publicado",
    "permiso": "calendar.book",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "inicio": {
          "type": "string",
          "minLength": 1
        },
        "fin": {
          "type": "string",
          "minLength": 1
        },
        "motivo": {
          "type": "string"
        }
      },
      "required": [
        "id",
        "inicio",
        "fin"
      ],
      "additionalProperties": false
    }
  },
  "AgendaController_reabrir": {
    "metodo": "DELETE",
    "ruta": "/v1/agenda/cierres/{id}",
    "resumen": "Reabre un día cerrado",
    "permiso": "calendar.manage_availability",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgendaController_recordatorios": {
    "metodo": "GET",
    "ruta": "/v1/agenda/recordatorios",
    "resumen": "Qué plantilla sale como recordatorio de cita",
    "permiso": "tenant.settings",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AgendaController_verDisponibilidad": {
    "metodo": "GET",
    "ruta": "/v1/agenda/disponibilidad",
    "resumen": "Los horarios de atención de alguien del equipo",
    "permiso": "calendar.read",
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "ownerId": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "AgenteGeneralController_aplicar": {
    "metodo": "POST",
    "ruta": "/v1/agente-general/aplicar",
    "resumen": "Aplica la acción que el Agente General dejó propuesta",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "herramienta": {
          "type": "string",
          "minLength": 1
        },
        "argumentos": {
          "type": "object",
          "propertyNames": {
            "type": "string"
          },
          "additionalProperties": {}
        }
      },
      "required": [
        "herramienta"
      ],
      "additionalProperties": false
    }
  },
  "AgenteGeneralController_borrarHilo": {
    "metodo": "DELETE",
    "ruta": "/v1/agente-general/hilos/{id}",
    "resumen": "Borra una conversación anterior",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgenteGeneralController_conversar": {
    "metodo": "POST",
    "ruta": "/v1/agente-general",
    "resumen": "Le habla al Agente General, que configura el negocio conversando",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "turnos": {
          "type": "array",
          "items": {}
        },
        "pantalla": {}
      },
      "additionalProperties": false
    }
  },
  "AgenteGeneralController_guardar": {
    "metodo": "POST",
    "ruta": "/v1/agente-general/hilos",
    "resumen": "Guarda la conversación para poder volver a ella",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "anyOf": [
            {
              "type": "string",
              "format": "uuid",
              "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
            },
            {
              "type": "null"
            }
          ]
        },
        "turnos": {
          "maxItems": 500,
          "type": "array",
          "items": {}
        }
      },
      "required": [
        "turnos"
      ],
      "additionalProperties": false
    }
  },
  "AgenteGeneralController_hilo": {
    "metodo": "GET",
    "ruta": "/v1/agente-general/hilos/{id}",
    "resumen": "Una conversación anterior, para seguirla",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgenteGeneralController_hilos": {
    "metodo": "GET",
    "ruta": "/v1/agente-general/hilos",
    "resumen": "Mis conversaciones anteriores con el Agente General",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AgenteGeneralController_sugerencias": {
    "metodo": "GET",
    "ruta": "/v1/agente-general/sugerencias",
    "resumen": "Qué puede pedirle esta persona al Agente General desde esta pantalla",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "pantalla": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "AgentsController_ajustesDeIa": {
    "metodo": "GET",
    "ruta": "/v1/agents/ajustes",
    "resumen": "Los ajustes de IA del negocio: proveedor único y datos personales",
    "permiso": "tenant.settings",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AgentsController_archivados": {
    "metodo": "GET",
    "ruta": "/v1/agents/archivados",
    "resumen": "Asistentes archivados del negocio",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AgentsController_archivar": {
    "metodo": "POST",
    "ruta": "/v1/agents/{id}/archivar",
    "resumen": "Archiva un asistente: deja de contestar y sale de la lista, sin perder su historial",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_atender": {
    "metodo": "POST",
    "ruta": "/v1/agents/{id}/atender",
    "resumen": "Que este asistente atienda a los clientes: los otros que los atienden quedan apagados",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_configuradorAplicar": {
    "metodo": "POST",
    "ruta": "/v1/agents/configurador/{pid}/aplicar",
    "resumen": "Aplica el diff con los permisos del usuario (user via agent)",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "pid": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "pid"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_configuradorDescartar": {
    "metodo": "POST",
    "ruta": "/v1/agents/configurador/{pid}/descartar",
    "resumen": "Descarta la propuesta",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "pid": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "pid"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_configuradorPendiente": {
    "metodo": "GET",
    "ruta": "/v1/agents/configurador",
    "resumen": "La propuesta pendiente del configurador (si hay)",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AgentsController_configuradorProponer": {
    "metodo": "POST",
    "ruta": "/v1/agents/configurador",
    "resumen": "Arma la propuesta del CRM a partir de la descripción del negocio",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "description": {
          "type": "string",
          "minLength": 1
        },
        "vertical": {
          "type": "string"
        }
      },
      "required": [
        "description"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_configuradorQuien": {
    "metodo": "GET",
    "ruta": "/v1/agents/configurador/quien",
    "resumen": "Qué asistente arma la propuesta de configuración",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AgentsController_create": {
    "metodo": "POST",
    "ruta": "/v1/agents",
    "resumen": "Crea un asistente (proveedor y modelo configurables)",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        },
        "personality": {
          "type": "string",
          "maxLength": 2000
        },
        "language": {
          "type": "string",
          "pattern": "^[a-z]{2}(-[A-Z]{2})?$"
        },
        "provider": {
          "type": "string",
          "enum": [
            "openai",
            "glm",
            "anthropic",
            "google"
          ]
        },
        "model": {
          "type": "string",
          "minLength": 1,
          "maxLength": 120
        },
        "promptName": {
          "type": "string",
          "maxLength": 120
        },
        "promptVersion": {
          "type": "string",
          "maxLength": 60
        },
        "fallbackSystemPrompt": {
          "type": "string",
          "maxLength": 20000
        },
        "allowedTools": {
          "maxItems": 200,
          "type": "array",
          "items": {
            "type": "string"
          }
        },
        "defaultMode": {
          "type": "string",
          "enum": [
            "assist",
            "autonomous",
            "off"
          ]
        },
        "autonomousHours": {
          "type": "object",
          "properties": {
            "start": {
              "type": "string",
              "pattern": "^([01]\\d|2[0-3]):[0-5]\\d$"
            },
            "end": {
              "type": "string",
              "pattern": "^([01]\\d|2[0-3]):[0-5]\\d$"
            },
            "days": {
              "maxItems": 7,
              "type": "array",
              "items": {
                "type": "integer",
                "minimum": 0,
                "maximum": 6
              }
            }
          },
          "additionalProperties": false
        },
        "limits": {
          "type": "object",
          "properties": {
            "confidence_threshold": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 1
            },
            "max_agent_turns": {
              "type": "integer",
              "minimum": 1,
              "maximum": 50
            },
            "money_limit_clp": {
              "anyOf": [
                {
                  "type": "integer",
                  "exclusiveMinimum": 0,
                  "maximum": 9007199254740991
                },
                {
                  "type": "null"
                }
              ]
            },
            "handoff_user_id": {
              "anyOf": [
                {
                  "type": "string",
                  "format": "uuid",
                  "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
                },
                {
                  "type": "null"
                }
              ]
            },
            "escalation_notice": {
              "type": "string",
              "maxLength": 500
            },
            "saludo": {
              "type": "string",
              "maxLength": 900
            },
            "firma_en_cada_mensaje": {
              "type": "boolean"
            },
            "firma": {
              "type": "string",
              "maxLength": 200
            },
            "actua_como_user_id": {
              "anyOf": [
                {
                  "type": "string",
                  "format": "uuid",
                  "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
                },
                {
                  "type": "null"
                }
              ]
            },
            "pulso": {
              "type": "object",
              "properties": {
                "activo": {
                  "type": "boolean"
                },
                "desde": {
                  "type": "string",
                  "pattern": "^([01]\\d|2[0-3]):[0-5]\\d$"
                },
                "hasta": {
                  "type": "string",
                  "pattern": "^([01]\\d|2[0-3]):[0-5]\\d$"
                },
                "cada_minutos": {
                  "type": "integer",
                  "minimum": 5,
                  "maximum": 720
                },
                "max_por_persona": {
                  "type": "integer",
                  "minimum": 1,
                  "maximum": 12
                }
              },
              "required": [
                "activo",
                "desde",
                "hasta"
              ],
              "additionalProperties": false
            }
          },
          "additionalProperties": false
        },
        "objetivo": {
          "type": "string",
          "enum": [
            "agendar",
            "vender",
            "informar",
            "calificar",
            "cobrar",
            "estadisticas",
            "configuracion"
          ]
        },
        "objetivoDetalle": {
          "type": "string",
          "maxLength": 200
        }
      },
      "required": [
        "name"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_diagnostico": {
    "metodo": "GET",
    "ruta": "/v1/agents/diagnostico",
    "resumen": "Por qué la IA no está trabajando, paso a paso",
    "permiso": "tenant.read",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AgentsController_evals": {
    "metodo": "GET",
    "ruta": "/v1/agents/{id}/evals",
    "resumen": "Las corridas de evaluación del asistente",
    "permiso": "agents.usage.read",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_evaluate": {
    "metodo": "POST",
    "ruta": "/v1/agents/{id}/evaluate",
    "resumen": "Corre el dataset del tenant contra la config actual",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_executions": {
    "metodo": "GET",
    "ruta": "/v1/agents/executions",
    "resumen": "Corridas con tokens, costo, latencia y trace",
    "permiso": "agents.usage.read",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AgentsController_guardarAjustesDeIa": {
    "metodo": "PUT",
    "ruta": "/v1/agents/ajustes",
    "resumen": "Guarda el proveedor único y el trato de datos personales",
    "permiso": "tenant.settings",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "soloProveedor": {
          "anyOf": [
            {
              "type": "string",
              "enum": [
                "openai",
                "glm",
                "anthropic",
                "google"
              ]
            },
            {
              "type": "null"
            }
          ]
        },
        "redactPII": {
          "type": "boolean"
        }
      },
      "required": [
        "soloProveedor"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_herramientas": {
    "metodo": "GET",
    "ruta": "/v1/agents/{id}/herramientas",
    "resumen": "Qué puede hacer este asistente, y qué más podría",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_intentosDelObjetivo": {
    "metodo": "GET",
    "ruta": "/v1/agents/{id}/objetivo/intentos",
    "resumen": "Los intentos logrados con el evento que los logró, y los que llegaron tarde",
    "permiso": "agents.usage.read",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "limite": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_list": {
    "metodo": "GET",
    "ruta": "/v1/agents",
    "resumen": "Asistentes del negocio, y cuál de ellos le contesta hoy a los clientes",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AgentsController_nombrarVersion": {
    "metodo": "POST",
    "ruta": "/v1/agents/{id}/versiones",
    "resumen": "Le pone nombre a cómo está hoy el asistente («Navidad»), para volver después",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "nombre": {
          "type": "string",
          "minLength": 1,
          "maxLength": 60
        }
      },
      "required": [
        "id",
        "nombre"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_objetivo": {
    "metodo": "GET",
    "ruta": "/v1/agents/{id}/objetivo",
    "resumen": "Si el asistente está logrando su objetivo, y cuánto de eso es mérito suyo",
    "permiso": "agents.usage.read",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_objetivos": {
    "metodo": "GET",
    "ruta": "/v1/agents/objetivos",
    "resumen": "Los objetivos que puede tener un asistente, y cuáles puede usar este negocio",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AgentsController_preguntar": {
    "metodo": "POST",
    "ruta": "/v1/agents/{id}/preguntar",
    "resumen": "Le pregunta al asistente del dueño (ejecuta herramientas de lectura)",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "pregunta": {
          "type": "string",
          "minLength": 1
        }
      },
      "required": [
        "id",
        "pregunta"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_probar": {
    "metodo": "POST",
    "ruta": "/v1/agents/probar",
    "resumen": "Hace una llamada real al proveedor y dice exactamente qué pasó",
    "permiso": "tenant.read",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "tarea": {
          "type": "string"
        }
      },
      "additionalProperties": false
    }
  },
  "AgentsController_restaurar": {
    "metodo": "POST",
    "ruta": "/v1/agents/{id}/restaurar",
    "resumen": "Restaura un asistente archivado: vuelve apagado",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_run": {
    "metodo": "POST",
    "ruta": "/v1/agents/{id}/run",
    "resumen": "Corre una tarea del asistente (mismo trace que el request)",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "task": {
          "type": "string",
          "enum": [
            "clasificar",
            "sugerir",
            "responder",
            "configurar",
            "conocer",
            "resumir",
            "transcribir",
            "analizar",
            "configuracion_conversada",
            "retomar",
            "aprender"
          ]
        },
        "prompt": {
          "type": "string",
          "minLength": 1
        },
        "context": {
          "type": "string"
        }
      },
      "required": [
        "id",
        "task",
        "prompt"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_update": {
    "metodo": "PUT",
    "ruta": "/v1/agents/{id}",
    "resumen": "Edita el asistente — cambiar de modelo no es deploy",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        },
        "personality": {
          "type": "string",
          "maxLength": 2000
        },
        "language": {
          "type": "string",
          "pattern": "^[a-z]{2}(-[A-Z]{2})?$"
        },
        "provider": {
          "type": "string",
          "enum": [
            "openai",
            "glm",
            "anthropic",
            "google"
          ]
        },
        "model": {
          "type": "string",
          "minLength": 1,
          "maxLength": 120
        },
        "promptName": {
          "type": "string",
          "maxLength": 120
        },
        "promptVersion": {
          "type": "string",
          "maxLength": 60
        },
        "fallbackSystemPrompt": {
          "type": "string",
          "maxLength": 20000
        },
        "allowedTools": {
          "maxItems": 200,
          "type": "array",
          "items": {
            "type": "string"
          }
        },
        "defaultMode": {
          "type": "string",
          "enum": [
            "assist",
            "autonomous",
            "off"
          ]
        },
        "autonomousHours": {
          "type": "object",
          "properties": {
            "start": {
              "type": "string",
              "pattern": "^([01]\\d|2[0-3]):[0-5]\\d$"
            },
            "end": {
              "type": "string",
              "pattern": "^([01]\\d|2[0-3]):[0-5]\\d$"
            },
            "days": {
              "maxItems": 7,
              "type": "array",
              "items": {
                "type": "integer",
                "minimum": 0,
                "maximum": 6
              }
            }
          },
          "additionalProperties": false
        },
        "limits": {
          "type": "object",
          "properties": {
            "confidence_threshold": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 1
            },
            "max_agent_turns": {
              "type": "integer",
              "minimum": 1,
              "maximum": 50
            },
            "money_limit_clp": {
              "anyOf": [
                {
                  "type": "integer",
                  "exclusiveMinimum": 0,
                  "maximum": 9007199254740991
                },
                {
                  "type": "null"
                }
              ]
            },
            "handoff_user_id": {
              "anyOf": [
                {
                  "type": "string",
                  "format": "uuid",
                  "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
                },
                {
                  "type": "null"
                }
              ]
            },
            "escalation_notice": {
              "type": "string",
              "maxLength": 500
            },
            "saludo": {
              "type": "string",
              "maxLength": 900
            },
            "firma_en_cada_mensaje": {
              "type": "boolean"
            },
            "firma": {
              "type": "string",
              "maxLength": 200
            },
            "actua_como_user_id": {
              "anyOf": [
                {
                  "type": "string",
                  "format": "uuid",
                  "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
                },
                {
                  "type": "null"
                }
              ]
            },
            "pulso": {
              "type": "object",
              "properties": {
                "activo": {
                  "type": "boolean"
                },
                "desde": {
                  "type": "string",
                  "pattern": "^([01]\\d|2[0-3]):[0-5]\\d$"
                },
                "hasta": {
                  "type": "string",
                  "pattern": "^([01]\\d|2[0-3]):[0-5]\\d$"
                },
                "cada_minutos": {
                  "type": "integer",
                  "minimum": 5,
                  "maximum": 720
                },
                "max_por_persona": {
                  "type": "integer",
                  "minimum": 1,
                  "maximum": 12
                }
              },
              "required": [
                "activo",
                "desde",
                "hasta"
              ],
              "additionalProperties": false
            }
          },
          "additionalProperties": false
        },
        "objetivo": {
          "type": "string",
          "enum": [
            "agendar",
            "vender",
            "informar",
            "calificar",
            "cobrar",
            "estadisticas",
            "configuracion"
          ]
        },
        "objetivoDetalle": {
          "type": "string",
          "maxLength": 200
        },
        "active": {
          "type": "boolean"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_usage": {
    "metodo": "GET",
    "ruta": "/v1/agents/usage",
    "resumen": "Consumo de IA: asistencias para el equipo, pesos para el dueño",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AgentsController_versiones": {
    "metodo": "GET",
    "ruta": "/v1/agents/{id}/versiones",
    "resumen": "Historial de un asistente: cómo estuvo configurado en cada cambio y quién lo cambió",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "antesDe": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AgentsController_volver": {
    "metodo": "POST",
    "ruta": "/v1/agents/{id}/versiones/{numero}/volver",
    "resumen": "Vuelve la configuración del asistente a una versión anterior; no lo prende ni lo apaga",
    "permiso": "agents.configure",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "numero": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id",
        "numero"
      ],
      "additionalProperties": false
    }
  },
  "AnalyticsController_dashboard": {
    "metodo": "GET",
    "ruta": "/v1/analytics/dashboard",
    "resumen": "Las métricas del rango — cada número con su definición",
    "permiso": "analytics.read",
    "modulo": "analytics",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "from": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "to": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "ownerId": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "dias": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "ApiKeysController_create": {
    "metodo": "POST",
    "ruta": "/v1/apikeys",
    "resumen": "Crea la key — el token se muestra UNA sola vez",
    "permiso": "apikeys.manage",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string"
        },
        "scopes": {
          "type": "array",
          "items": {
            "type": "string"
          }
        },
        "expiresAt": {
          "type": "string"
        }
      },
      "additionalProperties": false
    }
  },
  "ApiKeysController_list": {
    "metodo": "GET",
    "ruta": "/v1/apikeys",
    "resumen": "Las API keys del tenant (sin el token, obvio)",
    "permiso": "apikeys.manage",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "ApiKeysController_revoke": {
    "metodo": "DELETE",
    "ruta": "/v1/apikeys/{id}",
    "resumen": "Revoca la key — inmediato, sin vuelta atrás",
    "permiso": "apikeys.manage",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ApiKeysController_scopes": {
    "metodo": "GET",
    "ruta": "/v1/apikeys/scopes",
    "resumen": "El catálogo de permisos disponibles como scopes",
    "permiso": "apikeys.manage",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "ApiUsageController_usage": {
    "metodo": "GET",
    "ruta": "/v1/api-usage",
    "resumen": "El consumo de la API del tenant contra su cuota",
    "permiso": "apikeys.manage",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "ArranqueController_conversacion": {
    "metodo": "GET",
    "ruta": "/v1/conversations/{id}/arranque",
    "resumen": "Lo urgente de una conversación: hilo, mensajes y adjuntos (#761)",
    "permiso": "conversations.read",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ArranqueController_ficha": {
    "metodo": "GET",
    "ruta": "/v1/conversations/{id}/arranque/ficha",
    "resumen": "El resto de una conversación: notas, copiloto y ficha (#761)",
    "permiso": "conversations.read",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ArranqueController_shell": {
    "metodo": "GET",
    "ruta": "/v1/arranque",
    "resumen": "Todo lo que el shell necesita para abrir, en una llamada (#761)",
    "permiso": "tenant.read",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AuditController_export": {
    "metodo": "GET",
    "ruta": "/v1/audit/export",
    "resumen": "Exporta el libro del tenant, COMPLETO para el rango pedido y firmado",
    "permiso": "audit.export",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "format": {
          "enum": [
            "csv",
            "json"
          ],
          "type": "string",
          "description": "csv por omisión.",
          "x-iaxti-en": "query"
        },
        "actor": {
          "type": "string",
          "description": "Quién lo hizo: id de usuario o de API key.",
          "x-iaxti-en": "query"
        },
        "actorKind": {
          "enum": [
            "user",
            "apikey",
            "system"
          ],
          "type": "string",
          "description": "user, apikey o system.",
          "x-iaxti-en": "query"
        },
        "action": {
          "type": "string",
          "description": "La acción, como `crm.contact.update`.",
          "x-iaxti-en": "query"
        },
        "resource": {
          "type": "string",
          "description": "El tipo de objeto: contact, deal, payment_link…",
          "x-iaxti-en": "query"
        },
        "ip": {
          "type": "string",
          "description": "Desde qué IP.",
          "x-iaxti-en": "query"
        },
        "result": {
          "enum": [
            "ok",
            "denied"
          ],
          "type": "string",
          "description": "ok o denied.",
          "x-iaxti-en": "query"
        },
        "from": {
          "type": "string",
          "description": "Desde cuándo, AAAA-MM-DD.",
          "x-iaxti-en": "query"
        },
        "to": {
          "type": "string",
          "description": "Hasta cuándo, AAAA-MM-DD (inclusive).",
          "x-iaxti-en": "query"
        },
        "cursor": {
          "type": "string",
          "description": "Desde dónde seguir. MANDALO VACÍO para pedir la primera página: con el parámetro presente la respuesta es `{ entries, nextCursor }` en vez del array, y `nextCursor` en null significa que no hay más. Sin el parámetro, la respuesta es el array de siempre y se corta en `limit` sin decirlo.",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "AuditController_search": {
    "metodo": "GET",
    "ruta": "/v1/audit",
    "resumen": "El libro del propio tenant, con filtros",
    "permiso": "audit.read",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "actor": {
          "type": "string",
          "description": "Quién lo hizo: id de usuario o de API key.",
          "x-iaxti-en": "query"
        },
        "actorKind": {
          "enum": [
            "user",
            "apikey",
            "system"
          ],
          "type": "string",
          "description": "user, apikey o system.",
          "x-iaxti-en": "query"
        },
        "action": {
          "type": "string",
          "description": "La acción, como `crm.contact.update`.",
          "x-iaxti-en": "query"
        },
        "resource": {
          "type": "string",
          "description": "El tipo de objeto: contact, deal, payment_link…",
          "x-iaxti-en": "query"
        },
        "ip": {
          "type": "string",
          "description": "Desde qué IP.",
          "x-iaxti-en": "query"
        },
        "result": {
          "enum": [
            "ok",
            "denied"
          ],
          "type": "string",
          "description": "ok o denied.",
          "x-iaxti-en": "query"
        },
        "from": {
          "type": "string",
          "description": "Desde cuándo, AAAA-MM-DD.",
          "x-iaxti-en": "query"
        },
        "to": {
          "type": "string",
          "description": "Hasta cuándo, AAAA-MM-DD (inclusive).",
          "x-iaxti-en": "query"
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 100,
          "description": "Cuántas entradas, hasta 100.",
          "x-iaxti-en": "query"
        },
        "cursor": {
          "type": "string",
          "description": "Desde dónde seguir. MANDALO VACÍO para pedir la primera página: con el parámetro presente la respuesta es `{ entries, nextCursor }` en vez del array, y `nextCursor` en null significa que no hay más. Sin el parámetro, la respuesta es el array de siempre y se corta en `limit` sin decirlo.",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "AuditController_verify": {
    "metodo": "POST",
    "ruta": "/v1/audit/verify",
    "resumen": "Verifica la cadena de hash del propio tenant",
    "permiso": "audit.read",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AutomationsController_create": {
    "metodo": "POST",
    "ruta": "/v1/automations",
    "resumen": "Crea una regla (nace apagada: primero la vista previa)",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string"
        },
        "trigger": {},
        "conditions": {
          "type": "array",
          "items": {}
        },
        "actions": {
          "type": "array",
          "items": {}
        }
      },
      "additionalProperties": false
    }
  },
  "AutomationsController_createSeq": {
    "metodo": "POST",
    "ruta": "/v1/automations/sequences",
    "resumen": "Crea una secuencia (pasos con esperas y condición)",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string"
        },
        "steps": {
          "type": "array",
          "items": {}
        }
      },
      "additionalProperties": false
    }
  },
  "AutomationsController_enrollConv": {
    "metodo": "POST",
    "ruta": "/v1/automations/sequences/{sid}/enroll",
    "resumen": "Mete la conversación a la secuencia",
    "permiso": "automations.enroll",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "sid": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "conversationId": {
          "type": "string",
          "minLength": 1
        },
        "dealId": {
          "type": "string"
        }
      },
      "required": [
        "sid",
        "conversationId"
      ],
      "additionalProperties": false
    }
  },
  "AutomationsController_enrollments": {
    "metodo": "GET",
    "ruta": "/v1/automations/sequences/enrollments",
    "resumen": "El estado de las secuencias de un contacto (ficha)",
    "permiso": "automations.enroll",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "contactId": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "AutomationsController_list": {
    "metodo": "GET",
    "ruta": "/v1/automations",
    "resumen": "Las reglas del tenant",
    "permiso": "automations.read",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AutomationsController_preview": {
    "metodo": "GET",
    "ruta": "/v1/automations/{id}/preview",
    "resumen": "\"A quién le aplicaría hoy\" — antes de activar",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AutomationsController_remove": {
    "metodo": "DELETE",
    "ruta": "/v1/automations/{id}",
    "resumen": "Elimina la regla y su historial",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AutomationsController_runs": {
    "metodo": "GET",
    "ruta": "/v1/automations/runs",
    "resumen": "Las últimas corridas del motor",
    "permiso": "automations.read",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "ruleId": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "AutomationsController_seed": {
    "metodo": "POST",
    "ruta": "/v1/automations/seed",
    "resumen": "Las tres reglas iniciales del rubro, listas para activar",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "vertical": {
          "type": "string"
        }
      },
      "additionalProperties": false
    }
  },
  "AutomationsController_sequences": {
    "metodo": "GET",
    "ruta": "/v1/automations/sequences",
    "resumen": "Las secuencias disponibles (para iniciar seguimiento)",
    "permiso": "automations.enroll",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "AutomationsController_setActive": {
    "metodo": "POST",
    "ruta": "/v1/automations/{id}/active",
    "resumen": "Enciende o apaga la regla",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "active": {
          "type": "boolean"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "AutomationsController_stopSeq": {
    "metodo": "POST",
    "ruta": "/v1/automations/sequences/enrollments/{eid}/stop",
    "resumen": "Detiene la secuencia para esa conversación",
    "permiso": "automations.enroll",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "eid": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "eid"
      ],
      "additionalProperties": false
    }
  },
  "BillingController_billing": {
    "metodo": "GET",
    "ruta": "/v1/billing",
    "resumen": "La suscripción y las facturas del tenant",
    "permiso": "billing.read",
    "modulo": "billing",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "BillingController_cancelar": {
    "metodo": "POST",
    "ruta": "/v1/billing/cancelar",
    "resumen": "Cancela la suscripción y entrega los datos del negocio",
    "permiso": "billing.manage",
    "modulo": "billing",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "motivo": {
          "type": "string"
        }
      },
      "additionalProperties": false
    }
  },
  "CampanasController_crear": {
    "metodo": "POST",
    "ruta": "/v1/campanas",
    "resumen": "Crea una campaña en borrador",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "templateId": {
          "type": "string",
          "minLength": 1
        },
        "name": {
          "type": "string"
        },
        "filtros": {},
        "valores": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      },
      "required": [
        "templateId"
      ],
      "additionalProperties": false
    }
  },
  "CampanasController_detener": {
    "metodo": "POST",
    "ruta": "/v1/campanas/{id}/detener",
    "resumen": "Detiene una campaña en curso y dice cuántos salieron",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "CampanasController_enviar": {
    "metodo": "POST",
    "ruta": "/v1/campanas/{id}/enviar",
    "resumen": "Lanza la campaña: queda saliendo por lotes, con su total congelado",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "CampanasController_guardar": {
    "metodo": "POST",
    "ruta": "/v1/campanas/segmentos",
    "resumen": "Guarda un segmento con nombre",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string"
        },
        "filtros": {}
      },
      "additionalProperties": false
    }
  },
  "CampanasController_listar": {
    "metodo": "GET",
    "ruta": "/v1/campanas",
    "resumen": "Las campañas del negocio, la más reciente primero",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "limite": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "CampanasController_previa": {
    "metodo": "GET",
    "ruta": "/v1/campanas/{id}/vista-previa",
    "resumen": "A quién le llegaría esta campaña",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "CampanasController_resultados": {
    "metodo": "GET",
    "ruta": "/v1/campanas/{id}/resultados",
    "resumen": "Cómo le fue: enviados, saltados con motivo, entrega y costo",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "CampanasController_segmentos": {
    "metodo": "GET",
    "ruta": "/v1/campanas/segmentos",
    "resumen": "Segmentos guardados",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "CampanasController_seguir": {
    "metodo": "POST",
    "ruta": "/v1/campanas/{id}/seguir",
    "resumen": "Manda los que quedaron de una campaña a medias",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "CampanasController_vistaPrevia": {
    "metodo": "POST",
    "ruta": "/v1/campanas/segmentos/vista-previa",
    "resumen": "Cuántos son y quiénes se ven, antes de mandar nada",
    "permiso": "automations.manage",
    "modulo": "automations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "filtros": {}
      },
      "additionalProperties": false
    }
  },
  "CamposController_actualizar": {
    "metodo": "PATCH",
    "ruta": "/v1/campos/{id}",
    "resumen": "Cambia la etiqueta, la obligatoriedad, la visibilidad para la IA o las opciones",
    "permiso": "crm.fields.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "label": {
          "type": "string",
          "minLength": 1
        },
        "required": {
          "type": "boolean"
        },
        "visibleIa": {
          "type": "boolean"
        },
        "options": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "CamposController_create": {
    "metodo": "POST",
    "ruta": "/v1/campos",
    "resumen": "Declara un campo personalizado",
    "permiso": "crm.fields.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "entity": {
          "type": "string"
        },
        "label": {
          "type": "string"
        },
        "type": {
          "type": "string"
        },
        "required": {
          "type": "boolean"
        },
        "visibleIa": {
          "type": "boolean"
        },
        "options": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      },
      "additionalProperties": false
    }
  },
  "CamposController_list": {
    "metodo": "GET",
    "ruta": "/v1/campos",
    "resumen": "Campos personalizados declarados",
    "permiso": "crm.contacts.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "entidad": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "CamposController_remove": {
    "metodo": "DELETE",
    "ruta": "/v1/campos/{id}",
    "resumen": "Quita la definición de un campo (no borra lo guardado)",
    "permiso": "crm.fields.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ChannelsController_desconectar": {
    "metodo": "POST",
    "ruta": "/v1/channels/{id}/desconectar",
    "resumen": "Desconecta el canal y libera el cupo del plan (el historial queda)",
    "permiso": "channels.manage",
    "modulo": "channels",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ChannelsController_diagnostico": {
    "metodo": "GET",
    "ruta": "/v1/channels/{id}/diagnostico",
    "resumen": "Por qué este canal no está recibiendo, paso a paso",
    "permiso": "channels.read",
    "modulo": "channels",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ChannelsController_list": {
    "metodo": "GET",
    "ruta": "/v1/channels",
    "resumen": "Cuentas de canal con sus números y calidad",
    "permiso": "channels.read",
    "modulo": "channels",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "archivados": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "ChannelsController_probar": {
    "metodo": "POST",
    "ruta": "/v1/channels/{id}/probar-envio",
    "resumen": "Manda un mensaje de prueba por este canal y dice exactamente qué pasó",
    "permiso": "channels.manage",
    "modulo": "whatsapp",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "telefono": {
          "type": "string",
          "minLength": 1
        }
      },
      "required": [
        "id",
        "telefono"
      ],
      "additionalProperties": false
    }
  },
  "ChannelsController_resume": {
    "metodo": "POST",
    "ruta": "/v1/whatsapp/numbers/{id}/resume",
    "resumen": "Reactiva los envíos del negocio tras una pausa por calidad",
    "permiso": "channels.manage",
    "modulo": "channels",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ConectarWhatsAppController_autorizarHistorial": {
    "metodo": "POST",
    "ruta": "/v1/channels/whatsapp/{id}/historial/autorizar",
    "resumen": "Autoriza leer los últimos 50 chats del número para aprender de ellos",
    "permiso": "channels.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ConectarWhatsAppController_conectar": {
    "metodo": "POST",
    "ruta": "/v1/channels/whatsapp/conectar",
    "resumen": "Conecta a este negocio un número de WhatsApp ya autorizado en Meta",
    "permiso": "channels.manage",
    "modulo": "whatsapp",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "cuenta": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "nombre": {
          "type": "string",
          "maxLength": 80
        },
        "modo": {
          "type": "string",
          "enum": [
            "coexistencia",
            "api"
          ]
        }
      },
      "required": [
        "cuenta"
      ],
      "additionalProperties": false
    }
  },
  "ConectarWhatsAppController_enlace": {
    "metodo": "POST",
    "ruta": "/v1/channels/whatsapp/enlace",
    "resumen": "Crea el enlace para conectar un número de WhatsApp a este negocio",
    "permiso": "channels.manage",
    "modulo": "whatsapp",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "modo": {
          "type": "string",
          "enum": [
            "coexistencia",
            "api"
          ]
        }
      },
      "required": [
        "modo"
      ],
      "additionalProperties": false
    }
  },
  "ConectarWhatsAppController_historial": {
    "metodo": "GET",
    "ruta": "/v1/channels/whatsapp/{id}/historial",
    "resumen": "Estado de la lectura de los chats del número",
    "permiso": "channels.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ConectarWhatsAppController_numeros": {
    "metodo": "GET",
    "ruta": "/v1/channels/whatsapp/numeros",
    "resumen": "Lista los números de WhatsApp listos para conectar a este negocio",
    "permiso": "channels.manage",
    "modulo": "whatsapp",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "ConectarWhatsAppController_retirarHistorial": {
    "metodo": "POST",
    "ruta": "/v1/channels/whatsapp/{id}/historial/retirar",
    "resumen": "Retira la autorización de leer los chats del número",
    "permiso": "channels.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ContactoEmpresaController_asignar": {
    "metodo": "PUT",
    "ruta": "/v1/contacts/{id}/empresa",
    "resumen": "Asigna (o quita) la empresa de un contacto",
    "permiso": "crm.contacts.update",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "companyId": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ]
        }
      },
      "required": [
        "id",
        "companyId"
      ],
      "additionalProperties": false
    }
  },
  "ContactsController_actividades": {
    "metodo": "GET",
    "ruta": "/v1/contacts/activities",
    "resumen": "Actividades pendientes del negocio, lo vencido primero",
    "permiso": "crm.contacts.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "todas": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "incluirHechas": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "ContactsController_actualizar": {
    "metodo": "PATCH",
    "ruta": "/v1/contacts/{id}",
    "resumen": "Corrige el contacto y sus campos propios",
    "permiso": "crm.contacts.update",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "name": {
          "type": [
            "string",
            "null"
          ]
        },
        "email": {
          "type": [
            "string",
            "null"
          ]
        },
        "rut": {
          "type": [
            "string",
            "null"
          ]
        },
        "ownerId": {
          "type": "string"
        },
        "custom": {
          "type": "object",
          "propertyNames": {
            "type": "string"
          },
          "additionalProperties": {}
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ContactsController_crear": {
    "metodo": "POST",
    "ruta": "/v1/contacts/{id}/activities",
    "resumen": "Crea una actividad (llamada, reunión, tarea, nota)",
    "permiso": "crm.activities.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "type": {
          "type": "string",
          "enum": [
            "llamada",
            "reunion",
            "tarea",
            "nota"
          ]
        },
        "title": {
          "type": "string",
          "minLength": 1
        },
        "body": {
          "type": "string"
        },
        "dueAt": {
          "type": "string"
        },
        "dealId": {
          "type": "string"
        }
      },
      "required": [
        "id",
        "type",
        "title"
      ],
      "additionalProperties": false
    }
  },
  "ContactsController_create": {
    "metodo": "POST",
    "ruta": "/v1/contacts",
    "resumen": "Agrega un contacto a mano (nace sin permiso para escribirle)",
    "permiso": "crm.contacts.create",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "phone": {
          "type": "string",
          "minLength": 1
        },
        "name": {
          "type": "string",
          "maxLength": 120
        },
        "email": {
          "type": "string",
          "maxLength": 200,
          "pattern": "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$"
        }
      },
      "required": [
        "phone"
      ],
      "additionalProperties": false
    }
  },
  "ContactsController_exportar": {
    "metodo": "GET",
    "ruta": "/v1/contacts/exportar",
    "resumen": "Exporta los contactos a CSV",
    "permiso": "crm.contacts.export",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "ContactsController_exportarTitular": {
    "metodo": "GET",
    "ruta": "/v1/contacts/{id}/titular",
    "resumen": "Todo lo que tenemos de esta persona, para entregárselo",
    "permiso": "crm.titular.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ContactsController_exportarXlsx": {
    "metodo": "GET",
    "ruta": "/v1/contacts/exportar.xlsx",
    "resumen": "Exporta los contactos a una planilla de Excel",
    "permiso": "crm.contacts.export",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "ContactsController_ficha": {
    "metodo": "GET",
    "ruta": "/v1/contacts/{id}",
    "resumen": "Ficha: contacto, oportunidades y actividades",
    "permiso": "crm.contacts.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ContactsController_importConfirm": {
    "metodo": "POST",
    "ruta": "/v1/contacts/import/confirm",
    "resumen": "Confirma la importación: crea las filas válidas",
    "permiso": "crm.contacts.create",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "csv": {
          "type": "string",
          "minLength": 1
        },
        "mapping": {
          "type": "object",
          "propertyNames": {
            "type": "string"
          },
          "additionalProperties": {
            "type": "string"
          }
        }
      },
      "required": [
        "csv"
      ],
      "additionalProperties": false
    }
  },
  "ContactsController_importPreview": {
    "metodo": "POST",
    "ruta": "/v1/contacts/import/preview",
    "resumen": "Vista previa del CSV: mapeo y validación fila a fila",
    "permiso": "crm.contacts.create",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "csv": {
          "type": "string",
          "minLength": 1
        },
        "mapping": {
          "type": "object",
          "propertyNames": {
            "type": "string"
          },
          "additionalProperties": {
            "type": "string"
          }
        }
      },
      "required": [
        "csv"
      ],
      "additionalProperties": false
    }
  },
  "ContactsController_list": {
    "metodo": "GET",
    "ruta": "/v1/contacts",
    "resumen": "Contactos con búsqueda, filtros y cursor",
    "permiso": "crm.contacts.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "filter[permiso]": {
          "enum": [
            "puede",
            "sin_permiso",
            "baja"
          ],
          "type": "string",
          "description": "Si el negocio le puede escribir primero: puede, sin_permiso o baja.",
          "x-iaxti-en": "query"
        },
        "filter[origen]": {
          "enum": [
            "whatsapp",
            "webchat",
            "importado",
            "manual",
            "instagram",
            "messenger"
          ],
          "type": "string",
          "description": "Por dónde entró el contacto: manual, importado o algún canal.",
          "x-iaxti-en": "query"
        },
        "q": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 100,
          "default": 25,
          "x-iaxti-en": "query"
        },
        "cursor": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "order": {
          "enum": [
            "asc",
            "desc"
          ],
          "type": "string",
          "x-iaxti-en": "query"
        },
        "sort": {
          "enum": [
            "activity",
            "name",
            "phone",
            "origin"
          ],
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "ContactsController_listo": {
    "metodo": "POST",
    "ruta": "/v1/contacts/activities/{activityId}/done",
    "resumen": "Marca la actividad como hecha",
    "permiso": "crm.activities.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "activityId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "activityId"
      ],
      "additionalProperties": false
    }
  },
  "ContactsController_merge": {
    "metodo": "POST",
    "ruta": "/v1/contacts/{id}/merge",
    "resumen": "Fusiona un duplicado en este contacto",
    "permiso": "crm.contacts.merge",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "duplicateId": {
          "type": "string",
          "minLength": 1
        }
      },
      "required": [
        "id",
        "duplicateId"
      ],
      "additionalProperties": false
    }
  },
  "ContactsController_suprimirTitular": {
    "metodo": "POST",
    "ruta": "/v1/contacts/{id}/titular/suprimir",
    "resumen": "Suprime los datos personales por solicitud del titular",
    "permiso": "crm.titular.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "motivo": {
          "type": "string"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_agentMode": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/agent-mode",
    "resumen": "Piloto automático por conversación — jamás por defecto",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "mode": {
          "type": "string",
          "enum": [
            "assist",
            "autonomous",
            "off"
          ]
        }
      },
      "required": [
        "id",
        "mode"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_analisis": {
    "metodo": "GET",
    "ruta": "/v1/conversations/{id}/analisis",
    "resumen": "Resumen, intención y calificación para la ficha",
    "permiso": "conversations.read",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_aplicarAccionSugerida": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/suggestions/{sid}/accion",
    "resumen": "Aplica la acción que el asistente dejó propuesta",
    "permiso": "agents.use",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "sid": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id",
        "sid"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_archivar": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/archivar",
    "resumen": "Archiva una conversación resuelta: sale de la lista, queda buscable",
    "permiso": "conversations.reply",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_asignaciones": {
    "metodo": "GET",
    "ruta": "/v1/conversations/{id}/asignaciones",
    "resumen": "De quién a quién pasó la conversación, con el motivo",
    "permiso": "conversations.read",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_assign": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/assign",
    "resumen": "Asigna o reasigna la conversación, con motivo",
    "permiso": "conversations.assign",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "toOwnerId": {
          "type": "string",
          "minLength": 1
        },
        "reason": {
          "type": "string"
        }
      },
      "required": [
        "id",
        "toOwnerId"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_detail": {
    "metodo": "GET",
    "ruta": "/v1/conversations/{id}",
    "resumen": "Conversación con la ficha mínima del contacto",
    "permiso": "conversations.read",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_dismissSuggestion": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/suggestions/{sid}/dismiss",
    "resumen": "Descarta la sugerencia",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "sid": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id",
        "sid"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_list": {
    "metodo": "GET",
    "ruta": "/v1/conversations",
    "resumen": "Bandeja: lista con filtros, vistas y cursor",
    "permiso": "conversations.read",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "state": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "channel": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "contactId": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "view": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "prioridad": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "cursor": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "limit": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "ConversationsController_messages": {
    "metodo": "GET",
    "ruta": "/v1/conversations/{id}/messages",
    "resumen": "Mensajes de la conversación, más nuevos primero",
    "permiso": "conversations.read",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "limit": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "antesDe": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_prioridad": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/prioridad",
    "resumen": "Sube o baja la prioridad de la conversación — queda auditado",
    "permiso": "conversations.assign",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "prioridad": {
          "type": "string",
          "enum": [
            "baja",
            "normal",
            "alta",
            "urgente"
          ]
        }
      },
      "required": [
        "id",
        "prioridad"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_reply": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/messages",
    "resumen": "Responde en la conversación (la toma si estaba en cola)",
    "permiso": "conversations.reply",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "pausa_ia": {
          "type": "string",
          "enum": [
            "turno",
            "1h",
            "hasta_volver"
          ]
        },
        "body": {
          "type": "string"
        },
        "type": {
          "type": "string"
        },
        "adjuntos": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "key": {
                "type": "string"
              },
              "filename": {
                "type": "string"
              },
              "contentType": {
                "type": "string"
              }
            }
          }
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_retryDelivery": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/messages/{mid}/retry-delivery",
    "resumen": "Recupera el despacho agotado de un mensaje pendiente; no crea otro mensaje",
    "permiso": "conversations.reply",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "mid": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id",
        "mid"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_sendSuggestion": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/suggestions/{sid}/send",
    "resumen": "Envía la sugerencia tal cual — un toque",
    "permiso": "conversations.reply",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "sid": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id",
        "sid"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_state": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/state",
    "resumen": "Cambia el estado (resolver, posponer, reabrir)",
    "permiso": "conversations.resolve",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "state": {
          "type": "string",
          "minLength": 1
        },
        "snoozedUntil": {
          "type": "string"
        }
      },
      "required": [
        "id",
        "state"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_suggestion": {
    "metodo": "GET",
    "ruta": "/v1/conversations/{id}/suggestion",
    "resumen": "La sugerencia vigente del copiloto, o por qué no hay",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "ConversationsController_suggestionFeedback": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/suggestions/{sid}/feedback",
    "resumen": "Pulgar arriba/abajo con motivo — alimenta la evaluación",
    "permiso": "agents.use",
    "modulo": "agents",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "sid": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "feedback": {
          "type": "string",
          "enum": [
            "up",
            "down"
          ]
        },
        "reason": {
          "type": "string"
        }
      },
      "required": [
        "id",
        "sid",
        "feedback"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_agregarEtapa": {
    "metodo": "POST",
    "ruta": "/v1/pipelines/{id}/etapas",
    "resumen": "Agrega una etapa antes del cierre",
    "permiso": "crm.pipelines.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "name": {
          "type": "string"
        },
        "expectedDays": {
          "type": "number"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_borrarEtapa": {
    "metodo": "DELETE",
    "ruta": "/v1/etapas/{id}",
    "resumen": "Borra una etapa vacía",
    "permiso": "crm.pipelines.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_crearPipeline": {
    "metodo": "POST",
    "ruta": "/v1/pipelines",
    "resumen": "Crea un embudo con sus etapas. Necesita al menos una etapa abierta (open), una ganada (won) y una perdida (lost).",
    "permiso": "crm.pipelines.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1
        },
        "vertical": {
          "type": "string"
        },
        "stages": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "name": {
                "type": "string",
                "minLength": 1
              },
              "type": {
                "type": "string",
                "enum": [
                  "open",
                  "won",
                  "lost"
                ]
              },
              "probability": {
                "type": "integer",
                "minimum": 0,
                "maximum": 100
              },
              "expectedDays": {
                "type": "integer",
                "minimum": 0,
                "maximum": 9007199254740991
              }
            },
            "required": [
              "name",
              "type"
            ]
          }
        }
      },
      "required": [
        "name",
        "stages"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_create": {
    "metodo": "POST",
    "ruta": "/v1/deals",
    "resumen": "Crea una oportunidad (el copiloto la sugiere, el humano decide)",
    "permiso": "crm.deals.create",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "contactId": {
          "type": "string",
          "minLength": 1
        },
        "title": {
          "type": "string",
          "minLength": 1
        },
        "pipelineId": {
          "type": "string"
        },
        "value": {
          "type": "number"
        }
      },
      "required": [
        "contactId",
        "title"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_editarEtapa": {
    "metodo": "PUT",
    "ruta": "/v1/etapas/{id}",
    "resumen": "Renombra la etapa o ajusta su probabilidad y días",
    "permiso": "crm.pipelines.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "name": {
          "type": "string"
        },
        "probability": {
          "anyOf": [
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ]
        },
        "expectedDays": {
          "anyOf": [
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ]
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_embudo": {
    "metodo": "GET",
    "ruta": "/v1/pipelines/{id}/embudo",
    "resumen": "Conversión etapa por etapa, ciclo de venta y dónde se cae",
    "permiso": "crm.deals.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "from": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "to": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "owner": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_etapasDe": {
    "metodo": "GET",
    "ruta": "/v1/deals/{id}/etapas",
    "resumen": "Cada movimiento de etapa con su motivo y si fue hacia atrás",
    "permiso": "crm.deals.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_ficha": {
    "metodo": "GET",
    "ruta": "/v1/deals/{id}",
    "resumen": "Una oportunidad con su historia, sus pendientes y lo que hizo el asistente",
    "permiso": "crm.deals.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_filters": {
    "metodo": "GET",
    "ruta": "/v1/saved-filters",
    "resumen": "Filtros guardados del usuario",
    "permiso": "crm.deals.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "view": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "DealsController_list": {
    "metodo": "GET",
    "ruta": "/v1/deals",
    "resumen": "Oportunidades con filtros y cursor",
    "permiso": "crm.deals.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "pipelineId": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "stageId": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "status": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "owner": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "tag": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "valueClpMin": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "valueClpMax": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "customKey": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "customValue": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "sort": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "order": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "cursor": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "limit": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "DealsController_lossReasons": {
    "metodo": "GET",
    "ruta": "/v1/loss-reasons",
    "resumen": "Motivos de pérdida configurados",
    "permiso": "crm.deals.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "DealsController_move": {
    "metodo": "POST",
    "ruta": "/v1/deals/{id}/stage",
    "resumen": "Mueve la oportunidad de etapa (motivo al retroceder)",
    "permiso": "crm.deals.update",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "stageId": {
          "type": "string",
          "minLength": 1
        },
        "reason": {
          "type": "string"
        },
        "lostReasonId": {
          "type": "string"
        }
      },
      "required": [
        "id",
        "stageId"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_pipelines": {
    "metodo": "GET",
    "ruta": "/v1/pipelines",
    "resumen": "Pipelines del negocio con sus etapas",
    "permiso": "crm.deals.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "DealsController_remove": {
    "metodo": "DELETE",
    "ruta": "/v1/saved-filters/{id}",
    "resumen": "Borra un filtro guardado propio",
    "permiso": "crm.deals.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_renombrarPipeline": {
    "metodo": "PUT",
    "ruta": "/v1/pipelines/{id}",
    "resumen": "Renombra el pipeline",
    "permiso": "crm.pipelines.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "name": {
          "type": "string"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_reordenar": {
    "metodo": "PUT",
    "ruta": "/v1/pipelines/{id}/orden",
    "resumen": "Reordena las etapas abiertas",
    "permiso": "crm.pipelines.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "stageIds": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_resumen": {
    "metodo": "GET",
    "ruta": "/v1/deals/resumen",
    "resumen": "Cuántas oportunidades y cuánto dinero hay en cada etapa, y lo ganado este mes contra el mes anterior a la misma fecha",
    "permiso": "crm.deals.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "pipelineId": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "required": [
        "pipelineId"
      ],
      "additionalProperties": false
    }
  },
  "DealsController_save": {
    "metodo": "POST",
    "ruta": "/v1/saved-filters",
    "resumen": "Guarda (o actualiza) un filtro con nombre",
    "permiso": "crm.deals.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1
        },
        "view": {
          "type": "string"
        },
        "filters": {
          "type": "object",
          "propertyNames": {
            "type": "string"
          },
          "additionalProperties": {}
        }
      },
      "required": [
        "name"
      ],
      "additionalProperties": false
    }
  },
  "DemoController_noExiste": {
    "metodo": "GET",
    "ruta": "/v1/demo/no-existe/{id}",
    "resumen": "Demostración del formato de error",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "DemoController_protegido": {
    "metodo": "GET",
    "ruta": "/v1/demo/protegido",
    "resumen": "Demostración de @RequireModule + @RequirePermission",
    "permiso": "audit.read",
    "modulo": "audit",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "DifusionController_enviar": {
    "metodo": "POST",
    "ruta": "/v1/conversations/difusion",
    "resumen": "Envía la difusión de la previsualización, un mensaje por destinatario",
    "permiso": "conversations.broadcast",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "previaId": {
          "type": "string",
          "format": "uuid",
          "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
        }
      },
      "required": [
        "previaId"
      ],
      "additionalProperties": false
    }
  },
  "DifusionController_previa": {
    "metodo": "POST",
    "ruta": "/v1/conversations/difusion/previa",
    "resumen": "A quién le llegaría: conteo, muestra y quienes quedan fuera, sin mandar nada",
    "permiso": "conversations.broadcast",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "texto": {
          "type": "string",
          "minLength": 1
        },
        "filtro": {
          "type": "object",
          "properties": {
            "estado": {
              "type": "string"
            },
            "etiquetaId": {
              "type": "string"
            }
          }
        }
      },
      "required": [
        "texto"
      ],
      "additionalProperties": false
    }
  },
  "DifusionController_reintentar": {
    "metodo": "POST",
    "ruta": "/v1/conversations/difusion/{id}/reintentar",
    "resumen": "Reintenta los fallidos sin repetirle a quien ya recibió",
    "permiso": "conversations.broadcast",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "DifusionController_resultado": {
    "metodo": "GET",
    "ruta": "/v1/conversations/difusion/{id}",
    "resumen": "Qué pasó con cada destinatario: estado de entrega y motivo del fallo",
    "permiso": "conversations.broadcast",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "EmpresasController_archive": {
    "metodo": "DELETE",
    "ruta": "/v1/empresas/{id}",
    "resumen": "Archiva una empresa (no se borra)",
    "permiso": "crm.companies.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "EmpresasController_create": {
    "metodo": "POST",
    "ruta": "/v1/empresas",
    "resumen": "Crea una empresa",
    "permiso": "crm.companies.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string"
        },
        "rut": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ]
        },
        "custom": {
          "type": "object",
          "additionalProperties": true
        }
      },
      "required": [
        "name"
      ],
      "additionalProperties": false
    }
  },
  "EmpresasController_get": {
    "metodo": "GET",
    "ruta": "/v1/empresas/{id}",
    "resumen": "La ficha de una empresa con sus contactos",
    "permiso": "crm.companies.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "EmpresasController_list": {
    "metodo": "GET",
    "ruta": "/v1/empresas",
    "resumen": "Lista las empresas del negocio",
    "permiso": "crm.companies.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "buscar": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "archivadas": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "EmpresasController_update": {
    "metodo": "PUT",
    "ruta": "/v1/empresas/{id}",
    "resumen": "Edita una empresa",
    "permiso": "crm.companies.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "name": {
          "type": "string"
        },
        "rut": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ]
        },
        "custom": {
          "type": "object",
          "additionalProperties": true
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "EquipoController_addNote": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/notes",
    "resumen": "Agrega una nota interna con menciones",
    "permiso": "conversations.notes",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "body": {
          "type": "string",
          "minLength": 1
        },
        "mentions": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      },
      "required": [
        "id",
        "body"
      ],
      "additionalProperties": false
    }
  },
  "EquipoController_limitesDeAdjunto": {
    "metodo": "GET",
    "ruta": "/v1/conversations/{id}/attachments/limites",
    "resumen": "Qué puede adjuntar esta conversación: tipos aceptados y peso máximo",
    "permiso": "conversations.reply",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "EquipoController_notes": {
    "metodo": "GET",
    "ruta": "/v1/conversations/{id}/notes",
    "resumen": "Notas internas de la conversación (solo equipo)",
    "permiso": "conversations.notes",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "EquipoController_presignDownload": {
    "metodo": "GET",
    "ruta": "/v1/attachments/url",
    "resumen": "URL prefirmada para bajar un adjunto del tenant",
    "permiso": "conversations.read",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "key": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "EquipoController_presignUpload": {
    "metodo": "POST",
    "ruta": "/v1/conversations/{id}/attachments",
    "resumen": "URL prefirmada para subir un adjunto a R2 (por tenant)",
    "permiso": "conversations.reply",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "filename": {
          "type": "string",
          "minLength": 1
        },
        "contentType": {
          "type": "string",
          "minLength": 1
        },
        "sizeBytes": {
          "type": "integer",
          "exclusiveMinimum": 0,
          "maximum": 9007199254740991
        }
      },
      "required": [
        "id",
        "filename",
        "contentType",
        "sizeBytes"
      ],
      "additionalProperties": false
    }
  },
  "EquipoController_search": {
    "metodo": "GET",
    "ruta": "/v1/search",
    "resumen": "Búsqueda de texto completo en mensajes y notas",
    "permiso": "conversations.read",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "q": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "limit": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "EquipoUsuariosController_cancelar": {
    "metodo": "DELETE",
    "ruta": "/v1/equipo/invitaciones/{id}",
    "resumen": "Cancela una invitación pendiente",
    "permiso": "users.invite",
    "modulo": "identity",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "EquipoUsuariosController_equipo": {
    "metodo": "GET",
    "ruta": "/v1/equipo",
    "resumen": "Quién tiene acceso al negocio y con qué rol",
    "permiso": "users.read",
    "modulo": "identity",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "EquipoUsuariosController_invitar": {
    "metodo": "POST",
    "ruta": "/v1/equipo/invitaciones",
    "resumen": "Invita a alguien con un rol",
    "permiso": "users.invite",
    "modulo": "identity",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "email": {
          "type": "string",
          "pattern": "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$"
        },
        "rol": {
          "type": "string"
        }
      },
      "required": [
        "email"
      ],
      "additionalProperties": false
    }
  },
  "EquipoUsuariosController_quitar": {
    "metodo": "DELETE",
    "ruta": "/v1/equipo/miembros/{userId}",
    "resumen": "Quita el acceso de una persona (su historial queda)",
    "permiso": "users.manage",
    "modulo": "identity",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "userId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "userId"
      ],
      "additionalProperties": false
    }
  },
  "GoogleCalendarController_completar": {
    "metodo": "POST",
    "ruta": "/v1/agenda/google/completar",
    "resumen": "Canjear una vez el consentimiento de Google para mi negocio",
    "permiso": "calendar.connect",
    "modulo": "calendar",
    "soloSesion": true,
    "argumentos": {
      "type": "object",
      "properties": {
        "state": {
          "type": "string",
          "pattern": "^[A-Za-z0-9_-]{43}$"
        },
        "nonce": {
          "type": "string",
          "pattern": "^[A-Za-z0-9_-]{43}$"
        },
        "verifier": {
          "type": "string",
          "pattern": "^[A-Za-z0-9._~-]{43,128}$"
        },
        "code": {
          "type": "string",
          "minLength": 1,
          "maxLength": 8192,
          "pattern": "^[^\\r\\n\\0]+$"
        }
      },
      "required": [
        "state",
        "nonce",
        "verifier",
        "code"
      ],
      "additionalProperties": false
    }
  },
  "GoogleCalendarController_estado": {
    "metodo": "GET",
    "ruta": "/v1/agenda/google",
    "resumen": "Estado de mi conexión con Google Calendar",
    "permiso": "calendar.read",
    "modulo": "calendar",
    "soloSesion": true,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "GoogleCalendarController_iniciar": {
    "metodo": "POST",
    "ruta": "/v1/agenda/google/iniciar",
    "resumen": "Iniciar consentimiento personal de Google con PKCE",
    "permiso": "calendar.connect",
    "modulo": "calendar",
    "soloSesion": true,
    "argumentos": {
      "type": "object",
      "properties": {
        "challenge": {
          "type": "string",
          "pattern": "^[A-Za-z0-9_-]{43}$"
        }
      },
      "required": [
        "challenge"
      ],
      "additionalProperties": false
    }
  },
  "GoogleCalendarController_revocar": {
    "metodo": "POST",
    "ruta": "/v1/agenda/google/revocar",
    "resumen": "Revocar los permisos de esta cuenta Google concedidos a la aplicación",
    "permiso": "calendar.connect",
    "modulo": "calendar",
    "soloSesion": true,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "GoogleCalendarWebhookController_recibir": {
    "metodo": "POST",
    "ruta": "/webhooks/google/calendar",
    "resumen": "Notificación Google Calendar: validar canal, encolar y responder",
    "permiso": null,
    "modulo": "calendar",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "HealthController_health": {
    "metodo": "GET",
    "ruta": "/health",
    "resumen": "",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "HealthController_modules": {
    "metodo": "GET",
    "ruta": "/health/modules",
    "resumen": "",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "HealthController_ready": {
    "metodo": "GET",
    "ruta": "/ready",
    "resumen": "",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "InvitacionesController_aceptar": {
    "metodo": "POST",
    "ruta": "/v1/invitaciones/{token}/aceptar",
    "resumen": "Canjea una invitación y entra al negocio",
    "permiso": null,
    "modulo": null,
    "soloSesion": true,
    "argumentos": {
      "type": "object",
      "properties": {
        "token": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "token"
      ],
      "additionalProperties": false
    }
  },
  "KnowledgeController_add": {
    "metodo": "POST",
    "ruta": "/v1/knowledge/sources",
    "resumen": "Agrega una fuente (texto, FAQ, catálogo CSV o URL) y la indexa",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "kind": {
          "type": "string",
          "enum": [
            "texto",
            "url",
            "faq",
            "catalogo"
          ]
        },
        "name": {
          "type": "string"
        },
        "content": {
          "type": "string"
        },
        "url": {
          "type": "string"
        },
        "validUntil": {
          "type": "string"
        }
      },
      "required": [
        "kind"
      ],
      "additionalProperties": false
    }
  },
  "KnowledgeController_aprobar": {
    "metodo": "POST",
    "ruta": "/v1/knowledge/sources/{id}/aprobar",
    "resumen": "Aprueba lo aprendido de los chats y lo indexa para el asistente",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "KnowledgeController_crearDesdePdf": {
    "metodo": "POST",
    "ruta": "/v1/knowledge/sources/pdf",
    "resumen": "Registra e indexa un PDF ya subido",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "key": {
          "type": "string",
          "minLength": 1
        },
        "name": {
          "type": "string"
        },
        "validUntil": {
          "type": "string"
        }
      },
      "required": [
        "key"
      ],
      "additionalProperties": false
    }
  },
  "KnowledgeController_descartarEntrada": {
    "metodo": "DELETE",
    "ruta": "/v1/knowledge/sources/{id}/entradas/{entradaId}",
    "resumen": "Descarta una entrada aprendida: no entrará al conocimiento",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "entradaId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id",
        "entradaId"
      ],
      "additionalProperties": false
    }
  },
  "KnowledgeController_destinoDelPdf": {
    "metodo": "POST",
    "ruta": "/v1/knowledge/sources/pdf/destino",
    "resumen": "URL prefirmada para subir un PDF del conocimiento",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "filename": {
          "type": "string",
          "minLength": 1
        },
        "sizeBytes": {
          "type": "integer",
          "exclusiveMinimum": 0,
          "maximum": 9007199254740991
        }
      },
      "required": [
        "filename",
        "sizeBytes"
      ],
      "additionalProperties": false
    }
  },
  "KnowledgeController_editarEntrada": {
    "metodo": "PATCH",
    "ruta": "/v1/knowledge/sources/{id}/entradas/{entradaId}",
    "resumen": "Corrige una entrada aprendida antes de aprobarla",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "entradaId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "respuesta": {
          "type": "string",
          "minLength": 1,
          "maxLength": 800
        },
        "tipo": {
          "type": "string",
          "enum": [
            "precio",
            "horario",
            "servicio",
            "despacho",
            "pago",
            "otro"
          ]
        }
      },
      "required": [
        "id",
        "entradaId"
      ],
      "additionalProperties": false
    }
  },
  "KnowledgeController_entradas": {
    "metodo": "GET",
    "ruta": "/v1/knowledge/sources/{id}/entradas",
    "resumen": "Las entradas aprendidas de los chats, para revisarlas",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "KnowledgeController_importarMarkdown": {
    "metodo": "POST",
    "ruta": "/v1/knowledge/sources/markdown",
    "resumen": "Importa varios archivos markdown como fuentes",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "archivos": {
          "minItems": 1,
          "maxItems": 50,
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "nombre": {
                "type": "string",
                "minLength": 1
              },
              "contenido": {
                "type": "string",
                "maxLength": 200000
              }
            },
            "required": [
              "nombre",
              "contenido"
            ]
          }
        },
        "validUntil": {
          "type": "string"
        }
      },
      "required": [
        "archivos"
      ],
      "additionalProperties": false
    }
  },
  "KnowledgeController_products": {
    "metodo": "GET",
    "ruta": "/v1/knowledge/products",
    "resumen": "La tool get_product: precio y stock como campos",
    "permiso": "knowledge.read",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "q": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "KnowledgeController_reindex": {
    "metodo": "POST",
    "ruta": "/v1/knowledge/sources/{id}/reindex",
    "resumen": "Re-indexa la fuente (tras cambiarla)",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "KnowledgeController_remove": {
    "metodo": "DELETE",
    "ruta": "/v1/knowledge/sources/{id}",
    "resumen": "Elimina la fuente y todo su índice",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "KnowledgeController_search": {
    "metodo": "GET",
    "ruta": "/v1/knowledge/search",
    "resumen": "Prueba qué encontraría la IA (con su cita)",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "q": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "KnowledgeController_sources": {
    "metodo": "GET",
    "ruta": "/v1/knowledge/sources",
    "resumen": "Las fuentes de conocimiento del negocio",
    "permiso": "knowledge.manage",
    "modulo": "knowledge",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "McpController_rpc": {
    "metodo": "POST",
    "ruta": "/v1/mcp",
    "resumen": "Servidor MCP: las funciones del producto para una IA de afuera",
    "permiso": "agents.use",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "MeController_accesoDeModulos": {
    "metodo": "GET",
    "ruta": "/v1/me/modules/acceso",
    "resumen": "Acceso del tenant a cada módulo según su plan",
    "permiso": "tenant.read",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "MeController_exportacion": {
    "metodo": "GET",
    "ruta": "/v1/me/exportacion",
    "resumen": "Exportación completa de los datos del negocio",
    "permiso": "tenant.settings",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "MeController_exportacionZip": {
    "metodo": "GET",
    "ruta": "/v1/me/exportacion.zip",
    "resumen": "La exportación del negocio, en un zip con sus archivos",
    "permiso": "tenant.settings",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "MeController_me": {
    "metodo": "GET",
    "ruta": "/v1/me",
    "resumen": "Usuario de la sesión y sus negocios",
    "permiso": null,
    "modulo": null,
    "soloSesion": true,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "MeController_modules": {
    "metodo": "GET",
    "ruta": "/v1/me/modules",
    "resumen": "OBSOLETA: usa GET /modules/catalogo. Catálogo global, no por tenant",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "ModulesController_catalogo": {
    "metodo": "GET",
    "ruta": "/v1/modules/catalogo",
    "resumen": "Catálogo global de módulos del despliegue, con navegación y widgets",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "NotificationsController_clavePush": {
    "metodo": "GET",
    "ruta": "/v1/notifications/push/clave",
    "resumen": "La llave pública VAPID para suscribirse",
    "permiso": "notifications.manage_own",
    "modulo": "notifications",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "NotificationsController_desuscribirPush": {
    "metodo": "DELETE",
    "ruta": "/v1/notifications/push",
    "resumen": "Este navegador deja de recibir push",
    "permiso": "notifications.manage_own",
    "modulo": "notifications",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "endpoint": {
          "type": "string",
          "minLength": 1
        }
      },
      "required": [
        "endpoint"
      ],
      "additionalProperties": false
    }
  },
  "NotificationsController_list": {
    "metodo": "GET",
    "ruta": "/v1/notifications",
    "resumen": "Mis avisos, con el contador de no leídos",
    "permiso": "notifications.manage_own",
    "modulo": "notifications",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "NotificationsController_prefs": {
    "metodo": "GET",
    "ruta": "/v1/notifications/preferences",
    "resumen": "Mis preferencias por tipo y canal",
    "permiso": "notifications.manage_own",
    "modulo": "notifications",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "NotificationsController_read": {
    "metodo": "POST",
    "ruta": "/v1/notifications/read",
    "resumen": "Marca leídos (ids concretos, o todos)",
    "permiso": "notifications.manage_own",
    "modulo": "notifications",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "ids": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      },
      "additionalProperties": false
    }
  },
  "NotificationsController_saludPush": {
    "metodo": "GET",
    "ruta": "/v1/notifications/push/salud",
    "resumen": "Si tus avisos están llegando, dispositivo por dispositivo",
    "permiso": "notifications.manage_own",
    "modulo": "notifications",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "NotificationsController_setPref": {
    "metodo": "PUT",
    "ruta": "/v1/notifications/preferences",
    "resumen": "Guarda una preferencia (las críticas no se apagan)",
    "permiso": "notifications.manage_own",
    "modulo": "notifications",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "enum": [
            "conversacion_sin_dueno",
            "sla_vencido",
            "mencion",
            "tarea_vencida",
            "cuota_ia",
            "calidad_numero",
            "pago_recibido",
            "estado_cuenta",
            "cupo_del_canal",
            "aprendizaje_listo"
          ]
        },
        "campana": {
          "type": "boolean"
        },
        "correo": {
          "type": "boolean"
        },
        "push": {
          "type": "boolean"
        },
        "whatsapp": {
          "type": "boolean"
        }
      },
      "required": [
        "type"
      ],
      "additionalProperties": false
    }
  },
  "NotificationsController_suscribirPush": {
    "metodo": "POST",
    "ruta": "/v1/notifications/push",
    "resumen": "Registra este navegador para recibir push",
    "permiso": "notifications.manage_own",
    "modulo": "notifications",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "endpoint": {
          "type": "string",
          "minLength": 1
        },
        "keys": {
          "type": "object",
          "properties": {
            "p256dh": {
              "type": "string",
              "minLength": 1
            },
            "auth": {
              "type": "string",
              "minLength": 1
            }
          },
          "required": [
            "p256dh",
            "auth"
          ]
        }
      },
      "required": [
        "endpoint",
        "keys"
      ],
      "additionalProperties": false
    }
  },
  "OnboardingController_estado": {
    "metodo": "GET",
    "ruta": "/v1/onboarding",
    "resumen": "En qué paso va la puesta en marcha y qué falta",
    "permiso": "tenant.settings",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "OnboardingRegistrationController_business": {
    "metodo": "GET",
    "ruta": "/v1/onboarding/negocio",
    "resumen": "Descripción y prueba del negocio para retomar la puesta en marcha",
    "permiso": "tenant.settings",
    "modulo": "organizations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "OnboardingRegistrationController_costs": {
    "metodo": "GET",
    "ruta": "/v1/onboarding/costos",
    "resumen": "Consumo registrado de Meta e IA sin crear cobros ni suscripción",
    "permiso": "tenant.billing",
    "modulo": "billing",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "OnboardingRegistrationController_register": {
    "metodo": "POST",
    "ruta": "/v1/onboarding/registro",
    "resumen": "Crea una sola vez el negocio inicial de la sesión",
    "permiso": null,
    "modulo": "organizations",
    "soloSesion": true,
    "argumentos": {
      "type": "object",
      "properties": {
        "displayName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "description": {
          "type": "string",
          "minLength": 10,
          "maxLength": 4000
        },
        "vertical": {
          "type": "string",
          "enum": [
            "belleza",
            "salud",
            "inmobiliaria",
            "retail",
            "servicios",
            "otro"
          ]
        }
      },
      "required": [
        "displayName",
        "name",
        "description",
        "vertical"
      ],
      "additionalProperties": false
    }
  },
  "PaymentsController_addProvider": {
    "metodo": "POST",
    "ruta": "/v1/payments/providers",
    "resumen": "Conecta un proveedor (credenciales POR REFERENCIA)",
    "permiso": "payments.manage_providers",
    "modulo": "payments",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "kind": {
          "type": "string",
          "enum": [
            "flow",
            "webpay",
            "mercadopago",
            "simulado"
          ]
        },
        "name": {
          "type": "string"
        },
        "credentialRef": {
          "type": "string"
        },
        "webhookSecretRef": {
          "type": "string"
        },
        "mode": {
          "type": "string"
        }
      },
      "required": [
        "kind"
      ],
      "additionalProperties": false
    }
  },
  "PaymentsController_ajustes": {
    "metodo": "GET",
    "ruta": "/v1/payments/ajustes",
    "resumen": "El tope de monto para quien cobra con límite",
    "permiso": "tenant.settings",
    "modulo": "payments",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PaymentsController_cancel": {
    "metodo": "POST",
    "ruta": "/v1/payments/links/{id}/cancel",
    "resumen": "Cancela un link no pagado",
    "permiso": "payments.create_link",
    "modulo": "payments",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PaymentsController_createLink": {
    "metodo": "POST",
    "ruta": "/v1/payments/links",
    "resumen": "Crea el link (monto de la oportunidad o escrito) y lo manda al chat",
    "permiso": "payments.create_link",
    "modulo": "payments",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "conversationId": {
          "type": "string"
        },
        "dealId": {
          "type": "string"
        },
        "amountClp": {
          "type": "number"
        },
        "concept": {
          "type": "string"
        },
        "providerId": {
          "type": "string"
        },
        "expiresHours": {
          "type": "number"
        }
      },
      "additionalProperties": false
    }
  },
  "PaymentsController_guardarAjustes": {
    "metodo": "PUT",
    "ruta": "/v1/payments/ajustes",
    "resumen": "Guarda el tope de monto para quien cobra con límite",
    "permiso": "tenant.settings",
    "modulo": "payments",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PaymentsController_links": {
    "metodo": "GET",
    "ruta": "/v1/payments/links",
    "resumen": "Los links del tenant (filtrables por conversación u oportunidad)",
    "permiso": "payments.read",
    "modulo": "payments",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "conversationId": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "dealId": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "PaymentsController_providers": {
    "metodo": "GET",
    "ruta": "/v1/payments/providers",
    "resumen": "Los proveedores de pago del tenant",
    "permiso": "payments.manage_providers",
    "modulo": "payments",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PaymentWebhooksController_recibir": {
    "metodo": "POST",
    "ruta": "/webhooks/payments/{providerId}",
    "resumen": "Webhook del proveedor de pagos: firma, cola y 200",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "providerId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "providerId"
      ],
      "additionalProperties": false
    }
  },
  "PlantillasController_create": {
    "metodo": "POST",
    "ruta": "/v1/plantillas",
    "resumen": "Crea una plantilla en borrador",
    "permiso": "whatsapp.templates.manage",
    "modulo": "whatsapp",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PlantillasController_enviar": {
    "metodo": "POST",
    "ruta": "/v1/plantillas/{id}/enviar",
    "resumen": "Envía la plantilla a una conversación (fuera de ventana incluido)",
    "permiso": "conversations.reply",
    "modulo": "whatsapp",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "conversationId": {
          "type": "string",
          "minLength": 1
        },
        "valores": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      },
      "required": [
        "id",
        "conversationId"
      ],
      "additionalProperties": false
    }
  },
  "PlantillasController_list": {
    "metodo": "GET",
    "ruta": "/v1/plantillas",
    "resumen": "Plantillas del negocio y su estado",
    "permiso": "conversations.reply",
    "modulo": "whatsapp",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "estado": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "PlantillasController_revision": {
    "metodo": "POST",
    "ruta": "/v1/plantillas/{id}/revision",
    "resumen": "Manda la plantilla a revisión de Meta",
    "permiso": "whatsapp.templates.manage",
    "modulo": "whatsapp",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlantillasController_update": {
    "metodo": "PUT",
    "ruta": "/v1/plantillas/{id}",
    "resumen": "Corrige una plantilla en borrador o rechazada",
    "permiso": "whatsapp.templates.manage",
    "modulo": "whatsapp",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlatformAuditController_export": {
    "metodo": "GET",
    "ruta": "/v1/platform/audit/export",
    "resumen": "Exporta el libro global (o el de un tenant), COMPLETO para el rango pedido y firmado",
    "permiso": "platform.audit",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "format": {
          "enum": [
            "csv",
            "json"
          ],
          "type": "string",
          "description": "csv por omisión.",
          "x-iaxti-en": "query"
        },
        "actor": {
          "type": "string",
          "description": "Quién lo hizo: id de usuario o de API key.",
          "x-iaxti-en": "query"
        },
        "actorKind": {
          "enum": [
            "user",
            "apikey",
            "system"
          ],
          "type": "string",
          "description": "user, apikey o system.",
          "x-iaxti-en": "query"
        },
        "action": {
          "type": "string",
          "description": "La acción, como `crm.contact.update`.",
          "x-iaxti-en": "query"
        },
        "resource": {
          "type": "string",
          "description": "El tipo de objeto: contact, deal, payment_link…",
          "x-iaxti-en": "query"
        },
        "ip": {
          "type": "string",
          "description": "Desde qué IP.",
          "x-iaxti-en": "query"
        },
        "result": {
          "enum": [
            "ok",
            "denied"
          ],
          "type": "string",
          "description": "ok o denied.",
          "x-iaxti-en": "query"
        },
        "from": {
          "type": "string",
          "description": "Desde cuándo, AAAA-MM-DD.",
          "x-iaxti-en": "query"
        },
        "to": {
          "type": "string",
          "description": "Hasta cuándo, AAAA-MM-DD (inclusive).",
          "x-iaxti-en": "query"
        },
        "cursor": {
          "type": "string",
          "description": "Desde dónde seguir. MANDALO VACÍO para pedir la primera página: con el parámetro presente la respuesta es `{ entries, nextCursor }` en vez del array, y `nextCursor` en null significa que no hay más. Sin el parámetro, la respuesta es el array de siempre y se corta en `limit` sin decirlo.",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "PlatformAuditController_search": {
    "metodo": "GET",
    "ruta": "/v1/platform/audit",
    "resumen": "El libro de TODOS los tenants, con filtros",
    "permiso": "platform.audit",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "actor": {
          "type": "string",
          "description": "Quién lo hizo: id de usuario o de API key.",
          "x-iaxti-en": "query"
        },
        "actorKind": {
          "enum": [
            "user",
            "apikey",
            "system"
          ],
          "type": "string",
          "description": "user, apikey o system.",
          "x-iaxti-en": "query"
        },
        "action": {
          "type": "string",
          "description": "La acción, como `crm.contact.update`.",
          "x-iaxti-en": "query"
        },
        "resource": {
          "type": "string",
          "description": "El tipo de objeto: contact, deal, payment_link…",
          "x-iaxti-en": "query"
        },
        "ip": {
          "type": "string",
          "description": "Desde qué IP.",
          "x-iaxti-en": "query"
        },
        "result": {
          "enum": [
            "ok",
            "denied"
          ],
          "type": "string",
          "description": "ok o denied.",
          "x-iaxti-en": "query"
        },
        "from": {
          "type": "string",
          "description": "Desde cuándo, AAAA-MM-DD.",
          "x-iaxti-en": "query"
        },
        "to": {
          "type": "string",
          "description": "Hasta cuándo, AAAA-MM-DD (inclusive).",
          "x-iaxti-en": "query"
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 100,
          "description": "Cuántas entradas, hasta 100.",
          "x-iaxti-en": "query"
        },
        "cursor": {
          "type": "string",
          "description": "Desde dónde seguir. MANDALO VACÍO para pedir la primera página: con el parámetro presente la respuesta es `{ entries, nextCursor }` en vez del array, y `nextCursor` en null significa que no hay más. Sin el parámetro, la respuesta es el array de siempre y se corta en `limit` sin decirlo.",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "PlatformAuditController_verify": {
    "metodo": "POST",
    "ruta": "/v1/platform/audit/verify",
    "resumen": "Verifica la cadena de hash de un tenant cualquiera",
    "permiso": "platform.audit",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "tenantId": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "required": [
        "tenantId"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_agenteGeneral": {
    "metodo": "GET",
    "ruta": "/v1/platform/agente-general",
    "resumen": "El Agente General: corridas, costo, errores y su interruptor",
    "permiso": "platform.ai",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "tenantId": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "limite": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "PlatformController_ampliacionDeIa": {
    "metodo": "PUT",
    "ruta": "/v1/platform/tenants/{id}/ampliacion-ia",
    "resumen": "Cargo mensual por ampliación de IA contratada (CLP)",
    "permiso": "platform.plans",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "montoClp": {
          "anyOf": [
            {
              "type": "integer",
              "exclusiveMinimum": 0,
              "maximum": 9007199254740991
            },
            {
              "type": "null"
            }
          ]
        }
      },
      "required": [
        "id",
        "montoClp"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_apagarAgente": {
    "metodo": "POST",
    "ruta": "/v1/platform/agente-general/apagar",
    "resumen": "Apaga la configuración por conversación (global o de un negocio)",
    "permiso": "platform.ai",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "tenantId": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ]
        },
        "motivo": {
          "type": "string"
        }
      },
      "additionalProperties": false
    }
  },
  "PlatformController_apiQuota": {
    "metodo": "PUT",
    "ruta": "/v1/platform/tenants/{id}/api-quota",
    "resumen": "Override de cuota mensual de API por tenant",
    "permiso": "platform.plans",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "requestsMonth": {
          "anyOf": [
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ]
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_apiUsage": {
    "metodo": "GET",
    "ruta": "/v1/platform/api-usage",
    "resumen": "Consumo de API por tenant (mes en curso)",
    "permiso": "platform.plans",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PlatformController_cambiarDefectoDeIa": {
    "metodo": "PUT",
    "ruta": "/v1/platform/ia/defectos/{tarea}",
    "resumen": "Cambia el proveedor y modelo por defecto de una tarea",
    "permiso": "platform.plans",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "tarea": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "provider": {
          "type": "string",
          "enum": [
            "openai",
            "google"
          ]
        },
        "model": {
          "type": "string",
          "minLength": 1
        },
        "esfuerzo": {
          "anyOf": [
            {
              "type": "string",
              "enum": [
                "minimo",
                "bajo",
                "medio",
                "alto"
              ]
            },
            {
              "type": "null"
            }
          ]
        }
      },
      "required": [
        "tarea",
        "provider",
        "model"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_createTenant": {
    "metodo": "POST",
    "ruta": "/v1/platform/tenants",
    "resumen": "Crea un tenant (nace en prueba)",
    "permiso": "platform.tenants",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string"
        },
        "plan": {
          "type": "string"
        },
        "rubro": {
          "type": "string"
        }
      },
      "additionalProperties": false
    }
  },
  "PlatformController_defectosDeIa": {
    "metodo": "GET",
    "ruta": "/v1/platform/ia/defectos",
    "resumen": "Proveedor y modelo por tarea de la plataforma",
    "permiso": "platform.plans",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PlatformController_encenderAgente": {
    "metodo": "POST",
    "ruta": "/v1/platform/agente-general/encender",
    "resumen": "Lo vuelve a encender (global o de un negocio)",
    "permiso": "platform.ai",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "tenantId": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ]
        }
      },
      "additionalProperties": false
    }
  },
  "PlatformController_endSupport": {
    "metodo": "DELETE",
    "ruta": "/v1/platform/tenants/{id}/support",
    "resumen": "Termina el modo soporte",
    "permiso": "platform.tenants",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_extendTrial": {
    "metodo": "POST",
    "ruta": "/v1/platform/tenants/{id}/extend-trial",
    "resumen": "Extiende la prueba (1 a 90 días)",
    "permiso": "platform.tenants",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "days": {
          "type": "number"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_health": {
    "metodo": "GET",
    "ruta": "/v1/platform/health",
    "resumen": "Salud de todas las dependencias, con umbral y explicación",
    "permiso": "platform.health",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PlatformController_ia": {
    "metodo": "GET",
    "ruta": "/v1/platform/ia",
    "resumen": "Métricas de IA por día, tenant, modelo, agente o tarea",
    "permiso": "platform.ai",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "groupBy": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "tenantId": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "dias": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "PlatformController_iaEjecuciones": {
    "metodo": "GET",
    "ruta": "/v1/platform/ia/ejecuciones",
    "resumen": "Últimas ejecuciones con su enlace al trace",
    "permiso": "platform.ai",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "tenantId": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "model": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "fallidas": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "PlatformController_iaPrompts": {
    "metodo": "GET",
    "ruta": "/v1/platform/ia/prompts",
    "resumen": "Prompts vivos por agente y su último score",
    "permiso": "platform.ai",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "tenantId": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "PlatformController_modules": {
    "metodo": "GET",
    "ruta": "/v1/platform/modules",
    "resumen": "Los módulos: estado vivo, dependencias y uso",
    "permiso": "platform.modules",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PlatformController_plans": {
    "metodo": "GET",
    "ruta": "/v1/platform/plans",
    "resumen": "Los planes con límites, precios y módulos",
    "permiso": "platform.plans",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PlatformController_porBorrar": {
    "metodo": "GET",
    "ruta": "/v1/platform/tenants/por-borrar",
    "resumen": "Tenants suspendidos en cola de borrado (§6)",
    "permiso": "platform.tenants",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PlatformController_probarLosProveedores": {
    "metodo": "POST",
    "ruta": "/v1/platform/ia/probar",
    "resumen": "Le habla a cada proveedor de IA y dice cuáles contestan de verdad",
    "permiso": "platform.ai",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PlatformController_security": {
    "metodo": "GET",
    "ruta": "/v1/platform/security",
    "resumen": "Rechazos, webhooks caídos y números en riesgo",
    "permiso": "platform.security",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "dias": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "PlatformController_setModule": {
    "metodo": "POST",
    "ruta": "/v1/platform/modules/{id}",
    "resumen": "Enciende/apaga/kill-switch — el registry valida dependencias",
    "permiso": "platform.modules",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "action": {
          "type": "string"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_setPlan": {
    "metodo": "POST",
    "ruta": "/v1/platform/tenants/{id}/plan",
    "resumen": "Cambia el plan — límites del plan aplican al tiro",
    "permiso": "platform.tenants",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "plan": {
          "type": "string"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_setState": {
    "metodo": "POST",
    "ruta": "/v1/platform/tenants/{id}/state",
    "resumen": "Suspende o reactiva (máquina de estados §6)",
    "permiso": "platform.tenants",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "action": {
          "type": "string"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_setTenantRetention": {
    "metodo": "PUT",
    "ruta": "/v1/platform/tenants/{id}/retention",
    "resumen": "Override de retención por tenant — validado ≤ plan",
    "permiso": "platform.plans",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "months": {
          "anyOf": [
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ]
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_support": {
    "metodo": "POST",
    "ruta": "/v1/platform/tenants/{id}/support",
    "resumen": "Modo soporte: lectura acotada CON aviso al tenant",
    "permiso": "platform.tenants",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "hours": {
          "type": "number"
        },
        "reason": {
          "type": "string"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_tenantDetail": {
    "metodo": "GET",
    "ruta": "/v1/platform/tenants/{id}",
    "resumen": "El detalle operativo: estado, plan, uso y canales",
    "permiso": "platform.tenants",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_tenantRetention": {
    "metodo": "GET",
    "ruta": "/v1/platform/tenants/{id}/retention",
    "resumen": "La retención del tenant CON el conteo de la próxima purga",
    "permiso": "platform.plans",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "PlatformController_tenants": {
    "metodo": "GET",
    "ruta": "/v1/platform/tenants",
    "resumen": "Tenants de la plataforma (solo lectura)",
    "permiso": "platform.tenants",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "PlatformController_updatePlan": {
    "metodo": "PUT",
    "ruta": "/v1/platform/plans/{plan}",
    "resumen": "Edita el plan — configuración, no código",
    "permiso": "platform.plans",
    "modulo": "platform",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "plan": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "plan"
      ],
      "additionalProperties": false
    }
  },
  "QuickRepliesController_create": {
    "metodo": "POST",
    "ruta": "/v1/quick-replies",
    "resumen": "Crea un atajo (del negocio exige quickreplies.manage)",
    "permiso": "conversations.reply",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "shortcut": {
          "type": "string",
          "minLength": 1
        },
        "body": {
          "type": "string",
          "minLength": 1
        },
        "scope": {
          "type": "string",
          "enum": [
            "negocio",
            "mio"
          ]
        }
      },
      "required": [
        "shortcut",
        "body"
      ],
      "additionalProperties": false
    }
  },
  "QuickRepliesController_list": {
    "metodo": "GET",
    "ruta": "/v1/quick-replies",
    "resumen": "Atajos del negocio y personales",
    "permiso": "conversations.reply",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "QuickRepliesController_remove": {
    "metodo": "DELETE",
    "ruta": "/v1/quick-replies/{id}",
    "resumen": "Borra un atajo (ajeno exige quickreplies.manage)",
    "permiso": "conversations.reply",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "RolesController_assign": {
    "metodo": "POST",
    "ruta": "/v1/roles/assign",
    "resumen": "Asigna el rol a una persona del equipo (uno por tenant)",
    "permiso": "roles.manage",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "userId": {
          "type": "string",
          "minLength": 1
        },
        "roleId": {
          "type": "string",
          "minLength": 1
        }
      },
      "required": [
        "userId",
        "roleId"
      ],
      "additionalProperties": false
    }
  },
  "RolesController_catalogo": {
    "metodo": "GET",
    "ruta": "/v1/roles/catalogo",
    "resumen": "El catálogo de permisos con su módulo y estado",
    "permiso": "roles.read",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "RolesController_create": {
    "metodo": "POST",
    "ruta": "/v1/roles",
    "resumen": "Clona un rol base como personalizado",
    "permiso": "roles.manage",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string"
        },
        "cloneFrom": {
          "type": "string"
        }
      },
      "additionalProperties": false
    }
  },
  "RolesController_list": {
    "metodo": "GET",
    "ruta": "/v1/roles",
    "resumen": "Los roles del tenant: base (inmutables) y personalizados",
    "permiso": "roles.read",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "RolesController_update": {
    "metodo": "PUT",
    "ruta": "/v1/roles/{id}",
    "resumen": "Edita los permisos de un rol personalizado",
    "permiso": "roles.manage",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "permissions": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "SettingsController_get": {
    "metodo": "GET",
    "ruta": "/v1/settings/bandeja",
    "resumen": "Ajustes de asignación y SLA de la bandeja",
    "permiso": "tenant.settings",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "SettingsController_put": {
    "metodo": "PUT",
    "ruta": "/v1/settings/bandeja",
    "resumen": "Guarda los ajustes de la bandeja",
    "permiso": "tenant.settings",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "SettingsController_retencion": {
    "metodo": "GET",
    "ruta": "/v1/settings/retencion",
    "resumen": "La retención vigente: plan, override y corte",
    "permiso": "tenant.settings",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "SettingsController_setRetencion": {
    "metodo": "PUT",
    "ruta": "/v1/settings/retencion",
    "resumen": "Acorta la retención (jamás más que el plan) — avisa la purga",
    "permiso": "tenant.settings",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "months": {
          "anyOf": [
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ]
        }
      },
      "additionalProperties": false
    }
  },
  "SimuladorController_inbound": {
    "metodo": "POST",
    "ruta": "/v1/dev/inbound",
    "resumen": "Simula un mensaje entrante (solo local y staging)",
    "permiso": "conversations.reply",
    "modulo": "conversations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "phone": {
          "type": "string",
          "minLength": 1
        },
        "body": {
          "type": "string"
        },
        "type": {
          "type": "string"
        },
        "channel": {
          "type": "string"
        },
        "providerMessageId": {
          "type": "string"
        }
      },
      "required": [
        "phone"
      ],
      "additionalProperties": false
    }
  },
  "SupportStatusController_status": {
    "metodo": "GET",
    "ruta": "/v1/support-status",
    "resumen": "¿El soporte de IAxTi está mirando esta cuenta?",
    "permiso": "tenant.read",
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "TagsController_agregarEnLote": {
    "metodo": "POST",
    "ruta": "/v1/tags/contactos/agregar",
    "resumen": "Agrega una etiqueta a hasta 100 contactos sin quitar sus etiquetas actuales",
    "permiso": "crm.contacts.create",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "contactIds": {
          "type": "array",
          "items": {
            "type": "string"
          }
        },
        "tagId": {
          "type": "string"
        }
      },
      "additionalProperties": false
    }
  },
  "TagsController_create": {
    "metodo": "POST",
    "ruta": "/v1/tags",
    "resumen": "Crea una etiqueta con su color de rol",
    "permiso": "crm.tags.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string"
        },
        "role": {
          "type": "string"
        }
      },
      "additionalProperties": false
    }
  },
  "TagsController_deContacto": {
    "metodo": "GET",
    "ruta": "/v1/tags/contacto/{contactId}",
    "resumen": "Etiquetas de un contacto",
    "permiso": "crm.contacts.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "contactId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "contactId"
      ],
      "additionalProperties": false
    }
  },
  "TagsController_list": {
    "metodo": "GET",
    "ruta": "/v1/tags",
    "resumen": "Etiquetas del negocio",
    "permiso": "crm.contacts.read",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "TagsController_marcar": {
    "metodo": "PUT",
    "ruta": "/v1/tags/contacto/{contactId}",
    "resumen": "Deja al contacto con exactamente estas etiquetas",
    "permiso": "crm.contacts.create",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "contactId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "tagIds": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      },
      "required": [
        "contactId"
      ],
      "additionalProperties": false
    }
  },
  "TagsController_remove": {
    "metodo": "DELETE",
    "ruta": "/v1/tags/{id}",
    "resumen": "Borra una etiqueta y la quita de todos los contactos",
    "permiso": "crm.tags.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "TagsController_update": {
    "metodo": "PUT",
    "ruta": "/v1/tags/{id}",
    "resumen": "Renombra una etiqueta o le cambia el color",
    "permiso": "crm.tags.manage",
    "modulo": "crm",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "name": {
          "type": "string"
        },
        "role": {
          "type": "string"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "WebchatAdminController_create": {
    "metodo": "POST",
    "ruta": "/v1/webchat/widgets",
    "resumen": "Crea un widget para un dominio",
    "permiso": "webchat.manage",
    "modulo": "webchat",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "allowedDomain": {
          "type": "string",
          "minLength": 1
        },
        "name": {
          "type": "string"
        },
        "welcomeMessage": {
          "type": "string"
        }
      },
      "required": [
        "allowedDomain"
      ],
      "additionalProperties": false
    }
  },
  "WebchatAdminController_list": {
    "metodo": "GET",
    "ruta": "/v1/webchat/widgets",
    "resumen": "Widgets del webchat",
    "permiso": "webchat.manage",
    "modulo": "webchat",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "WebchatAdminController_toggle": {
    "metodo": "POST",
    "ruta": "/v1/webchat/widgets/{id}/toggle",
    "resumen": "Activa o desactiva el widget (el historial queda)",
    "permiso": "webchat.manage",
    "modulo": "webchat",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "active": {
          "type": "boolean"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "WebchatController_config": {
    "metodo": "GET",
    "ruta": "/webchat/{widgetId}/config",
    "resumen": "Configuración pública del widget",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "widgetId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "page": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "required": [
        "widgetId"
      ],
      "additionalProperties": false
    }
  },
  "WebchatController_message": {
    "metodo": "POST",
    "ruta": "/webchat/{widgetId}/messages",
    "resumen": "Mensaje del visitante (identidad antes del segundo)",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "widgetId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "widgetId"
      ],
      "additionalProperties": false
    }
  },
  "WebchatController_replies": {
    "metodo": "GET",
    "ruta": "/webchat/{widgetId}/messages",
    "resumen": "Respuestas del equipo (sondeo del widget)",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "widgetId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "page": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "sessionId": {
          "type": "string",
          "x-iaxti-en": "query"
        },
        "after": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "required": [
        "widgetId"
      ],
      "additionalProperties": false
    }
  },
  "WebchatController_session": {
    "metodo": "POST",
    "ruta": "/webchat/{widgetId}/sessions",
    "resumen": "Abre una sesión de visitante",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "widgetId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "page": {
          "type": "string"
        }
      },
      "required": [
        "widgetId"
      ],
      "additionalProperties": false
    }
  },
  "WebhooksController_recibir": {
    "metodo": "POST",
    "ruta": "/webhooks/channels/{accountId}",
    "resumen": "Webhook de canal: firma, cola y 200 al tiro",
    "permiso": null,
    "modulo": null,
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "accountId": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "accountId"
      ],
      "additionalProperties": false
    }
  },
  "WebhooksSalientesController_active": {
    "metodo": "POST",
    "ruta": "/v1/webhooks-salientes/{id}/active",
    "resumen": "Enciende o apaga el webhook (y limpia la falla sostenida)",
    "permiso": "webhooks.manage",
    "modulo": "integrations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        },
        "active": {
          "type": "boolean"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "WebhooksSalientesController_create": {
    "metodo": "POST",
    "ruta": "/v1/webhooks-salientes",
    "resumen": "Crea el webhook — guarda el secreto para verificar la firma",
    "permiso": "webhooks.manage",
    "modulo": "integrations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "url": {
          "type": "string"
        },
        "events": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      },
      "additionalProperties": false
    }
  },
  "WebhooksSalientesController_deliveries": {
    "metodo": "GET",
    "ruta": "/v1/webhooks-salientes/entregas",
    "resumen": "El panel de entregas: payload, respuesta y estado",
    "permiso": "webhooks.manage",
    "modulo": "integrations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "endpointId": {
          "type": "string",
          "x-iaxti-en": "query"
        }
      },
      "additionalProperties": false
    }
  },
  "WebhooksSalientesController_eventos": {
    "metodo": "GET",
    "ruta": "/v1/webhooks-salientes/eventos",
    "resumen": "El catálogo de eventos suscribibles",
    "permiso": "webhooks.manage",
    "modulo": "integrations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "WebhooksSalientesController_list": {
    "metodo": "GET",
    "ruta": "/v1/webhooks-salientes",
    "resumen": "Los webhooks del tenant (con su secreto de firma)",
    "permiso": "webhooks.manage",
    "modulo": "integrations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  "WebhooksSalientesController_remove": {
    "metodo": "DELETE",
    "ruta": "/v1/webhooks-salientes/{id}",
    "resumen": "Elimina el webhook y su historial",
    "permiso": "webhooks.manage",
    "modulo": "integrations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "WebhooksSalientesController_retry": {
    "metodo": "POST",
    "ruta": "/v1/webhooks-salientes/entregas/{id}/retry",
    "resumen": "Reintenta una entrega fallida, a mano",
    "permiso": "webhooks.manage",
    "modulo": "integrations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  "WebhooksSalientesController_rotate": {
    "metodo": "POST",
    "ruta": "/v1/webhooks-salientes/{id}/rotate",
    "resumen": "Rota el secreto de firma (el anterior muere al instante)",
    "permiso": "webhooks.manage",
    "modulo": "integrations",
    "soloSesion": false,
    "argumentos": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "x-iaxti-en": "ruta"
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  }
};
