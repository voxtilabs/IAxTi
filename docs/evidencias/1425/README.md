# SuperAdmin, acceso y puesta en marcha

## SuperAdmin

La serie diaria abre el resumen. Las líneas continua y discontinua distinguen entrada y salida, con escala compartida desde cero. El control de día funciona con teclado y la tabla permite leer los valores exactos. El balance muestra los tokens totales, la entrada, la salida, el costo registrado y las ejecuciones fallidas.

El catálogo de json-render compone la vista con la respuesta de `GET /v1/platform/ia`. Las capturas comparan el mismo conjunto de datos sintéticos sobre la versión anterior de staging y el nuevo build.

| Antes (día) | Después (día) | Después (noche) |
| --- | --- | --- |
| [SuperAdmin, 1366 px](superadmin-antes-1366.png) | [SuperAdmin, 1366 px](superadmin-dia-1366.png) | [SuperAdmin, 1366 px](superadmin-noche-1366.png) |
| [Acceso, 360 px](acceso-antes-360.png) | [Acceso, 360 px](acceso-dia-360.png) | [Acceso, 360 px](acceso-noche-360.png) |

- [SuperAdmin a 360 px](superadmin-noche-360.png)
- [Acceso a 1366 px](acceso-dia-1366.png)

## Acceso y móvil

El acceso divide el lienzo entre la marca jelly oficial de IAxTi y el formulario por código de correo. En el teléfono, la marca se convierte en una franja que se compacta cuando aparece el campo de código. El cobalto se reserva para la marca en acceso y las acciones y datos seleccionados en el área de trabajo.

La barra móvil deja espacio para el nombre del negocio y usa una lupa con etiqueta accesible para búsqueda. Puesta en marcha muestra el paso siguiente y el avance verificado. Los demás pasos quedan en filas y el enlace manual abre el formulario de asistente en el punto donde se elige el objetivo.

- [Puesta en marcha a 360 px en día](puesta-en-marcha-dia-360.png) y [en noche](puesta-en-marcha-noche-360.png).
- [Datos del asistente a 360 px en día](asistente-dia-360.png) y [en noche](asistente-noche-360.png).

## Prueba del flujo

`onboarding-registration.spec.ts` recorre código, alta del negocio, configuración del objetivo, creación del asistente, primer mensaje, puesta en marcha y respuesta persistida tras recargar Bandeja. Se usan Chromium, la API y PostgreSQL locales. El proveedor de correo se simula, el JWT está firmado por el runner y el canal de prueba se activa con una cuenta local. El mensaje entra por el contrato de conversaciones. La prueba cubre modo asistido y respuesta humana en Bandeja.

`pulso-vivo.spec.ts` comprueba foco, errores y reintento de OTP, cambio de modo y visibilidad del formulario y el pie en los tamaños existentes. La revisión de Hallmark se aplica al rediseño y conserva los controles del acceso.
