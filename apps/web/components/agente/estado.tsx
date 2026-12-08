'use client';

/**
 * El estado de la conversación con IAxTi, UNO para toda la app (#1129).
 *
 * Vivía dentro del popup (`useState` en `AgenteGeneral`), así que se perdía
 * entero al cerrarlo: la «vía de configuración universal» de ADR-0025 olvidaba
 * todo cada vez que la cerrabas.
 *
 * Eso bloqueaba lo que pide ADR-0025 de verdad — que la pantalla del asistente
 * SEA la conversación—, porque con el estado adentro del popup la pantalla y
 * el popup serían dos chats distintos que no se acuerdan uno del otro. Dos
 * asistentes con dos memorias es un enredo que ya vimos en otro producto.
 *
 * Acá vive el hilo y nada más que el hilo: la UI está en `conversacion.tsx` y
 * la usan los dos lugares, sin copiarla.
 *
 * El layout de negocio conserva el proveedor al navegar. El historial que
 * guarda el servidor se puede volver a abrir desde cualquier pantalla.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { useSession } from '@iaxti/ui/react';
// La entrada `./vistas` del módulo: la hoja que no arrastra nada de servidor,
// porque un `import type` por el contract es hoy gratis y mañana un valor.
import type { Vista } from '@iaxti/module-agents/vistas';
import { apiFetch, avisoDe, type Aviso } from '../../lib/api';
import { selectedTenant, useSelectedTenant } from '../tenant-switcher';
import { pantallaDe } from '../../lib/donde-estoy';

interface PasoDto {
  herramienta: string;
  modulo: string | null;
  metodo: string;
  ruta: string;
  ok: boolean;
}

interface PropuestaDto {
  herramienta: string;
  descripcion: string;
  metodo: string;
  ruta: string;
  permiso: string | null;
  argumentos: Record<string, unknown>;
}

interface RespuestaDto {
  texto: string;
  pasos: PasoDto[];
  propuesta: PropuestaDto | null;
  truncada: boolean;
  /** El dibujo que acompaña la respuesta (#1380). `null` si no trajo vista. */
  vista: Vista | null;
}

interface Turno {
  role: 'user' | 'assistant';
  content: string;
  pasos?: PasoDto[];
  propuesta?: PropuestaDto | null;
  /** La vista del turno (#1380): se guarda con el hilo y se revalida al dibujar. */
  vista?: Vista | null;
  /** La propuesta ya se aplicó o se descartó: el bloque queda como registro. */
  resuelta?: 'aplicada' | 'descartada';
}


export type { PasoDto, PropuestaDto, Turno };

/**
 * Un paso del diagnóstico de la IA (`GET /agents/diagnostico`): lo que la
 * señal pinta cuando algo anda. `problema` en la respuesta es el `id` del
 * paso que está `mal` — el texto humano está en el propio paso.
 */
export interface PasoDeDiagnostico {
  id: string;
  titulo: string;
  estado: 'bien' | 'mal' | 'atencion' | 'desconocido';
  detalle: string;
}

export interface HiloResumen {
  id: string;
  titulo: string;
  turnos: number;
  updatedAt: string;
}

interface Agente {
  /** Mis conversaciones anteriores. `null` mientras no se han pedido. */
  hilos: HiloResumen[] | null;
  pedirHilos: () => void;
  abrirHilo: (id: string) => Promise<void>;
  olvidarHilo: (id: string) => Promise<void>;
  /** Vaciar la pantalla para empezar de nuevo, sin borrar la anterior. */
  nuevaConversacion: () => void;
  turnos: Turno[];
  texto: string;
  setTexto: (v: string) => void;
  pensando: boolean;
  aplicando: boolean;
  abriendoHilo: boolean;
  /**
   * El aviso CON su rastro (#788): un error sin `code · requestId` deja a la
   * persona sin nada que pegar al pedir ayuda. Era `string` y se perdía.
   */
  aviso: Aviso | null;
  sugerencias: string[] | null;
  /** Que el servidor mande las de ESTA pantalla. La llama quien se monta. */
  pedirSugerencias: () => void;
  preguntar: (pregunta: string, campoOrigen?: HTMLTextAreaElement | null) => Promise<void>;
  resolver: (indice: number, aplicar: boolean) => Promise<void>;
  /** Solo lo usa el popup; la pantalla está siempre abierta. */
  abierto: boolean;
  setAbierto: (v: boolean) => void;
  campo: React.RefObject<HTMLTextAreaElement | null>;
  /**
   * La IA no puede trabajar AHORA (#1326): el diagnóstico del proveedor
   * devolvió un `problema`. La señal lo dice y el campo del chat no acepta
   * texto — una pantalla que arriba dice «la IA no puede nada» y abajo
   * invita a pedirle cosas se contradice sola, y enseña a no leer los
   * avisos que sí importan.
   *
   * `iaRota` se deriva de `pasoRoto`: el proveedor guarda el paso COMPLETO
   * que falla —`problema` es su id y el texto humano vive en su `titulo` y
   * `detalle`— para que la señal lo cuente sin volver a pedir el diagnóstico.
   */
  iaRota: boolean;
  pasoRoto: PasoDeDiagnostico | null;
  pedirDiagnostico: (signal?: AbortSignal) => void;
}

const Contexto = createContext<Agente | null>(null);
const SIN_TURNOS: Turno[] = [];

/**
 * Sin proveedor no hay conversación, y se dice fuerte.
 *
 * Devolver un objeto vacío dejaría un chat que no contesta y nadie sabría por
 * qué: el defecto más caro de este repo es el que no se ve.
 */
export function useAgente(): Agente {
  const valor = useContext(Contexto);
  if (!valor) throw new Error('useAgente fuera de <ProveedorAgente>');
  return valor;
}

export function ProveedorAgente({ children }: { children: ReactNode }) {
  const { config, session } = useSession();
  const tenantActual = useSelectedTenant();
  const usuario = session?.user?.id ?? null;
  const usuarioActual = useRef(usuario);
  usuarioActual.current = usuario;
  const [estadoDelNegocio, setEstadoDelNegocio] = useState({ tenant: tenantActual, usuario });
  const negocioDelEstado = useRef(estadoDelNegocio);
  const revisionNegocio = useRef(0);
  const revisionHilo = useRef(0);
  const revisionSugerencias = useRef(0);
  const revisionDiagnostico = useRef(0);
  const idDelHilo = useRef<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [turnos, setTurnos] = useState<Turno[]>(SIN_TURNOS);
  const turnosActuales = useRef(turnos);
  const consultando = useRef(false);
  const resolviendo = useRef(false);
  const leyendoHilo = useRef(false);
  const [texto, setTexto] = useState('');
  const [pensando, setPensando] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [abriendoHilo, setAbriendoHilo] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [hilos, setHilos] = useState<HiloResumen[] | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  const mostrarTurnos = useCallback((siguientes: Turno[]) => {
    turnosActuales.current = siguientes;
    setTurnos(siguientes);
  }, []);

  const invalidarNegocio = useCallback(() => {
    revisionNegocio.current++;
  }, []);

  const vigenciaDelNegocio = useCallback((tenant: string) => {
    const revision = revisionNegocio.current;
    const quien = usuarioActual.current;
    return () => revisionNegocio.current === revision
      && usuarioActual.current === quien
      && negocioDelEstado.current.tenant === tenant
      && negocioDelEstado.current.usuario === quien
      && selectedTenant() === tenant;
  }, []);

  const vigenciaDelHilo = useCallback((tenant: string) => {
    const vigente = vigenciaDelNegocio(tenant);
    const revision = revisionHilo.current;
    return () => vigente() && revisionHilo.current === revision;
  }, [vigenciaDelNegocio]);

  const nuevaConversacion = useCallback(() => {
    revisionHilo.current++;
    idDelHilo.current = null;
    consultando.current = false;
    resolviendo.current = false;
    leyendoHilo.current = false;
    mostrarTurnos(SIN_TURNOS);
    setTexto('');
    setPensando(false);
    setAplicando(false);
    setAbriendoHilo(false);
    setAviso(null);
  }, [mostrarTurnos]);
  /**
   * El diagnóstico que antes pedía `SenalDeLaIa` por su cuenta (#1326).
   *
   * Vive en el proveedor para que la SEÑAL y el CAMPO lean el mismo dato:
   * dos fetches del mismo endpoint en la misma pantalla es además un viaje
   * repetido. Solo se pregunta en las pantallas de conversación — el
   * diagnóstico no cambia porque entraras a ver contactos.
   *
   * Se guarda el paso que falla y no apenas un booleano porque la señal
   * necesita su `titulo` y `detalle`: si el proveedor guardara solo «está
   * rota», la señal volvería a pedir el diagnóstico para poder decir POR QUÉ,
   * que es el fetch duplicado que esto vino a sacar.
   */
  const [pasoRoto, setPasoRoto] = useState<PasoDeDiagnostico | null>(null);
  // La ruta decide si esta pantalla conversa con la IA (solo /ajustes/ia).
  // Va sobre `pantalla`, que se declara más abajo con la misma ruta: acá se
  // usa `ruta` directamente y abajo sigue siendo la misma.
  const ruta = usePathname() ?? '/';
  const esPantallaDeConversar = useMemo(
    () => pantallaDe(ruta).id === 'asistente',
    [ruta],
  );
  const esInicio = ruta === '/';
  const pedirDiagnostico = useCallback((signal?: AbortSignal) => {
    if (!session || !tenantActual) return;
    const vigente = vigenciaDelNegocio(tenantActual);
    if (!vigente()) return;
    const revision = ++revisionDiagnostico.current;
    void apiFetch<{ problema: string | null; pasos: PasoDeDiagnostico[] }>(
      config, session, tenantActual, '/agents/diagnostico', { signal },
    )
      .then((r) => {
        // `problema` es el ID del paso que falla: el paso entero se resuelve
        // UNA vez acá, para que la señal no tenga que volver a pedirlo.
        if (signal?.aborted || !vigente() || revisionDiagnostico.current !== revision) return;
        setPasoRoto(
          r.problema ? (r.pasos.find((p) => p.id === r.problema) ?? null) : null,
        );
      })
      // En silencio: no poder REVISAR el estado no es lo mismo que estar roto,
      // y avisar de la revisión encima de un chat que funciona enseña a
      // ignorar avisos — la misma lección de la señal.
      .catch(() => undefined);
  }, [config, session, tenantActual, vigenciaDelNegocio]);
  useEffect(() => {
    if (!esPantallaDeConversar) {
      if (!esInicio) setPasoRoto(null);
      return;
    }
    const consulta = new AbortController();
    pedirDiagnostico(consulta.signal);
    return () => consulta.abort();
  }, [esInicio, esPantallaDeConversar, pedirDiagnostico]);

  // El listener del evento se suscribe una vez y llama SIEMPRE a la última
  // versión de `preguntar`: sin este ref, la suscripción se quedaría con el
  // hilo de conversación de cuando se montó y la pregunta entraría a una
  // conversación vieja.
  const preguntarRef = useRef<((p: string) => Promise<void>) | null>(null);

  // Desde dónde se abrió (#509). Es la ruta y nada más: nada de lo que haya
  // EN la pantalla entra en el contexto por estar a la vista.
  // (La `ruta` se declaró arriba, para la señal de la IA rota.)
  const pantalla = useMemo(() => pantallaDe(ruta), [ruta]);
  /**
   * Las sugerencias salen del SERVIDOR, no de una lista en el navegador (#584).
   *
   * Estaban en `donde-estoy.ts`, fijas por pantalla, y el propio issue había
   * advertido que eso sería «otra cosa declarada en un lado». Medido: un
   * vendedor en la bandeja veía «Deriva a una persona cuando el cliente se
   * enoja» —que necesita `automations.manage`, y `USER_PERMS` no lo tiene— y
   * el agente le contestaba que no puede.
   *
   * El servidor las filtra con el MISMO criterio con que el agente filtra sus
   * 195 herramientas, así que no hay sugerencia que falle al tocarla.
   *
   * Arranca en `null` y no en una lista de respaldo a propósito: un respaldo
   * sería volver a la lista fija, con su mismo defecto, justo el día que la
   * red falla. Mientras no lleguen, no se ofrece ninguna — la frase de arriba
   * ya dice qué se puede pedir.
   */
  const [sugerencias, setSugerencias] = useState<string[] | null>(null);

  /**
   * Las pide quien se monta, no un efecto atado a `abierto` (#1129).
   *
   * Antes el disparador era abrir el popup. Ahora la conversación también vive
   * incrustada en una pantalla, donde no hay «abrir»; y pedirlas en cada
   * navegación sería una llamada por página para una ayuda que capaz nadie
   * mira. Así que lo decide el que la muestra.
   */
  const pedirSugerencias = useCallback(() => {
    if (!session || !tenantActual) return;
    const vigente = vigenciaDelNegocio(tenantActual);
    if (!vigente()) return;
    const revision = ++revisionSugerencias.current;
    void apiFetch<{ sugerencias: string[] }>(
      config,
      session,
      tenantActual,
      `/agente-general/sugerencias?pantalla=${encodeURIComponent(pantalla.id)}`,
    )
      .then((r) => {
        if (vigente() && revisionSugerencias.current === revision) setSugerencias(r.sugerencias);
      })
      // Un fallo acá no se le muestra: es una ayuda, no el producto. Lo que NO
      // se hace es caer a una lista fija, que es el defecto que esto saca.
      .catch(() => {
        if (vigente() && revisionSugerencias.current === revision) setSugerencias([]);
      });
  }, [session, config, pantalla.id, tenantActual, vigenciaDelNegocio]);

  // Ctrl+I / ⌘I lo abre desde cualquier pantalla: es la misma tecla en toda
  // la app y por eso está acá y no en cada página.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'i' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.isComposing) {
        e.preventDefault();
        setAbierto((v) => !v);
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  // Las pantallas vacías abren el popup con la pregunta ya escrita (#509):
  // `EstadoVacio` vive en packages/ui y no puede saber de este componente, así
  // que el puente es un evento. La pregunta se manda sola: si solo abriéramos
  // el popup con el texto puesto, la persona tendría que apretar enviar sin
  // saber por qué, y el botón ya dijo lo que iba a pasar.
  useEffect(() => {
    const pedido = (e: Event) => {
      const pregunta = (e as CustomEvent<{ pregunta?: string }>).detail?.pregunta;
      if (!pregunta) return;
      setAbierto(true);
      void preguntarRef.current?.(pregunta);
    };
    window.addEventListener('iaxti-preguntale', pedido);
    return () => window.removeEventListener('iaxti-preguntale', pedido);
  }, []);

  /**
   * Cambiar de negocio corta la conversación: lo que se habló era de ESE
   * negocio, y seguirla con otro sería configurarlo con el contexto ajeno.
   *
   * El selector también emite eventos al inicializarse y entre pestañas.
   * Solo una identidad distinta invalida el hilo (#1129).
   */
  useLayoutEffect(() => {
    const cambio = () => {
      const tenant = selectedTenant();
      if (tenant === negocioDelEstado.current.tenant && usuario === negocioDelEstado.current.usuario) return;
      const siguiente = { tenant, usuario };
      negocioDelEstado.current = siguiente;
      setEstadoDelNegocio(siguiente);
      invalidarNegocio();
      nuevaConversacion();
      setSugerencias(null);
      setPasoRoto(null);
      setHilos(null);
      setAbierto(false);
    };
    cambio();
    window.addEventListener('iaxti-tenant-changed', cambio);
    window.addEventListener('storage', cambio);
    return () => {
      window.removeEventListener('iaxti-tenant-changed', cambio);
      window.removeEventListener('storage', cambio);
      invalidarNegocio();
    };
  }, [usuario, invalidarNegocio, nuevaConversacion]);

  /**
   * Guardar lo que la pantalla DIBUJA, no lo que el modelo recibió (#1131).
   *
   * `conversar` manda solo los turnos de texto —sin pasos ni propuestas, a
   * propósito—. Lo que hay que poder recuperar incluye si una propuesta se
   * aplicó o se descartó, y eso vive acá. Por eso endpoint aparte y por eso
   * se manda el hilo entero cada vez.
   *
   * En segundo plano y sin avisar si falla: perder el guardado no puede
   * interrumpir la conversación que la persona está teniendo. Lo que sí
   * pasa es que el id vuelve, para que el siguiente guardado reemplace en
   * vez de crear una conversación nueva en cada vuelta.
   */
  const guardar = useCallback(
    (tenant: string, turnosAGuardar: Turno[], vigente: () => boolean) => {
      if (!session || !vigente() || turnosAGuardar.length === 0) return;
      void apiFetch<{ id: string }>(config, session, tenant, '/agente-general/hilos', {
        method: 'POST',
        body: JSON.stringify({ id: idDelHilo.current, turnos: turnosAGuardar }),
      })
        .then((r) => {
          if (!vigente()) return;
          idDelHilo.current = r.id;
          setHilos(null);
        })
        .catch(() => undefined);
    },
    [config, session],
  );

  const preguntar = useCallback(
    async (pregunta: string, campoOrigen?: HTMLTextAreaElement | null) => {
      const tenant = selectedTenant();
      if (!session || !tenant || !pregunta.trim() || consultando.current || leyendoHilo.current || pasoRoto) return;
      const vigente = vigenciaDelHilo(tenant);
      if (!vigente()) return;
      const destinoDeFoco = campoOrigen ?? campo.current;
      const focoInicial = document.activeElement;
      const mios: Turno[] = [...turnosActuales.current, { role: 'user', content: pregunta.trim() }];
      consultando.current = true;
      mostrarTurnos(mios);
      setTexto('');
      setPensando(true);
      setAviso(null);
      try {
        const r = await apiFetch<RespuestaDto>(config, session, tenant, '/agente-general', {
          method: 'POST',
          // Solo el hilo, sin los pasos ni las propuestas: eso es para la
          // pantalla, y mandárselo de vuelta al modelo sería pagar tokens
          // por algo que él mismo generó.
          body: JSON.stringify({
            turnos: mios.map(({ role, content }) => ({ role, content })),
            // El ID, no la frase: el servidor tiene la lista y la traduce.
            // Este valor termina en el system prompt, así que dejarlo libre
            // sería una puerta para escribirle instrucciones al agente. Y no
            // lo limita: tiene las mismas herramientas desde cualquier lado.
            pantalla: pantalla.id,
          }),
        });
        if (!vigente()) return;
        const completo: Turno[] = [
          ...turnosActuales.current,
          {
            role: 'assistant',
            content: r.texto,
            pasos: r.pasos,
            propuesta: r.propuesta,
            // La vista viene validada del servidor y se revalida al dibujar;
            // que viaje en el turno la mantiene viva al reabrir el hilo.
            vista: r.vista,
          },
        ];
        mostrarTurnos(completo);
        // Guardar al terminar la vuelta y no al empezarla: si el proveedor
        // falla, lo que queda guardado es la conversación que de verdad pasó
        // y no una pregunta colgando sin respuesta (#1131).
        guardar(tenant, completo, vigente);
        if (r.truncada) {
          setAviso({ texto: 'La respuesta quedó cortada. Pídele lo mismo en partes más chicas.', rastro: null });
        }
      } catch (err) {
        if (vigente()) setAviso(avisoDe(err));
      } finally {
        if (vigente()) {
          consultando.current = false;
          setPensando(false);
          if (destinoDeFoco?.isConnected && (document.activeElement === focoInicial || destinoDeFoco.form?.contains(document.activeElement))) {
            destinoDeFoco.focus();
          }
        }
      }
    },
    [config, session, pantalla.id, guardar, mostrarTurnos, pasoRoto, vigenciaDelHilo],
  );
  preguntarRef.current = preguntar;

  /** Aplica —o descarta— la acción que quedó esperando. */
  const resolver = useCallback(
    async (indice: number, aplicar: boolean) => {
      const turno = turnosActuales.current[indice];
      const propuesta = turno?.propuesta;
      const tenant = selectedTenant();
      if (!propuesta || turno.resuelta || !session || !tenant || resolviendo.current || leyendoHilo.current) return;
      const vigente = vigenciaDelHilo(tenant);
      if (!vigente()) return;
      const guardarResolucion = (resuelta: 'aplicada' | 'descartada') => {
        const siguiente = turnosActuales.current.map((t, i) => i === indice ? { ...t, resuelta } : t);
        mostrarTurnos(siguiente);
        guardar(tenant, siguiente, vigente);
      };
      if (!aplicar) {
        guardarResolucion('descartada');
        return;
      }
      resolviendo.current = true;
      setAplicando(true);
      setAviso(null);
      try {
        await apiFetch(config, session, tenant, '/agente-general/aplicar', {
          method: 'POST',
          body: JSON.stringify({
            herramienta: propuesta.herramienta,
            argumentos: propuesta.argumentos,
          }),
        });
        // También acá: resolver cambia un turno ANTERIOR, que es justo lo
        // que se perdería si el guardado fuera «agregar el último».
        if (vigente()) guardarResolucion('aplicada');
      } catch (err) {
        // El motivo viene del servidor con el formato único: se muestra tal
        // cual, porque explica qué pasó y qué hacer.
        if (vigente()) setAviso(avisoDe(err));
      } finally {
        if (vigente()) {
          resolviendo.current = false;
          setAplicando(false);
        }
      }
    },
    [config, session, guardar, mostrarTurnos, vigenciaDelHilo],
  );


  const pedirHilos = useCallback(() => {
    const tenant = selectedTenant();
    if (!session || !tenant) return;
    const vigente = vigenciaDelNegocio(tenant);
    if (!vigente()) return;
    void apiFetch<{ items: HiloResumen[] }>(config, session, tenant, '/agente-general/hilos')
      .then((r) => { if (vigente()) setHilos(r.items); })
      // Sin historial se sigue conversando: es una ayuda, no el producto.
      .catch(() => { if (vigente()) setHilos([]); });
  }, [config, session, vigenciaDelNegocio]);

  const abrirHilo = useCallback(
    async (id: string) => {
      const tenant = selectedTenant();
      if (!session || !tenant) return;
      if (!vigenciaDelNegocio(tenant)()) return;
      revisionHilo.current++;
      const vigente = vigenciaDelHilo(tenant);
      consultando.current = false;
      resolviendo.current = false;
      leyendoHilo.current = true;
      setPensando(false);
      setAplicando(false);
      setAbriendoHilo(true);
      try {
        const r = await apiFetch<{ turnosCompletos: Turno[] }>(
          config, session, tenant, `/agente-general/hilos/${id}`,
        );
        if (!vigente()) return;
        idDelHilo.current = id;
        mostrarTurnos(r.turnosCompletos ?? SIN_TURNOS);
        setTexto('');
        setAviso(null);
      } catch (err) {
        if (vigente()) setAviso(avisoDe(err));
      } finally {
        if (vigente()) {
          leyendoHilo.current = false;
          setAbriendoHilo(false);
        }
      }
    },
    [config, session, mostrarTurnos, vigenciaDelHilo, vigenciaDelNegocio],
  );

  const olvidarHilo = useCallback(
    async (id: string) => {
      const tenant = selectedTenant();
      if (!session || !tenant || leyendoHilo.current) return;
      const vigente = vigenciaDelNegocio(tenant);
      if (!vigente()) return;
      try {
        await apiFetch(config, session, tenant, `/agente-general/hilos/${id}`, { method: 'DELETE' });
        // Si era la que está abierta, la pantalla queda limpia: seguir
        // escribiendo en una conversación borrada la resucitaría.
        if (!vigente()) return;
        if (idDelHilo.current === id) nuevaConversacion();
        setHilos((antes) => (antes ?? []).filter((h) => h.id !== id));
      } catch (err) {
        if (vigente()) setAviso(avisoDe(err));
      }
    },
    [config, session, nuevaConversacion, vigenciaDelNegocio],
  );

  const mismoNegocio = estadoDelNegocio.tenant === tenantActual && estadoDelNegocio.usuario === usuario;
  const valor = useMemo<Agente>(
    () => ({
      turnos: mismoNegocio ? turnos : SIN_TURNOS,
      texto: mismoNegocio ? texto : '',
      setTexto,
      pensando: mismoNegocio && pensando,
      aplicando: mismoNegocio && aplicando,
      abriendoHilo: mismoNegocio && abriendoHilo,
      aviso: mismoNegocio ? aviso : null,
      sugerencias: mismoNegocio ? sugerencias : null,
      pedirSugerencias, preguntar, resolver, abierto: mismoNegocio && abierto, setAbierto, campo,
      hilos: mismoNegocio ? hilos : null,
      pedirHilos, abrirHilo, olvidarHilo, nuevaConversacion,
      iaRota: mismoNegocio && pasoRoto !== null,
      pasoRoto: mismoNegocio ? pasoRoto : null,
      pedirDiagnostico,
    }),
    [turnos, texto, pensando, aplicando, abriendoHilo, aviso, sugerencias, pedirSugerencias, preguntar, resolver,
     abierto, hilos, pedirHilos, abrirHilo, olvidarHilo, nuevaConversacion, pasoRoto, mismoNegocio, pedirDiagnostico],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
