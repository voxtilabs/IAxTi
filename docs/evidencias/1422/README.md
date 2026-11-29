# SuperAdmin, acceso y puesta en marcha · #1422

Base revisada: staging `71079be`. Los cinco servicios de IAxTi en Dokploy
v0.30.2 ejecutaban la misma imagen. En el acceso anterior, el relato y el
formulario competían por el primer plano. El Centro de IA mostraba costo,
latencia y resultados en tablas sin exponer los tokens devueltos por la API.

1. [Acceso móvil anterior](login-movil-antes.png) → [acceso móvil nuevo](login-movil-dia.png).
   El formulario es la primera acción. Se mantiene el correo y el código
   con foco, reintento y aviso accesible. El acceso de [SuperAdmin en
   noche](login-admin-noche.png) conserva la instrucción específica del código.
2. [SuperAdmin de día](superadmin-dia.png) y [SuperAdmin móvil en
   noche](superadmin-movil-noche.png). El resumen muestra entrada, salida,
   costo real en USD, ejecuciones y fallos. La gráfica y la tabla diaria
   comparten datos y representan los días sin registros. Los períodos
   son ventanas móviles de 7, 30 y 90 días con bordes parciales en UTC.
3. En puesta en marcha, la dueña puede seguir el camino guiado o abrir
   la configuración manual. Al elegir objetivo se despeja la lista y
   el foco pasa a los datos de ese objetivo. La prueba registra el negocio,
   crea el asistente en modo sugerencias, confirma el progreso y recorre
   el primer turno de Bandeja.

El catálogo local usa [JSON Render](https://json-render.dev/examples) y
los componentes Mesón. Tiene únicamente componentes de presentación.
El origen es el endpoint protegido `GET /v1/platform/ia` y la tabla
`agent_executions`. Las otras secciones abren por separado y conservan
sus controles. No hay prompts, acciones ni servicios nuevos en el tablero.

Las capturas de SuperAdmin usan sesión y métricas sintéticas en el navegador.
Los E2E ejecutan Next, Nest y Postgres locales con JWT firmado por el runner.
El alta y el asistente se guardan por la API real. La cuenta de WhatsApp de
prueba se siembra en la base de E2E y el mensaje entra por el contrato local
de conversaciones. La prueba no acredita autorización de Meta, entrega a un
teléfono ni generación de una respuesta por un proveedor externo.

Línea base de despliegue: API pública y los tres `/health` HTTP 200. La
dependencia interna de la API en `app /ready` respondía 404 antes del cambio
y dejaba ese chequeo en 503. Calendario y pagos figuraban sin configurar en
la API como dependencias no bloqueantes.
