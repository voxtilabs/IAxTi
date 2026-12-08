'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft, ArrowUpRight, BarChart3, Clock3, FilePlus2, FileSearch, Filter,
  Pause, Play, Plus, RefreshCw, Save, Send, UsersRound,
} from 'lucide-react';
import {
  campaignClient, SdkError, type Campaign, type CampaignChannel, type CampaignFilters,
  type CampaignListItem, type CampaignPreview, type CampaignResults, type CampaignTemplate,
  type Quien,
} from '@iaxti/sdk';
import { AvisoResultado, Badge, Button, Checkbox, EncabezadoDePagina, EstadoVacio, Formulario, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, type BadgeRole, useSession } from '@iaxti/ui/react';
import { nombreDeQuien, QuienLoHizo } from './quien-lo-hizo';
import { costoMostrable } from '../lib/reportes';
import { useSelectedTenant } from './tenant-switcher';
import { impedimentoDeCampana, mismaVistaPrevia } from '../lib/campanas';
import diseno from './encabezado-de-trabajo.module.css';
import estilos from './listado.module.css';

const ESTADOS: Record<Campaign['status'], string> = {
  draft: 'Borrador',
  sending: 'Saliendo',
  // «A medias» y no «Procesada» (#609): el canal llegó a su tope diario y
  // quedó gente sin recibir. El estado tiene que verse distinto de una campaña
  // que salió completa, porque el dueño tiene algo que hacer con esta.
  partial: 'A medias',
  done: 'Enviada',
  cancelled: 'Detenida',
};
const ROL_DE_ESTADO: Record<Campaign['status'], BadgeRole> = {
  draft: 'neutral',
  sending: 'info',
  partial: 'warn',
  done: 'info',
  cancelled: 'neutral',
};
const CALIDAD: Record<string, { nombre: string; rol: BadgeRole }> = {
  green: { nombre: 'Buena', rol: 'good' }, yellow: { nombre: 'Media', rol: 'warn' },
  red: { nombre: 'Roja', rol: 'bad' }, desconocida: { nombre: 'Sin confirmar', rol: 'neutral' },
};
const TITULO_VISTA = {
  lista: 'Campañas',
  nueva: 'Nueva campaña',
  previa: 'Revisar campaña',
  resultados: 'Resultados de la campaña',
};

/** Cambiar de negocio descarta inmediatamente la selección y la vista previa anteriores. */
/**
 * Radix no admite `value=""` en un item: la cadena vacía es lo que usa para
 * decir "sin selección". El filtro "cualquier origen" necesita ser una
 * opción elegible, así que va con un centinela y se traduce a `undefined`
 * al salir.
 */
const TODOS = 'todos';

export function Campanas() {
  // Esto eran ocho líneas que hacían EXACTAMENTE lo que `useSelectedTenant`:
  // leer el negocio, escuchar `storage` y `iaxti-tenant-changed`, y limpiar
  // las dos escuchas al desmontar. Era la única pantalla que seguía al
  // selector, y lo hacía con su propia copia del hook (#789). Una copia
  // correcta sigue siendo una copia: el día que al hook se le agregue un
  // evento, esta no lo tiene.
  const tenant = useSelectedTenant();
  if (!tenant) return (
    <section className={estilos.pagina} data-densidad="densa">
      <EncabezadoDePagina titulo="Campañas" className={estilos.cabecera} />
      <p className={estilos.nota}>Elige un negocio para ver sus campañas.</p>
    </section>
  );
  return <CampanasDelNegocio key={tenant} tenant={tenant} />;
}

function CampanasDelNegocio({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const cliente = useMemo(() => session ? campaignClient({ apiUrl: config.apiUrl, token: session.access_token, tenantId: tenant }) : null, [config.apiUrl, session, tenant]);
  const [lista, setLista] = useState<CampaignListItem[] | null>(null);
  const [cargandoLista, setCargandoLista] = useState(true);
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const solicitudLista = useRef<symbol | null>(null);
  const [truncado, setTruncado] = useState(false);
  const [puedeEscribir, setPuedeEscribir] = useState<boolean | null>(null);
  const [vista, setVista] = useState<'lista' | 'nueva' | 'previa' | 'resultados'>('lista');
  const contenido = useRef<HTMLDivElement>(null);
  const vistaAnterior = useRef(vista);
  useEffect(() => {
    if (vistaAnterior.current === vista) return;
    vistaAnterior.current = vista;
    const titulo = contenido.current?.querySelector('h1');
    titulo?.setAttribute('tabindex', '-1');
    titulo?.focus();
  }, [vista]);
  const [plantillas, setPlantillas] = useState<CampaignTemplate[]>([]);
  // `creadoPor` (#697): `segments.created_by` se escribía al guardar y la lista
  // no lo proyectaba. Un segmento es a quién se le va a escribir; saber quién lo
  // definió es parte de poder confiar en él antes de mandarle una campaña.
  const [segmentos, setSegmentos] = useState<
    Array<{ id: string; name: string; filters: CampaignFilters; creadoPor: Quien | null }>
  >([]);
  const [etiquetas, setEtiquetas] = useState<Array<{ id: string; name: string }>>([]);
  const [campana, setCampana] = useState<Campaign | null>(null);
  const [previa, setPrevia] = useState<CampaignPreview | null>(null);
  const [canales, setCanales] = useState<CampaignChannel[] | null>(null);
  const [resultados, setResultados] = useState<CampaignResults | null>(null);
  const [nombre, setNombre] = useState('');
  const [plantillaId, setPlantillaId] = useState('');
  const [valores, setValores] = useState<string[]>([]);
  /** El alcance del filtro que se está armando, sin campaña de por medio. */
  const [alcance, setAlcance] = useState<CampaignPreview | null>(null);
  const [nombreSegmento, setNombreSegmento] = useState('');
  const [filtros, setFiltrosCrudos] = useState<CampaignFilters>({});
  /**
   * Tocar un filtro borra el alcance que se mostraba: un número que ya no
   * corresponde a lo que está en pantalla es peor que ninguno, porque se
   * lee como el de ahora.
   */
  const setFiltros: typeof setFiltrosCrudos = (valor) => {
    setAlcance(null);
    setFiltrosCrudos(valor);
  };
  const [error, setError] = useState<string | null>(null);
  /**
   * El aviso de lo que SÍ pasó, separado del error (#609, #610).
   *
   * «Detuviste la campaña. Salieron 180 y 2.800 no se van a enviar» no es un
   * error —la acción salió bien— y mostrarlo en rojo haría que el dueño
   * creyera que algo falló además del desastre que acaba de parar.
   */
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const cerrojo = useRef(false);
  const creacion = useRef<{ cuerpo: string; llave: string } | null>(null);
  const envios = useRef(new Map<string, string>());
  const plantilla = plantillas.find((p) => p.id === plantillaId);

  const cargar = useCallback(async (silenciosa = false) => {
    if (!cliente || (silenciosa && solicitudLista.current)) return;
    const solicitud = Symbol();
    solicitudLista.current = solicitud;
    if (!silenciosa) {
      setCargandoLista(true);
      setErrorLista(null);
    }
    try {
      const [res, acceso] = await Promise.all([cliente.list(), cliente.access()]);
      if (solicitudLista.current !== solicitud) return;
      setPuedeEscribir(acceso.some((m) => m.id === 'automations' && m.acceso === 'completo'));
      setLista(res.campanas);
      setTruncado(res.truncado);
      setErrorLista(null);
    } catch (e) {
      if (solicitudLista.current !== solicitud) return;
      if (e instanceof SdkError && (e.status === 401 || e.status === 403)) {
        setPuedeEscribir(null);
        setLista(null);
        setTruncado(false);
        setErrorLista(e.message);
      } else if (!silenciosa) {
        setErrorLista((e as Error).message);
      }
    } finally {
      if (solicitudLista.current === solicitud) {
        solicitudLista.current = null;
        if (!silenciosa) setCargandoLista(false);
      }
    }
  }, [cliente]);
  useEffect(() => {
    void cargar();
    return () => { solicitudLista.current = null; };
  }, [cargar]);

  /**
   * Mientras haya una campaña saliendo, la lista se refresca sola (#609).
   *
   * Sin esto, «250 de 900» es un número congelado: la campaña sale por lotes
   * durante minutos y la pantalla muestra lo que había cuando se cargó. El dueño
   * tendría que apretar «Actualizar listado» para enterarse de que avanza, y el
   * botón «Detener» estaría decidiendo sobre un número viejo.
   *
   * **Solo mientras alguna está en `sending`**, y por eso el efecto depende de
   * esa condición y no de la lista entera: un sondeo permanente le pega a la API
   * cada seis segundos para siempre en una pantalla donde casi nunca hay nada
   * saliendo. Y no se sondea en `vista === 'lista'` solamente, porque detener
   * también se puede desde los resultados.
   */
  const saliendo = (lista ?? []).some((c) => c.status === 'sending');
  useEffect(() => {
    if (!saliendo) return;
    const timer = setInterval(() => {
      // Sin `ejecutar`: este refresco no es una acción de la persona, así que no
      // tiene que tomar el cerrojo ni borrar el aviso que acaba de leer.
      void cargar(true);
    }, 6_000);
    return () => clearInterval(timer);
  }, [saliendo, cargar]);

  async function ejecutar(accion: () => Promise<void>) {
    if (cerrojo.current || !cliente) return;
    cerrojo.current = true; setOcupado(true); setError(null); setAviso(null);
    try { await accion(); } catch (e) { setError((e as Error).message); }
    finally { cerrojo.current = false; setOcupado(false); }
  }

  async function nueva() {
    if (!puedeEscribir) return;
    await ejecutar(async () => {
      const [ps, ss, es] = await Promise.all([cliente!.templates(), cliente!.segments(), cliente!.tags()]);
      setPlantillas(ps.filter((p) => p.status === 'approved')); setSegmentos(ss); setEtiquetas(es);
      setNombre(''); setPlantillaId(''); setValores([]); setFiltros({}); setAlcance(null);
      setCampana(null); setPrevia(null); setCanales(null); creacion.current = null;
      setVista('nueva');
    });
  }

  /**
   * A cuántos alcanza el filtro que se está armando, sin crear nada.
   * El conteo es de ESTE momento: el segmento es una consulta viva y
   * alguien puede darse de baja entre esto y el envío, así que la vista
   * previa de la campaña vuelve a contar antes de mandar.
   */
  /**
   * Guarda el filtro con nombre y lo deja elegible al tiro: recargar la
   * lista es lo que hace que el trabajo de armarlo no se pierda.
   */
  async function guardarSegmento() {
    if (!nombreSegmento.trim()) return;
    await ejecutar(async () => {
      await cliente!.saveSegment(nombreSegmento.trim(), filtros);
      setSegmentos(await cliente!.segments());
      setNombreSegmento('');
    });
  }

  async function verAlcance() {
    await ejecutar(async () => {
      setAlcance(await cliente!.previewSegment(filtros));
    });
  }

  async function verPrevia(c: Campaign) {
    setCampana(c); setPrevia(null); setCanales(null); setVista('previa');
    const [p, cs] = await Promise.all([cliente!.preview(c.id), cliente!.channels()]);
    setPrevia(p); setCanales(cs);
  }

  async function crear(e: FormEvent) {
    e.preventDefault();
    if (!puedeEscribir) return;
    if (!plantilla || valores.length !== plantilla.variables || valores.some((v) => !v.trim())) return;
    await ejecutar(async () => {
      const body = { name: nombre.trim(), templateId: plantillaId, filtros, valores };
      const cuerpo = JSON.stringify(body);
      if (creacion.current?.cuerpo !== cuerpo) creacion.current = { cuerpo, llave: crypto.randomUUID() };
      const c = await cliente!.create(body, creacion.current.llave);
      await verPrevia(c);
      await cargar();
    });
  }

  async function enviar() {
    if (!puedeEscribir || !campana || !previa || impedimentoDeCampana(canales, previa, plantilla)) return;
    await ejecutar(async () => {
      // Se vuelve a consultar al enviar: una calidad que cambió mientras se leía no habilita nada.
      const [cs, actual] = await Promise.all([cliente!.channels(), cliente!.preview(campana.id)]);
      setCanales(cs); setPrevia(actual);
      const motivo = impedimentoDeCampana(cs, actual, plantilla);
      if (motivo) { setError(motivo); return; }
      if (!mismaVistaPrevia(previa, actual)) {
        setError('Los destinatarios cambiaron. Revisa de nuevo el conteo y la muestra antes de enviar.'); return;
      }
      const llave = envios.current.get(campana.id) ?? crypto.randomUUID();
      envios.current.set(campana.id, llave);
      const lanzada = await cliente!.send(campana.id, llave);
      // El tope de 5.000 del segmento es NUESTRO, y la API ahora lo dice (#609).
      // Antes se callaba: una cartera de 7.000 recibía 5.000 mensajes y la
      // campaña se marcaba como enviada.
      if (lanzada.aviso) setAviso(lanzada.aviso);
      /**
       * Se vuelve a la LISTA y no a los resultados (#609).
       *
       * Antes tenía sentido: el envío terminaba dentro del request, así que
       * cuando esta línea corría ya había resultados que mostrar. Ahora la
       * campaña recién empieza a salir, así que la pantalla de resultados
       * mostraría ceros en todo — que se lee como «no salió nada».
       *
       * La lista es donde está lo útil mientras sale: «0 de 2» avanzando sola
       * cada seis segundos, y el botón «Detener» al lado. Los resultados siguen
       * a un clic, para cuando haya algo que leer.
       */
      setVista('lista');
      setResultados(null);
      await cargar();
    });
  }

  /**
   * Detener (#610), y el aviso lo manda la API.
   *
   * No se arma acá a propósito: lo que ya se entregó al proveedor **puede
   * alcanzar a salir** —lo dice su propia documentación— y quien sabe cuántos
   * son es el servidor. Un texto escrito en la pantalla prometería algo que
   * nadie comprobó.
   */
  async function detener(c: CampaignListItem) {
    if (!puedeEscribir || !cliente) return;
    await ejecutar(async () => {
      const res = await cliente.stop(c.id);
      setAviso(res.aviso);
      await cargar();
    });
  }

  async function seguir(c: CampaignListItem) {
    if (!puedeEscribir || !cliente) return;
    await ejecutar(async () => {
      await cliente.resume(c.id);
      setAviso('La campaña siguió: los que quedaban están saliendo.');
      await cargar();
    });
  }

  const impedimento = puedeEscribir ? impedimentoDeCampana(canales, previa, plantilla) : 'Tu plan permite consultar campañas, pero no crear ni enviar.';
  const enListado = vista === 'lista';
  return (
    <div ref={contenido} className={enListado ? estilos.pagina : 'min-w-0 space-y-4'} data-densidad={enListado ? 'densa' : undefined}>
      <EncabezadoDePagina
        titulo={TITULO_VISTA[vista]}
        apoyo={enListado ? 'Una plantilla aprobada para un grupo de tus contactos.' : undefined}
        className={enListado ? estilos.cabecera : diseno.cabecera}
        accion={enListado ? undefined : (
          <Button
            variant="fantasma"
            size="chico"
            className={diseno.accion}
            disabled={ocupado}
            onClick={() => { setVista('lista'); setError(null); void ejecutar(cargar); }}
          >
            <ArrowLeft aria-hidden="true" />Volver al listado
          </Button>
        )}
      />
      {enListado && (
        <div className={`${estilos.herramientas} ${estilos.herramientasCampanas}`}>
          <Button variant="fantasma" size="chico" className={estilos.accion} disabled={ocupado} onClick={() => void ejecutar(cargar)}>
            <RefreshCw aria-hidden="true" />Actualizar listado
          </Button>
          <Button size="chico" className={estilos.crear} onClick={() => void nueva()} disabled={ocupado || !puedeEscribir}>
            <Plus aria-hidden="true" />Crear campaña
          </Button>
        </div>
      )}
      {puedeEscribir === false && <p className={enListado ? estilos.nota : 'text-sm text-muted'}>Tu plan permite consultar campañas, pero no crear ni enviar. <a href="/ajustes/facturacion">Revisar mi plan</a>.</p>}
      {error && <AvisoResultado tono="error">{error}</AvisoResultado>}
      {aviso && <AvisoResultado tono="success">{aviso}</AvisoResultado>}
      {!enListado && errorLista && <AvisoResultado tono="error">{errorLista}</AvisoResultado>}

      {enListado && (
        <section className={estilos.resultados} aria-label="Lista de campañas" aria-busy={cargandoLista}>
          {errorLista && (
            <div className={estilos.error}>
              <p role="status">No pudimos cargar las campañas. {errorLista}</p>
              <Button className={estilos.accion} variant="fantasma" size="chico" disabled={ocupado} onClick={() => void ejecutar(cargar)}>
                Reintentar
              </Button>
            </div>
          )}
          {cargandoLista && lista === null && (
            <div className={estilos.carga} role="status" aria-label="Cargando campañas">
              <Skeleton className="h-3 w-40 max-w-full" />
              <Skeleton className="h-3 w-32 max-w-full" />
            </div>
          )}
          {lista?.length === 0 && !errorLista && (
            <EstadoVacio
              compacto
              className={estilos.vacio}
              titulo="Todavía no has creado una campaña"
              descripcion="Aquí verás tus borradores y los resultados de cada envío: a cuántos llegó, cuántos respondieron y cuánto costó. Para armar la primera eliges una plantilla aprobada y revisas a quién le va a llegar antes de mandar nada."
              accion={puedeEscribir === false
                ? { etiqueta: 'Ver qué incluye mi plan', href: '/ajustes/facturacion', icono: <ArrowUpRight /> }
                : { etiqueta: 'Armar la primera', onClick: () => void nueva(), icono: <FilePlus2 /> }}
            />
          )}
          {lista && lista.length > 0 && (
            <ul className={estilos.lista} role="list">
              {lista.map((c) => (
                <li key={c.id} className={estilos.fila}>
                  <div className={estilos.identidad}>
                    <div className="min-w-0">
                      <h2 className={estilos.tituloFila}>{c.name}</h2>
                      <time dateTime={c.createdAt} className="font-mono text-xs text-muted">{new Date(c.createdAt).toLocaleString('es-CL')}</time>
                      {/* La API proyecta quién lanzó cada campaña (#697). */}
                      {c.creadaPor && <><span className="text-xs text-muted"> · </span><QuienLoHizo accion="Lanzada" quien={c.creadaPor} /></>}
                      <p className={estilos.detalleFila}><span className="font-mono">{c.destinatarios.encolados}</span> encolados · <span className="font-mono">{c.destinatarios.saltados}</span> omitidos · <span className="font-mono">{c.destinatarios.fallados}</span> fallidos</p>
                      {/* Los rechazos del canal cuentan aparte de los fallos al encolar (#609). */}
                      {c.destinatarios.noEntregados > 0 && (
                        <p className="text-sm text-bad-text">
                          <span className="font-mono">{c.destinatarios.noEntregados}</span> no llegaron: el canal los rechazó
                        </p>
                      )}
                    </div>
                  </div>
                  <div className={estilos.datoFila}>
                    <Badge role={ROL_DE_ESTADO[c.status]}>{ESTADOS[c.status]}</Badge>
                    {/* El total queda fijo al lanzar el envío (#609). */}
                    {c.plannedTotal !== null && c.status !== 'draft' && (
                      <p className="text-body">
                        <span className="font-mono">{c.destinatarios.encolados}</span> de{' '}
                        <span className="font-mono">{c.plannedTotal}</span>
                      </p>
                    )}
                  </div>
                  <div className={estilos.accionesFila}>
                    {/* Detener está en la lista para poder actuar de inmediato (#610). */}
                    {c.status === 'sending' && (
                      <Button variant="fantasma" size="chico" className={estilos.accion} disabled={ocupado || !puedeEscribir} onClick={() => void detener(c)}>
                        <Pause aria-hidden="true" />Detener
                      </Button>
                    )}
                    {c.status === 'partial' && (
                      <Button variant="fantasma" size="chico" className={estilos.accion} disabled={ocupado || !puedeEscribir} onClick={() => void seguir(c)}>
                        <Play aria-hidden="true" />Seguir
                      </Button>
                    )}
                    <Button variant="fantasma" size="chico" className={estilos.accion} disabled={ocupado} onClick={() => void ejecutar(async () => {
                      if (c.status === 'draft') await verPrevia(c);
                      else { setCampana(c); setResultados(await cliente!.results(c.id)); setVista('resultados'); }
                    })}>{c.status === 'draft'
                      ? <><FileSearch aria-hidden="true" />Revisar borrador</>
                      : <><BarChart3 aria-hidden="true" />Ver resultados</>}</Button>
                  </div>
                  {c.stopReason && (c.status === 'partial' || c.status === 'cancelled') && (
                    <p className={estilos.avisoFila}>{c.stopReason}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
          {truncado && <p className={estilos.nota}>Se muestran las campañas más recientes. Hay campañas anteriores fuera de este listado.</p>}
        </section>
      )}

      {vista === 'nueva' && <Formulario onSubmit={(e) => void crear(e)} className="max-w-3xl space-y-4 border-t border-line pt-4">
        <label className="block text-sm font-medium">Nombre de la campaña<Input required maxLength={150} className="mt-1" value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
        <label className="block text-sm font-medium">Plantilla aprobada<Select value={plantillaId} onValueChange={(valor) => {
          setPlantillaId(valor); setValores(Array.from({ length: plantillas.find((p) => p.id === valor)?.variables ?? 0 }, () => ''));
        }}>
          <SelectTrigger className="mt-1 w-full" aria-label="Plantilla aprobada"><SelectValue placeholder="Elige una plantilla" /></SelectTrigger>
          <SelectContent>{plantillas.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
        </Select></label>
        {!plantillas.length && <p className="text-sm text-muted">Necesitas una plantilla aprobada por Meta. <a href="/ajustes/plantillas">Revisar plantillas</a>.</p>}
        {plantilla && <blockquote className="whitespace-pre-wrap break-words rounded-campo border border-line bg-raised p-4 text-body">{plantilla.body}</blockquote>}
        {valores.map((v, i) => <label key={i} className="block text-sm font-medium">Valor de la variable <span className="font-mono">{i + 1}</span><Input required className="mt-1" value={v} onChange={(e) => setValores((vs) => vs.map((anterior, n) => n === i ? e.target.value : anterior))} /></label>)}
        {!!valores.length && <p className="text-sm text-muted">Puedes usar {'{contacto.nombre}'} o {'{contacto.telefono}'} para personalizar cada mensaje.</p>}
        <fieldset className="min-w-0 space-y-4 border-t border-line py-3"><legend className="pr-2 font-semibold text-ink"><span className="inline-flex items-center gap-1.5"><UsersRound aria-hidden="true" size={16} />Destinatarios</span></legend>
          {!!segmentos.length && <label className="block text-sm">Partir de un segmento guardado<Select onValueChange={(valor) => setFiltros(segmentos.find((s) => s.id === valor)?.filters ?? {})}>
            <SelectTrigger className="mt-1 w-full" aria-label="Partir de un segmento guardado"><SelectValue placeholder="Todos los contactos con consentimiento" /></SelectTrigger>
            <SelectContent>{segmentos.map((s) => <SelectItem key={s.id} value={s.id}>
              {s.name}{nombreDeQuien(s.creadoPor) && ` — lo armó ${nombreDeQuien(s.creadoPor)}`}
            </SelectItem>)}</SelectContent>
          </Select></label>}
          <label className="block text-sm"><span className="inline-flex items-center gap-1.5"><Filter aria-hidden="true" size={14} />Origen</span><Select value={filtros.origen ?? TODOS} onValueChange={(valor) => setFiltros((f) => ({ ...f, origen: valor === TODOS ? undefined : valor }))}>
            <SelectTrigger className="mt-1 w-full" aria-label="Origen"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Cualquier origen</SelectItem>
              {['whatsapp', 'webchat', 'instagram', 'messenger', 'manual', 'importado'].map((origen) => <SelectItem key={origen} value={origen}>{origen}</SelectItem>)}
            </SelectContent>
          </Select></label>
          <label className="block text-sm"><span className="inline-flex items-center gap-1.5"><Clock3 aria-hidden="true" size={14} />Sin actividad hace al menos (días)</span><Input type="number" min="0" step="1" className="mt-1 font-mono" value={filtros.sinActividadDias ?? ''} onChange={(e) => setFiltros((f) => ({ ...f, sinActividadDias: e.target.value === '' ? undefined : Number(e.target.value) }))} /></label>
          {!!etiquetas.length && <fieldset><legend className="text-sm">Con todas estas etiquetas</legend><div className="mt-2 flex flex-wrap gap-3">{etiquetas.map((tag) => <label key={tag.id} className="inline-flex min-h-control items-center gap-2 text-sm"><Checkbox checked={filtros.tagIds?.includes(tag.id) ?? false} onCheckedChange={(marcado) => setFiltros((f) => ({ ...f, tagIds: marcado === true ? [...(f.tagIds ?? []), tag.id] : (f.tagIds ?? []).filter((id) => id !== tag.id) }))} />{tag.name}</label>)}</div></fieldset>}
          <p className="text-sm text-muted">Solo se incluyen contactos con teléfono y consentimiento. Los filtros guardados de etapa y campos propios también se conservan.</p>
          {/* A cuántos alcanza, antes de crear nada (#460).
              `POST /campanas/segmentos/vista-previa` existía desde #64 y no
              la llamaba nadie: la otra vista previa necesita una campaña ya
              creada, así que para saber si el filtro servía había que crear
              un borrador, mirarlo y borrarlo. */}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="fantasma" size="chico" className={diseno.accion} disabled={ocupado} onClick={() => void verAlcance()}>
              <UsersRound aria-hidden="true" />
              {ocupado ? 'Contando…' : 'Ver a cuántos alcanza'}
            </Button>
            {alcance && (
              <p className="text-sm text-body">
                <strong className="font-mono text-ink">{alcance.total}</strong>{' '}
                {alcance.total === 1 ? 'contacto' : 'contactos'}
                {alcance.muestra.length > 0 && (
                  <span className="text-muted">
                    {' '}· por ejemplo {alcance.muestra.slice(0, 3).map((c) => c.name ?? c.phone).join(', ')}
                  </span>
                )}
              </p>
            )}
          </div>
          {/* Guardar el filtro con nombre (#480). La pantalla los LEÍA
              —«partir de un segmento guardado»— y no había forma de crear
              uno: los que existían habían entrado por la API a mano. */}
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm">
              Guardar este filtro como
              <Input
                className="mt-1 w-56"
                value={nombreSegmento}
                onChange={(e) => setNombreSegmento(e.target.value)}
                placeholder="Clientas del año pasado"
              />
            </label>
            <Button
              type="button"
              variant="fantasma"
              size="chico"
              className={diseno.accion}
              disabled={ocupado || !nombreSegmento.trim()}
              onClick={() => void guardarSegmento()}
            >
              <Save aria-hidden="true" />Guardar segmento
            </Button>
          </div>
          {alcance?.total === 0 && (
            // Una campaña a cero no falla: se manda y no le llega a nadie.
            <p className="text-sm text-warn-text">
              Con estos filtros no queda nadie. Revisa las etiquetas, el origen o los días sin
              actividad antes de crear la campaña.
            </p>
          )}
        </fieldset>
        <Button type="submit" variant="fantasma" size="chico" className={`${diseno.accion} ${diseno.accionPrincipal}`} disabled={ocupado || !plantilla || !nombre.trim()}>
          <FilePlus2 aria-hidden="true" />{ocupado ? 'Preparando…' : 'Crear borrador y ver destinatarios'}
        </Button>
      </Formulario>}

      {vista === 'previa' && campana && <section className="space-y-5" aria-label="Vista previa de la campaña">
        <h2 className="break-words text-xl font-bold text-ink">{campana.name}</h2>
        {previa ? <><p><strong className="font-mono text-xl text-ink">{previa.total}</strong> destinatarios en este momento</p>
          <h3 className="font-bold text-ink">Muestra de destinatarios</h3><ul className="space-y-2">{previa.muestra.map((p) => <li key={p.id} className="flex flex-wrap gap-x-3 border-b border-line py-2"><span>{p.name ?? 'Contacto sin nombre'}</span><span className="font-mono text-sm text-muted">{p.phone}</span></li>)}</ul></> : <p role="status">Cargando el conteo y la muestra…</p>}
        <section aria-label="Calidad del número" className="border-t border-line py-3">
          <h3 className="font-bold text-ink">Calidad del número antes de enviar</h3>
          {canales ? canales.filter((c) => c.kind === 'whatsapp').flatMap((c) => c.numbers).map((n) => <div key={n.id} className="mt-3 flex flex-wrap items-center gap-3"><span className={n.displayPhone ? "font-mono text-sm" : "text-sm"}>{n.displayPhone ?? 'Número sin teléfono visible'}</span><Badge role={CALIDAD[n.quality ?? 'desconocida'].rol}>{CALIDAD[n.quality ?? 'desconocida'].nombre}</Badge></div>) : <p className="mt-2 text-sm text-muted">Calidad pendiente de comprobar.</p>}
        </section>
        {impedimento && <p id="motivo-campana" className="text-sm text-warn-text">{impedimento}</p>}
        <p className="text-sm text-muted">Los envíos respetan el consentimiento y el horario de silencio. El sistema puede dejarlos en cola hasta el próximo horario permitido.</p>
        <div className="flex flex-wrap gap-3">
          <Button variant="fantasma" size="chico" className={`${diseno.accion} ${diseno.accionPrincipal}`} disabled={ocupado || !!impedimento} aria-describedby={impedimento ? 'motivo-campana' : undefined} onClick={() => void enviar()}>
            <Send aria-hidden="true" />{ocupado ? 'Procesando…' : 'Enviar campaña'}
          </Button>
          <Button variant="fantasma" size="chico" className={diseno.accion} disabled={ocupado} onClick={() => void ejecutar(() => verPrevia(campana))}>
            <RefreshCw aria-hidden="true" />Actualizar vista previa
          </Button>
        </div>
      </section>}

      {vista === 'resultados' && <section className="space-y-4" aria-label="Resultados de la campaña">
        <h2 className="text-xl font-bold text-ink">Resultados de {resultados?.campana.name ?? campana?.name}</h2>
        {resultados ? <><div className="flex flex-wrap gap-6">{[['Encolados', resultados.porEstado.queued ?? 0], ['Omitidos', resultados.porEstado.skipped ?? 0], ['Fallidos', resultados.porEstado.failed ?? 0]].map(([label, n]) => <p key={label}><span className="block text-sm text-muted">{label}</span><strong className="font-mono text-2xl text-ink">{n}</strong></p>)}</div>
          <h3 className="font-bold text-ink">Por qué no salieron</h3>{resultados.motivos.length ? <ul className="space-y-2">{resultados.motivos.map((m) => <li key={m.motivo} className="rounded-campo border border-line p-3"><span className="font-mono">{m.n}</span> · {m.motivo}</li>)}</ul> : <p className="text-sm text-muted">No se registran destinatarios omitidos ni fallidos.</p>}
          <h3 className="font-bold text-ink">Entrega confirmada por el proveedor</h3><dl className="space-y-2">{Object.entries(resultados.entrega).map(([estado, n]) => <div key={estado} className="flex gap-3"><dt>{({ queued: 'En cola', sent: 'Enviados', delivered: 'Entregados', read: 'Leídos', failed: 'Fallidos' } as Record<string, string>)[estado] ?? estado}</dt><dd className="font-mono">{n}</dd></div>)}</dl>
          {(() => {
            // En pesos con el dólar de cada día, como reportes (#990/#796).
            // costoMostrable ya sabe decir «sin cambio ese día» y «faltan N
            // días»; acá solo se suma el matiz de los mensajes sin monto.
            if (resultados.costoUsd === null) {
              return <p className="text-sm text-muted">El proveedor no informa el costo de estos mensajes. {resultados.costoMedido.sinMonto > 0 && `Son ${resultados.costoMedido.sinMonto} mensajes sin monto en la respuesta.`}</p>;
            }
            const { valor, nota } = costoMostrable(resultados.costo ?? { usd: resultados.costoUsd, clp: null, diasSinCambio: 0 }, 2);
            return <p>Costo registrado: <span className="font-mono">{valor}</span>
                {nota && <span className="block text-sm text-muted">{nota}</span>}
                {resultados.costoMedido.sinMonto > 0 && <span className="block text-sm text-muted">Es el costo de {resultados.costoMedido.conMonto} mensajes; de otros {resultados.costoMedido.sinMonto} el proveedor no informó monto.</span>}</p>;
          })()}
        </> : <p role="status">Consulta los resultados para ver el estado del envío.</p>}
        <Button variant="fantasma" size="chico" className={diseno.accion} disabled={ocupado || !campana} onClick={() => void ejecutar(async () => { setResultados(await cliente!.results(campana!.id)); })}>
          <RefreshCw aria-hidden="true" />Actualizar resultados
        </Button>
      </section>}
    </div>
  );
}
