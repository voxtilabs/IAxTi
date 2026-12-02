# Los correos de inicio de sesión

**Estos cinco correos NO salen de IAxTi.** Los manda Supabase Auth con sus
propias plantillas, y por eso el branding que `notifications/email.ts` le puso
a los avisos no los alcanza: son dos caminos distintos que terminan en el mismo
buzón.

Así llegaba el de entrar, el 6 de noviembre:

> **Your sign-in link**
> Follow the link below to sign in. This link expires shortly and can only be
> used once.
> Sign in

En inglés, sin marca, y con el remitente correcto —`avisos@m.iaxti.cl`— porque
el SMTP propio ya está configurado. Lo único que faltaba eran las plantillas.

## Dónde se pegan

Panel de Supabase → **Authentication → Emails**, y cada archivo va en su
plantilla:

| Archivo | Plantilla de Supabase | Asunto que hay que poner |
|---|---|---|
| `magic-link.html` | Magic Link | `Tu código para entrar a IAxTi` |
| `invitacion.html` | Invite user | `Te invitaron a IAxTi` |
| `confirmar-correo.html` | Confirm signup | `Confirma tu correo en IAxTi` |
| `cambio-de-correo.html` | Change Email Address | `Confirma tu correo nuevo` |
| `recuperar-clave.html` | Reset Password | `Cambia tu contraseña` |

El asunto también se edita ahí: una plantilla en español con el asunto en
inglés deja el problema a medias, porque el asunto es lo único que se ve en la
bandeja antes de abrir.

## Publicación del acceso y del alta por API

Con un token de administración de Supabase y la referencia del proyecto confirmada para el entorno, actualiza las dos plantillas en la misma solicitud. Ejecuta el comando desde la raíz del repositorio.

```sh
jq -n \
  --rawfile acceso docs/correos-de-auth/magic-link.html \
  --rawfile alta docs/correos-de-auth/confirmar-correo.html \
  '{
    mailer_subjects_magic_link: "Tu código para entrar a IAxTi",
    mailer_templates_magic_link_content: $acceso,
    mailer_subjects_confirmation: "Confirma tu correo en IAxTi",
    mailer_templates_confirmation_content: $alta
  }' |
  curl --fail-with-body --silent --show-error --output /dev/null \
    --request PATCH "https://api.supabase.com/v1/projects/${REF:?}/config/auth" \
    --header "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:?}" \
    --header 'Content-Type: application/json' \
    --data-binary @-
```

Invitación, cambio de correo y recuperación se pueden actualizar con los campos
`mailer_templates_invite_content`, `mailer_templates_email_change_content` y
`mailer_templates_recovery_content`, respectivamente, y sus `mailer_subjects_*`.

## Lo que comparten con el resto de los correos, y por qué

Mismo diseño que `renderEmail`: tablas y estilos en línea —porque ningún
cliente de correo garantiza flexbox—, sin imágenes. Los correos que usan
enlace muestran un botón hecho con una tabla y la dirección completa debajo.

Los mismos cinco colores medidos del producto: tinta `#0C1933`, acción
`#2F56FF`, apagado `#566C8F`, línea `#DFE8F7`, fondo `#F4F7FD`.

## Lo que dicen, y por qué así

- **Los de acceso y alta dan un código de seis dígitos de un solo uso.** La
  persona lo escribe en la pantalla donde lo pidió y puede pedir otro si vence.
- **El de invitación aclara de quién viene** —«alguien de tu equipo te sumó»— y
  que se ignore si no se esperaba. Es el único de los cinco que le llega a
  alguien que puede no conocer IAxTi, así que su pie lo nombra.
- **El de contraseña dice que, si no lo pediste, la tuya sigue siendo la
  misma.** Es lo que la persona necesita saber en ese segundo.

## Acceso y alta por código

Web y SuperAdmin verifican el código con `verifyOtp({ email, token, type: 'email' })`.
Supabase usa la plantilla **Magic Link** para cuentas confirmadas y puede usar
**Confirm signup** para un correo que entra por primera vez. Publica ambas plantillas
con `{{ .Token }}` y verifica el correo del entorno antes de desplegar el cambio de
instrucciones en la app. [Acceso por OTP en Supabase](https://supabase.com/docs/guides/auth/auth-email-passwordless#with-otp)

Verifica con una cuenta existente y una nueva. En cada caso el correo debe
contener un código de seis dígitos y ese código debe iniciar sesión en la
aplicación desde la que se pidió.

La plantilla de **invitación** queda solo con enlace a propósito: el flujo de
invitar a alguien del equipo es propio (`createInvitation` / `acceptInvitation`),
así que este correo se usa al invitar desde el panel de Supabase.

## Variables

Usa `{{ .Token }}` en los correos de acceso y confirmación de alta. Invitación,
recuperación y cambio de correo usan `{{ .ConfirmationURL }}`. El correo de
cambio de dirección también usa `{{ .NewEmail }}`.
