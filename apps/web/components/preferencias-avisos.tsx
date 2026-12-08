'use client';

import { useEffect, useRef, useState } from 'react';
import { Bell, Mail, MessageCircle, RefreshCw, Smartphone } from 'lucide-react';
import { AvisoResultado, Badge, Button, Checkbox, EncabezadoDePagina, Skeleton, useSession } from '@iaxti/ui/react';
// Las dos: `useSelectedTenant` para el render —que tiene que seguir al
// selector y no puede leer `localStorage` mientras dibuja— y `selectedTenant`
// suelto para los manejadores, donde se lee en el momento de la acción y
// siempre es el valor vigente (#789).
import { selectedTenant, useSelectedTenant } from './tenant-switcher';
import { apiFetch } from '../lib/api';
import styles from './ajustes-cuenta.module.css';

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

const NOMBRES: Record<string, string> = {
  conversacion_sin_dueno: 'Conversación nueva sin dueño',
  sla_vencido: 'Primera respuesta fuera de plazo',
  mencion: 'Me mencionaron en una nota',
  tarea_vencida: 'Actividad vencida',
  cuota_ia: 'Cuota de IA por agotarse',
  calidad_numero: 'Calidad del número de WhatsApp',
  pago_recibido: 'Pago recibido',
  estado_cuenta: 'Estado de la cuenta',
};

const CANALES = [
  { campo: 'campana', nombre: 'Campana', Icono: Bell },
  { campo: 'correo', nombre: 'Correo', Icono: Mail },
  { campo: 'push', nombre: 'Push', Icono: Smartphone },
  { campo: 'whatsapp', nombre: 'WhatsApp', Icono: MessageCircle },
] as const;

/**
 * El permiso de push se pide EN CONTEXTO, no al entrar (#78): pedirlo de
 * golpe al cargar la app es la forma más rápida de que lo nieguen para
 * siempre. Y si el servidor no tiene llaves VAPID, ni se ofrece — un
 * permiso quemado no se recupera.
 */
function PermisoPush() {
  const { session, config } = useSession();
  const [estado, setEstado] = useState<'cargando' | 'no_disponible' | 'listo' | 'activo' | 'negado'>(
    'cargando',
  );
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
    void fetch(`${config.apiUrl}/v1/notifications/push/clave`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then((r) => r.json())
      .then(async (d: { publicKey: string | null }) => {
        if (!d.publicKey) {
          setEstado('no_disponible');
          return;
        }
        const registro = await navigator.serviceWorker.getRegistration();
        const suscripcion = await registro?.pushManager.getSubscription();
        setEstado(
          suscripcion ? 'activo' : Notification.permission === 'denied' ? 'negado' : 'listo',
        );
        if (!suscripcion) return;
        // La salud se pide solo si hay suscripción: sin ella no hay nada que
        // contar, y un fallo acá no puede romper la pantalla del permiso.
        const r = await fetch(`${config.apiUrl}/v1/notifications/push/salud`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        }).catch(() => null);
        if (r?.ok) setSalud((await r.json()) as SaludPushDto);
      })
      .catch(() => setEstado('no_disponible'));
  }, [session, config.apiUrl]);

  async function activar() {
    if (!session) return;
    setAviso(null);
    try {
      // Mirar la respuesta antes del `.json()`, y acá no es por prolijidad:
      // iba directo al cuerpo, así que un 500 caía en el `if` de abajo y el
      // usuario leía «el servidor todavía no tiene el push configurado» —un
      // diagnóstico falso, que manda a revisar una configuración que está
      // bien. No pudimos PREGUNTAR y no está CONFIGURADO son dos cosas.
      const respuesta = await fetch(`${config.apiUrl}/v1/notifications/push/clave`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!respuesta.ok) throw new Error('No pudimos preguntarle al servidor por los avisos.');
      const clave = (await respuesta.json()) as { publicKey: string | null };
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
      const res = await fetch(`${config.apiUrl}/v1/notifications/push`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
          'X-Tenant-Id': selectedTenant() ?? '',
        },
        body: JSON.stringify(suscripcion.toJSON()),
      });
      if (!res.ok) throw new Error('No pudimos registrar este navegador.');
      setEstado('activo');
    } catch (err) {
      setAviso((err as Error).message);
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
        const res = await fetch(`${config.apiUrl}/v1/notifications/push`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            'Content-Type': 'application/json',
            'X-Tenant-Id': selectedTenant() ?? '',
          },
          body: JSON.stringify({ endpoint: suscripcion.endpoint }),
        });
        servidorLimpio = res.ok;
        await suscripcion.unsubscribe();
      }
      setEstado('listo');
      if (!servidorLimpio) {
        setAviso(
          'Este navegador ya no recibe avisos, pero no pudimos borrar el registro en el servidor. Vuelve a intentarlo más tarde.',
        );
      }
    } catch (err) {
      setAviso((err as Error).message);
    }
  }

  if (estado === 'cargando' || estado === 'no_disponible') return null;
  return (
    <section className={`${styles.panel} mt-4`} aria-labelledby="avisos-dispositivo">
      <h2 id="avisos-dispositivo" className={styles.titulo}><Smartphone aria-hidden /> Avisos en este dispositivo</h2>
      <p className={styles.ayuda}>
        {estado === 'activo'
          ? 'Este navegador ya recibe avisos aunque tengas IAxTi cerrado.'
          : estado === 'negado'
            ? 'Bloqueaste los avisos en este navegador. Puedes volver a permitirlos desde la barra de direcciones.'
            : 'Recibe los avisos en este dispositivo aunque tengas IAxTi cerrado.'}
      </p>
      {estado === 'listo' && (
        <Button
          className="mt-3"
          onClick={() => void activar()}
        >
          Activar en este dispositivo
        </Button>
      )}
      {/* Apagarlos (#480). `DELETE /notifications/push` existe desde #75 y
          no la llamaba nadie: activar era un botón y apagar había que ir a
          buscarlo a la configuración del navegador —donde apagarlo quema
          el permiso para siempre y volver a encenderlo es un trámite. */}
      {estado === 'activo' && (
        <Button
          className="mt-3"
          variant="secundario"
          onClick={() => void desactivar()}
        >
          Dejar de recibirlos aquí
        </Button>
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
      {aviso && <p role="alert" className="mt-2 text-sm text-warn-text">{aviso}</p>}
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
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const enCurso = useRef(new Set<string>());
  const [guardando, setGuardando] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    const { signal } = controller;
    void apiFetch<PrefDto[]>(config, session, tenant, '/notifications/preferences', { signal })
      .then((datos) => {
        if (!signal.aborted) setPrefs(datos);
      })
      .catch((err: Error) => {
        if (!signal.aborted) setErrorCarga(err.message);
      });
    return () => controller.abort();
  }, [config, session, tenant, revision]);

  async function guardar(pref: PrefDto, campo: (typeof CANALES)[number]['campo'], valor: boolean) {
    if (!session || enCurso.current.has(pref.type)) return;
    enCurso.current.add(pref.type);
    setGuardando(new Set(enCurso.current));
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
      const actuales = await apiFetch<PrefDto[]>(config, session, tenant, '/notifications/preferences')
        .catch(() => []);
      const vigente = actuales.find((p) => p.type === pref.type) ?? pref;
      setPrefs((prev) => prev?.map((p) => (p.type === pref.type ? vigente : p)) ?? null);
      setAviso((err as Error).message);
    } finally {
      enCurso.current.delete(pref.type);
      setGuardando(new Set(enCurso.current));
    }
  }

  return (
    <div className={`${styles.vista} ${styles.avisos}`}>
      <EncabezadoDePagina
        className={styles.cabecera}
        titulo="Qué avisos recibes"
        apoyo="Elige por tipo y canal. El correo llega cuando el negocio configura su remitente."
      />

      {errorCarga ? (
        <div className={styles.errorCarga}>
          <p role="alert">{errorCarga}</p>
          <Button variant="fantasma" className={styles.accionDiscreta} onClick={() => {
            setErrorCarga(null);
            setRevision((actual) => actual + 1);
          }}>
            <RefreshCw aria-hidden className="size-4" /> Reintentar
          </Button>
        </div>
      ) : !prefs ? (
        <div aria-busy="true" aria-label="Cargando preferencias de avisos"><Skeleton className="h-40" /></div>
      ) : prefs.length === 0 ? (
        <p className={styles.sinFilas}>Las preferencias aparecerán aquí cuando haya avisos disponibles.</p>
      ) : (
        <>
          {aviso && <p role="alert" className="mb-3 text-sm text-bad-text">{aviso}</p>}
          <div className={`${styles.panel} ${styles.preferencias}`}>
            <table className={styles.tablaAvisos} aria-label="Preferencias por tipo de aviso y canal" aria-describedby="avisos-nota">
              <thead>
                <tr>
                  <th scope="col">Aviso</th>
                  {CANALES.map(({ campo, nombre, Icono }) => (
                    <th key={campo} scope="col" className={styles.canal}>
                      <span className={styles.cabezaCanal}><Icono aria-hidden /><span>{nombre}</span></span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {prefs.map((p) => {
                  const nombre = NOMBRES[p.type] ?? p.type;
                  const pendiente = guardando.has(p.type);
                  return (
                    <tr key={p.type} aria-busy={pendiente || undefined}>
                      <th scope="row">
                        <span className={styles.nombreAviso}>
                          {nombre}
                          {p.bloqueada && <Badge role="warn">Crítico</Badge>}
                        </span>
                      </th>
                      {CANALES.map(({ campo, nombre: canal }) => (
                        <td key={campo} className={styles.canal}>
                          {campo === 'whatsapp' && p.whatsappNoAplica ? (
                            <span className="text-muted"><span aria-hidden>—</span><span className="sr-only">No aplica</span></span>
                          ) : (
                            <label className={styles.controlAviso}>
                              <Checkbox
                                aria-label={`${canal} para ${nombre}`}
                                aria-disabled={pendiente || undefined}
                                checked={p[campo]}
                                disabled={p.bloqueada && campo !== 'push' && campo !== 'whatsapp'}
                                onCheckedChange={(marcado) => void guardar(p, campo, marcado === true)}
                              />
                            </label>
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p id="avisos-nota" className={`${styles.ayuda} ${styles.notaAvisos}`}>
            Quien administra recibe los avisos críticos en campana y correo. WhatsApp se reserva
            para avisos críticos y los envía al número de tu perfil. Puedes cambiar el permiso de push en tu navegador.
          </p>
        </>
      )}
      {prefs && <PermisoPush />}
    </div>
  );
}
