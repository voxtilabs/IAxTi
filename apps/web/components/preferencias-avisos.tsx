'use client';

import { AvisoResultado, Checkbox, EncabezadoDePagina } from '@iaxti/ui/react';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Mail, MessageCircle, Smartphone } from 'lucide-react';
import { Badge, Button, Skeleton, useSession } from '@iaxti/ui/react';
// Las dos: `useSelectedTenant` para el render —que tiene que seguir al
// selector y no puede leer `localStorage` mientras dibuja— y `selectedTenant`
// suelto para los manejadores, donde se lee en el momento de la acción y
// siempre es el valor vigente (#789).
import { selectedTenant, useSelectedTenant } from './tenant-switcher';
import { apiFetch, avisoDe, mensajeDeError, type Aviso } from '../lib/api';
import estilos from './preferencias-avisos.module.css';

// Preferencias de avisos (#55): cada quien elige por tipo y canal; las
// críticas quedan bloqueadas para quien administra.

interface PrefDto {
  type: string;
  campana: boolean;
  correo: boolean;
  push: boolean;
  whatsapp: boolean;
  bloqueada: boolean;
  whatsappNoAplica: boolean;
}

const CANALES = [
  { campo: 'campana', nombre: 'Aviso', Icono: Bell },
  { campo: 'correo', nombre: 'Correo', Icono: Mail },
  { campo: 'push', nombre: 'Celular', Icono: Smartphone },
  { campo: 'whatsapp', nombre: 'WhatsApp', Icono: MessageCircle },
] as const;

const NOMBRES: Record<string, string> = {
  conversacion_sin_dueno: 'Conversación nueva sin dueño',
  sla_vencido: 'Primera respuesta fuera de plazo',
  mencion: 'Me mencionaron en una nota',
  tarea_vencida: 'Actividad vencida',
  cuota_ia: 'Cuota de IA por agotarse',
  calidad_numero: 'Calidad del número de WhatsApp',
  pago_recibido: 'Pago recibido',
  // Los mismos textos que `TIPOS_LEGIBLES` del módulo: sin ellos la tabla
  // mostraba la llave cruda («estado_cuenta») como nombre (#1346).
  estado_cuenta: 'El estado de tu cuenta cambió',
  cupo_del_canal: 'Cupo diario del canal por agotarse',
  // Lo aprendido de los chats quedó por revisar (#1406, ADR-0039).
  aprendizaje_listo: 'Lo que aprendí de tus chats está listo para revisar',
};

/**
 * El permiso de push se pide EN CONTEXTO, no al entrar (#78): pedirlo de
 * golpe al cargar la app es la forma más rápida de que lo nieguen para
 * siempre. Y si el servidor no tiene llaves VAPID, ni se ofrece — un
 * permiso quemado no se recupera.
 */
function PermisoPush() {
  const { session, config } = useSession();
  // En el render va el hook, no `selectedTenant()` suelto: tiene que seguir al
  // selector de negocio. En los manejadores sigue yendo el suelto, que lee el
  // valor vigente en el momento de la acción (#789).
  const tenant = useSelectedTenant();
  // `no_pudimos` existe porque `no_disponible` devuelve `null` y se lleva la
  // sección entera (#1114). Que el servidor no tenga llaves VAPID y que no
  // hayamos podido preguntárselo son dos cosas, y confundirlas hace que un
  // fallo BORRE una función en vez de reportarla. El comentario de `activar()`
  // ya decía esto mismo; el efecto de acá arriba no lo aplicaba.
  const [estado, setEstado] = useState<
    'cargando' | 'no_disponible' | 'no_pudimos' | 'listo' | 'activo' | 'negado'
  >('cargando');
  const [aviso, setAviso] = useState<string | null>(null);
  /**
   * Si los avisos están LLEGANDO a este dispositivo (#698).
   *
   * «Activo» decía que el navegador está suscrito, no que el aviso llegue.
   * `last_ok_at` y `failed_at` se escribían en cada envío y nada las leía, así
   * que una suscripción muerta hace semanas se veía igual que una sana: el
   * dueño no recibía nada y el producto creía que estaba avisando.
   */
  const [salud, setSalud] = useState<SaludPushDto | null>(null);

  useEffect(() => {
    if (!session) return;
    const soportado =
      typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;
    if (!soportado) {
      setEstado('no_disponible');
      return;
    }
    if (!tenant) return;
    // Por `apiFetch` y no por `fetch` a mano: es lo único que garantiza el
    // `X-Tenant-Id`. Las tres llamadas de esta pantalla lo omitían, la API
    // contestaba 401 TENANT_REQUIRED con un JSON válido —así que `.json()` no
    // fallaba—, `publicKey` quedaba `undefined` y la sección desaparecía. La
    // función llevaba desplegada todo ese tiempo, invisible (#1114).
    void (async () => {
      let clave: { publicKey: string | null };
      try {
        clave = await apiFetch<{ publicKey: string | null }>(
          config, session, tenant, '/notifications/push/clave',
        );
      } catch {
        setEstado('no_pudimos');
        return;
      }
      if (!clave.publicKey) {
        setEstado('no_disponible');
        return;
      }
      const registro = await navigator.serviceWorker.getRegistration();
      const suscripcion = await registro?.pushManager.getSubscription();
      setEstado(suscripcion ? 'activo' : Notification.permission === 'denied' ? 'negado' : 'listo');
      if (!suscripcion) return;
      // La salud se pide solo si hay suscripción: sin ella no hay nada que
      // contar, y un fallo acá no puede romper la pantalla del permiso.
      try {
        setSalud(await apiFetch<SaludPushDto>(config, session, tenant, '/notifications/push/salud'));
      } catch {
        // Queda sin el diagnóstico de salud, que es un extra; el permiso
        // —que es lo que esta pantalla hace— sigue funcionando.
      }
    })();
    // `tenant` en las dependencias: cambiar de negocio vuelve a preguntar. Sin
    // eso, la respuesta del negocio anterior se quedaba pegada.
  }, [session, config, tenant]);

  async function activar() {
    if (!session) return;
    setAviso(null);
    try {
      // Mirar la respuesta antes del `.json()`, y acá no es por prolijidad:
      // iba directo al cuerpo, así que un 500 caía en el `if` de abajo y el
      // usuario leía «el servidor todavía no tiene el push configurado» —un
      // diagnóstico falso, que manda a revisar una configuración que está
      // bien. No pudimos PREGUNTAR y no está CONFIGURADO son dos cosas.
      const clave = await apiFetch<{ publicKey: string | null }>(
        config, session, selectedTenant() ?? '', '/notifications/push/clave',
      ).catch(() => {
        throw new Error('No pudimos preguntarle al servidor por los avisos.');
      });
      if (!clave.publicKey) throw new Error('El servidor todavía no tiene el push configurado.');

      const permiso = await Notification.requestPermission();
      if (permiso !== 'granted') {
        setEstado('negado');
        return;
      }
      const registro = await navigator.serviceWorker.register('/sw.js');
      const suscripcion = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: clave.publicKey,
      });
      // Por `apiFetch` como las demás (#1114). Esta SÍ ponía el negocio a
      // mano y funcionaba; el problema de armar la URL a mano no es que
      // siempre falle, es que depende de que alguien se acuerde — y en este
      // mismo archivo tres de cinco no se acordaron.
      await apiFetch(config, session, selectedTenant() ?? '', '/notifications/push', {
        method: 'POST',
        body: JSON.stringify(suscripcion.toJSON()),
      }).catch(() => {
        throw new Error('No pudimos registrar este navegador.');
      });
      setEstado('activo');
    } catch (err) {
      setAviso(mensajeDeError(err));
    }
  }

  /**
   * Corta el push en ESTE navegador. Se hacen las dos cosas: darse de baja
   * en el navegador y borrar la suscripción en el servidor. Si solo se
   * hiciera lo segundo, el navegador seguiría suscrito y el servidor le
   * mandaría a una suscripción que ya no reconoce.
   *
   * El comentario de arriba decía «las dos cosas» y el código solo
   * comprobaba una (#588, punto 4): el DELETE iba sin mirar `res.ok`, así
   * que un rechazo del servidor terminaba igual en «listo». El resultado
   * era el caso inverso al que el comentario se cuidaba — el navegador
   * dado de baja y el servidor con el registro vivo.
   *
   * Qué se hace con eso importa, porque las dos mitades no valen lo
   * mismo. Lo que de verdad apaga los avisos es `unsubscribe()`: sin él
   * el navegador sigue recibiendo. Así que la baja local se hace siempre,
   * incluso si el servidor falla — abortarla dejaría al usuario con los
   * avisos encendidos después de haber pedido apagarlos. Lo que se avisa
   * es la otra mitad: que quedó un registro muerto allá.
   */
  async function desactivar() {
    if (!session) return;
    setAviso(null);
    try {
      const registro = await navigator.serviceWorker.getRegistration();
      const suscripcion = await registro?.pushManager.getSubscription();
      let servidorLimpio = true;
      if (suscripcion) {
        servidorLimpio = await apiFetch(config, session, selectedTenant() ?? '', '/notifications/push', {
          method: 'DELETE',
          body: JSON.stringify({ endpoint: suscripcion.endpoint }),
        }).then(() => true, () => false);
        await suscripcion.unsubscribe();
      }
      setEstado('listo');
      if (!servidorLimpio) {
        setAviso(
          'Este navegador ya no recibe avisos, pero no pudimos borrar el registro en el servidor. Vuelve a intentarlo más tarde.',
        );
      }
    } catch (err) {
      setAviso(mensajeDeError(err));
    }
  }

  if (estado === 'cargando' || estado === 'no_disponible') return null;
  if (estado === 'no_pudimos') {
    return (
      <section className={estilos.dispositivo} aria-label="Avisos en este dispositivo">
        <h2><Smartphone aria-hidden /> Avisos en este dispositivo</h2>
        <p className="text-sm text-body">
          No pudimos preguntarle al servidor si este dispositivo puede recibir avisos. Vuelve a
          cargar la página; si sigue igual, avísanos.
        </p>
      </section>
    );
  }
  return (
    <section className={estilos.dispositivo} aria-label="Avisos en este dispositivo">
      <h2><Smartphone aria-hidden /> Avisos en este dispositivo</h2>
      <p className="text-sm text-body">
        {estado === 'activo'
          ? 'Este navegador ya recibe avisos aunque tengas IAxTi cerrado.'
          : estado === 'negado'
            ? 'Bloqueaste los avisos en este navegador. Puedes volver a permitirlos desde la barra de direcciones.'
            : 'Recibe los avisos en este dispositivo aunque tengas IAxTi cerrado.'}
      </p>
      {estado === 'listo' && (
        <button
          type="button"
          onClick={() => void activar()}
          className="mt-2 rounded-boton bg-action px-3 py-1.5 text-sm font-medium text-action-contrast"
        >
          Activar en este dispositivo
        </button>
      )}
      {/* Apagarlos (#480). `DELETE /notifications/push` existe desde #75 y
          no la llamaba nadie: activar era un botón y apagar había que ir a
          buscarlo a la configuración del navegador —donde apagarlo quema
          el permiso para siempre y volver a encenderlo es un trámite. */}
      {estado === 'activo' && (
        <button
          type="button"
          onClick={() => void desactivar()}
          className="mt-2 rounded-boton border border-line-strong px-3 py-1.5 text-sm font-medium text-body"
        >
          Dejar de recibirlos aquí
        </button>
      )}
      {/* No estamos pudiendo avisarte acá (#698), criterio 3. Tres fallas
          seguidas y no una: la red de un celular falla sola, y un aviso falso
          enseña a ignorar los verdaderos — que es el problema que este arreglo
          viene a resolver, por el otro lado. */}
      {estado === 'activo' && salud?.dispositivos.some((d) => d.avisarQueNoLlega) && (
        <div className="mt-3">
          <AvisoResultado tono="warning" persistente>
            No estamos pudiendo avisarte en este dispositivo. Prueba apagando y volviendo a activar
            los avisos acá; si sigue igual, revisa los permisos del navegador.
          </AvisoResultado>
        </div>
      )}
      {aviso && <p className="mt-2 text-sm text-warn-text">{aviso}</p>}
    </section>
  );
}

/**
 * Si los avisos están llegando (#698).
 *
 * `negocio` es el diagnóstico del criterio 4: cuántos dispositivos del negocio
 * están fallando. No va en `/ready` —un dispositivo que no recibe avisos no es
 * razón para sacar la API de rotación— sino acá, donde alguien puede hacer algo.
 */
interface SaludPushDto {
  dispositivos: Array<{
    id: string;
    userAgent: string | null;
    ultimoOkEl: string | null;
    ultimaFallaEl: string | null;
    fallasSeguidas: number;
    avisarQueNoLlega: boolean;
  }>;
  negocio: {
    dispositivos: number;
    fallando: number;
    archivadas: number;
    /** Por qué se archivaron. «El servicio dijo que ya no existe» en varios a
     *  la vez es una señal distinta de que alguien quitó su dispositivo. */
    archivadasPorMotivo: Array<{ motivo: string; n: number }>;
  };
}

export function PreferenciasAvisos() {
  const tenant = useSelectedTenant();
  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;
  return <AvisosDelNegocio key={tenant} tenant={tenant} />;
}

function AvisosDelNegocio({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const [prefs, setPrefs] = useState<PrefDto[] | null>(null);
  const [errorCarga, setErrorCarga] = useState<Aviso | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const enCurso = useRef(new Set<string>());
  const [guardando, setGuardando] = useState<string[]>([]);

  const cargar = useCallback(async () => {
    if (!session) return;
    setErrorCarga(null);
    try {
      setPrefs(await apiFetch<PrefDto[]>(config, session, tenant, '/notifications/preferences'));
    } catch (err) {
      setErrorCarga(avisoDe(err));
    }
  }, [config, session, tenant]);
  useEffect(() => void cargar(), [cargar]);

  async function guardar(pref: PrefDto, campo: (typeof CANALES)[number]['campo'], valor: boolean) {
    if (!session || enCurso.current.has(pref.type)) return;
    enCurso.current.add(pref.type);
    setGuardando([...enCurso.current]);
    setAviso(null);
    const nueva = { ...pref, [campo]: valor };
    setPrefs((prev) => prev?.map((p) => (p.type === pref.type ? nueva : p)) ?? null);
    try {
      await apiFetch(config, session, tenant, '/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          type: pref.type,
          campana: nueva.campana,
          correo: nueva.correo,
          push: nueva.push,
          whatsapp: nueva.whatsapp,
        }),
      });
    } catch (err) {
      setAviso(mensajeDeError(err));
      setPrefs((prev) => prev?.map((p) => p.type === pref.type ? pref : p) ?? null);
    } finally {
      enCurso.current.delete(pref.type);
      setGuardando([...enCurso.current]);
    }
  }

  return (
    <div className={estilos.pagina}>
      <EncabezadoDePagina
        titulo="Qué avisos recibes"
        apoyo="Elige dónde te enteras de cada cosa. Aviso aparece en la campana, Correo en tu email y Celular también te avisa con IAxTi cerrado. WhatsApp se reserva para lo crítico."
      />

      {aviso && <AvisoResultado persistente>{aviso}</AvisoResultado>}

      {errorCarga ? (
        <div className={estilos.error}>
          <p role="alert">
            {errorCarga.texto}
            {errorCarga.rastro && <span className="dato mt-1 block break-all text-rotulo">{errorCarga.rastro}</span>}
          </p>
          <Button variant="secundario" size="chico" onClick={() => void cargar()}>Reintentar</Button>
        </div>
      ) : !prefs ? (
        <div role="status" aria-label="Cargando preferencias de avisos"><Skeleton className="h-40" /></div>
      ) : prefs.length === 0 ? (
        <p className="text-dato text-muted">Las preferencias aparecerán aquí cuando haya avisos disponibles.</p>
      ) : (
        <>
          <table className={estilos.tabla} aria-label="Preferencias por tipo de aviso y canal" aria-describedby="avisos-nota">
            <thead>
              <tr>
                <th scope="col">Tipo de aviso</th>
                {CANALES.map(({ campo, nombre, Icono }) => (
                  <th key={campo} scope="col" className={estilos.canal} title={nombre}>
                    <span className={estilos.cabeceraCanal}><Icono aria-hidden /><span>{nombre}</span></span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {prefs.map((p) => {
                const nombre = NOMBRES[p.type] ?? p.type;
                const ocupado = guardando.includes(p.type);
                return (
                  <tr key={p.type} aria-busy={ocupado || undefined}>
                    <th scope="row"><span className={estilos.nombreAviso}>
                      {nombre}
                      {p.bloqueada && <Badge role="warn">Crítico</Badge>}
                    </span></th>
                    {CANALES.map(({ campo, nombre: canal }) => (
                      <td key={campo} className={estilos.canal}>
                        {campo === 'whatsapp' && p.whatsappNoAplica ? (
                          <><span aria-hidden>—</span><span className="sr-only">No aplica</span></>
                        ) : (
                          <label className={estilos.casilla}>
                            <Checkbox aria-label={`${canal} para ${nombre}`} checked={p[campo]}
                              aria-disabled={ocupado || undefined}
                              disabled={p.bloqueada && campo !== 'push' && campo !== 'whatsapp'}
                              onCheckedChange={(marcado) => void guardar(p, campo, marcado === true)} />
                          </label>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p id="avisos-nota" className={estilos.nota}>
            Quien administra recibe los avisos críticos en la campana y por correo. Los avisos críticos de WhatsApp llegan al número de tu perfil.
          </p>
        </>
      )}
      {prefs && <PermisoPush />}
    </div>
  );
}
