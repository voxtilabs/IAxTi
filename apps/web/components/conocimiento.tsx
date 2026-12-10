'use client';

import { AvisoResultado, EncabezadoDePagina, EstadoVacio, ElegirArchivo, cn } from '@iaxti/ui/react';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, FilePlus2, Search, Upload } from 'lucide-react';
import {
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
  useSession,
} from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { apiFetch, fmtClp, mensajeDeError } from '../lib/api';
import { SubirPdf } from './conocimiento-pdf';
import estilos from './ajustes-de-operacion.module.css';

// Conocimiento (#51, SPEC §14): que la IA responda con lo que el negocio
// DICE. Fuentes con vigencia, catálogo con precio/stock como campos, y la
// búsqueda de prueba muestra la CITA — igual que la verá el cliente.

interface FuenteDto {
  id: string;
  kind: 'texto' | 'pdf' | 'url' | 'faq' | 'catalogo';
  name: string;
  status: 'processing' | 'active' | 'expired' | 'failed' | 'delete_failed' | 'por_revisar';
  error: string | null;
  validUntil: string | null;
  chunkCount?: number;
  createdAt: string;
  /** Cuándo se usó por última vez y cuántas veces (#714). */
  lastUsedAt: string | null;
  useCount: number;
  /** Los `[[enlaces]]` del markdown, con el destino si ya está cargado (#714). */
  enlaces?: Array<{ nombre: string; sourceId: string | null }>;
}

/** Una entrada aprendida de los chats, tal como la devuelve la revisión (#1406). */
interface EntradaAprendidaDto {
  id: string;
  pregunta: string;
  respuesta: string;
  tipo: 'precio' | 'horario' | 'servicio' | 'despacho' | 'pago' | 'otro';
  fecha?: string;
  aviso?: string;
}

interface ProductoDto {
  sku: string | null;
  name: string;
  price: number | null;
  currency: string;
  stock: number | null;
  description: string | null;
  sourceName: string;
}

interface BusquedaDto {
  hits: Array<{ content: string; sourceName: string; score: number }>;
  cached: boolean;
  expiredSources: string[];
}

const KIND_LABEL: Record<FuenteDto['kind'], string> = {
  texto: 'Texto',
  pdf: 'PDF',
  url: 'Página web',
  faq: 'Preguntas frecuentes',
  catalogo: 'Catálogo (CSV)',
};

const ESTADO: Record<FuenteDto['status'], { label: string; role: 'good' | 'warn' | 'bad' | 'neutral' }> = {
  active: { label: 'Activa', role: 'good' },
  processing: { label: 'Procesando', role: 'neutral' },
  expired: { label: 'Vencida', role: 'warn' },
  failed: { label: 'Falló', role: 'bad' },
  // Fuente viva, archivo destruido (#631). La etiqueta dice lo que pasó con el
  // ARCHIVO y no «falló»: lo que hay que hacer con ésta es otra cosa —volver a
  // subir el documento o terminar de borrarla—, y «falló» manda a reintentar la
  // indexación, que acá no arregla nada.
  delete_failed: { label: 'Sin su archivo', role: 'bad' },
  // Lo aprendido de los chats (#1406, ADR-0039): la dueña lo revisa antes de
  // que el asistente lo use. En aviso y no en neutral porque está esperando
  // una decisión suya — es lo único pendiente de ella en esta pantalla.
  por_revisar: { label: 'Por revisar', role: 'warn' },
};

/**
 * Desde cuándo no se usa, en palabras (#714).
 *
 * «Nunca» va aparte y en tono de aviso: una fuente que nadie usó está pagando
 * indexación y ocupando contexto sin devolver nada, y es la respuesta a la
 * pregunta que nadie podía hacer —«¿cuáles de mis ocho documentos sirven?»—.
 *
 * El resto va en días y no en fecha exacta a propósito: lo que se decide con
 * esto es si sacarla o actualizarla, y para eso «hace 3 meses» dice más que
 * «12-07-2026».
 */
function fmtUso(f: FuenteDto): { texto: string; role: 'good' | 'warn' | 'neutral' } {
  if (!f.lastUsedAt || f.useCount === 0) return { texto: 'Nunca se ha usado', role: 'warn' };
  const dias = Math.floor((Date.now() - new Date(f.lastUsedAt).getTime()) / 86_400_000);
  const cuando = dias <= 0 ? 'hoy' : dias === 1 ? 'ayer' : dias < 30 ? `hace ${dias} días` : `hace ${Math.floor(dias / 30)} meses`;
  const veces = f.useCount === 1 ? '1 vez' : `${f.useCount} veces`;
  return { texto: `Usada ${cuando} · ${veces}`, role: dias < 30 ? 'good' : 'neutral' };
}

const PLACEHOLDER: Record<string, string> = {
  texto: 'Pega aquí lo que la IA debe saber: horarios, políticas, cómo trabajar',
  faq: 'Una pregunta y respuesta por línea, separadas por "|". Ej:\n¿Hacen despacho? | Sí, a todo Chile en 3-5 días.',
  catalogo: 'Pega el CSV con cabeceras: nombre, precio, stock, descripcion',
  url: '',
};

interface ResumenImportacion {
  importadas: Array<{ nombre: string; enlaces: string[] }>;
  fallidas: Array<{ archivo: string; motivo: string }>;
}

const TIPO_DE_ENTRADA: Record<EntradaAprendidaDto['tipo'], string> = {
  precio: 'Precio',
  horario: 'Horario',
  servicio: 'Servicio',
  despacho: 'Despacho',
  pago: 'Pago',
  otro: 'Otro',
};

/**
 * La revisión de lo aprendido de los chats (#1406, ADR-0039).
 *
 * La dueña corrige, descarta o aprueba cada entrada ANTES de que el
 * asistente la use. El aviso de precio va visible y en tono de aviso: un
 * precio dicho en un chat puede estar viejo, y la regla de la casa —la IA
 * no inventa precio— empieza por esta confirmación.
 */
function RevisionDeLoAprendido({
  sourceId,
  alVolver,
  onAviso,
}: {
  sourceId: string;
  alVolver: () => Promise<void>;
  onAviso: (texto: string | null) => void;
}) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const [tono, setTono] = useState<string | null>(null);
  const [entradas, setEntradas] = useState<EntradaAprendidaDto[] | null>(null);
  const [editadas, setEditadas] = useState<Record<string, string>>({});
  const [enCurso, setEnCurso] = useState<string | null>(null);
  const [cerrando, setCerrando] = useState(false);

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      const r = await apiFetch<{ tono: string | null; entradas: EntradaAprendidaDto[] }>(
        config,
        session,
        tenant,
        `/knowledge/sources/${sourceId}/entradas`,
      );
      setTono(r.tono);
      setEntradas(r.entradas);
    } catch (err) {
      onAviso(mensajeDeError(err));
      setEntradas([]);
    }
  }, [config, session, tenant, sourceId, onAviso]);
  useEffect(() => void cargar(), [cargar]);

  async function guardar(entrada: EntradaAprendidaDto) {
    if (!session || !tenant) return;
    onAviso(null);
    setEnCurso(entrada.id);
    try {
      await apiFetch(config, session, tenant, `/knowledge/sources/${sourceId}/entradas/${entrada.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ respuesta: editadas[entrada.id] }),
      });
      setEditadas(({ [entrada.id]: _, ...demas }) => demas);
      await cargar();
    } catch (err) {
      onAviso(mensajeDeError(err));
    } finally {
      setEnCurso(null);
    }
  }

  async function descartar(entrada: EntradaAprendidaDto) {
    if (!session || !tenant) return;
    onAviso(null);
    setEnCurso(entrada.id);
    try {
      await apiFetch(config, session, tenant, `/knowledge/sources/${sourceId}/entradas/${entrada.id}`, {
        method: 'DELETE',
      });
      await cargar();
    } catch (err) {
      onAviso(mensajeDeError(err));
    } finally {
      setEnCurso(null);
    }
  }

  async function aprobar() {
    if (!session || !tenant) return;
    onAviso(null);
    setCerrando(true);
    try {
      await apiFetch(config, session, tenant, `/knowledge/sources/${sourceId}/aprobar`, {
        method: 'POST',
      });
      await alVolver();
    } catch (err) {
      onAviso(mensajeDeError(err));
      setCerrando(false);
    }
  }

  async function borrarTodo() {
    if (!session || !tenant) return;
    onAviso(null);
    setCerrando(true);
    try {
      await apiFetch(config, session, tenant, `/knowledge/sources/${sourceId}`, { method: 'DELETE' });
      await alVolver();
    } catch (err) {
      onAviso(mensajeDeError(err));
      setCerrando(false);
    }
  }

  if (entradas === null) return <Skeleton className="mt-6 h-40" />;

  return (
    <div className="mt-6 flex flex-col gap-4">
      <div className="pulso-panel rounded-tarjeta border border-line bg-raised p-6">
        <span className="rotulo">Revisa lo aprendido de tus chats</span>
        <p className="mt-1 text-sm text-body">
          Estas preguntas salieron de tus chats de WhatsApp. Corrige lo que no esté dicho como lo
          dices tú, descarta lo que no quieras y aprueba: recién ahí tu asistente lo usa.
        </p>
        {tono && (
          <p className="mt-2 rounded-campo border border-line bg-bg p-3 text-sm text-body">
            <span className="font-medium text-ink">Cómo les hablas:</span> {tono}
          </p>
        )}
        {entradas.length === 0 ? (
          <p className="mt-2 text-sm text-body">
            No quedan entradas por revisar. Si no quieres mantener la fuente, bórrala.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-4">
            {entradas.map((entrada) => (
              <li key={entrada.id} className="rounded-campo border border-line bg-bg p-4">
                <div className="flex flex-wrap items-baseline gap-2">
                  <p className="min-w-0 flex-1 text-sm font-semibold text-ink">{entrada.pregunta}</p>
                  <Badge role="neutral">{TIPO_DE_ENTRADA[entrada.tipo]}</Badge>
                  {entrada.fecha && <span className="dato text-muted">{entrada.fecha}</span>}
                </div>
                <Textarea
                  aria-label={`Respuesta a ${entrada.pregunta}`}
                  className="mt-2 text-sm"
                  rows={3}
                  value={editadas[entrada.id] ?? entrada.respuesta}
                  onChange={(e) => setEditadas((v) => ({ ...v, [entrada.id]: e.target.value }))}
                />
                {entrada.aviso && (
                  <p className="mt-2 rounded-campo border border-warn-soft-br bg-warn-soft px-3 py-2 text-sm text-warn-text">
                    {entrada.aviso}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {editadas[entrada.id] !== undefined && editadas[entrada.id] !== entrada.respuesta && (
                    <Button
                      variant="secundario"
                      size="chico"
                      disabled={enCurso === entrada.id}
                      onClick={() => void guardar(entrada)}
                    >
                      {enCurso === entrada.id ? 'Guardando…' : 'Guardar'}
                    </Button>
                  )}
                  <Button
                    variant="quitar"
                    size="chico"
                    disabled={enCurso === entrada.id}
                    onClick={() => void descartar(entrada)}
                  >
                    {enCurso === entrada.id ? 'Descartando…' : 'Descartar'}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {/* El primario de esta vista: aprobar es la salida, y es lo único que
            deja lo aprendido al servicio del asistente. */}
        <Button disabled={cerrando || entradas.length === 0} onClick={() => void aprobar()}>
          {cerrando ? 'Guardando…' : 'Aprobar y usar'}
        </Button>
        <Button variant="quitar" size="chico" disabled={cerrando} onClick={() => void borrarTodo()}>
          Borrar todo lo aprendido
        </Button>
        <span className="text-xs text-muted">
          Aprobar indexa las entradas; borrar elimina la fuente por el camino de siempre.
        </span>
      </div>
    </div>
  );
}

export function Conocimiento() {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const [fuentes, setFuentes] = useState<FuenteDto[] | null>(null);
  const [kind, setKind] = useState<FuenteDto['kind']>('texto');
  const [nombre, setNombre] = useState('');
  const [contenido, setContenido] = useState('');
  const [url, setUrl] = useState('');
  const [vigencia, setVigencia] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [resumen, setResumen] = useState<ResumenImportacion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [q, setQ] = useState('');
  // Qué fuente se está reindexando (#447): reindexar dos veces la misma es
  // pagarle dos veces al proveedor de embeddings por lo mismo.
  const [reindexando, setReindexando] = useState<string | null>(null);
  /** La fuente aprendida que se está revisando (#1406): es otra vista. */
  const [revisando, setRevisando] = useState<string | null>(null);
  /** Lo que la IA encontraría como PRODUCTO, con precio y stock (#447). */
  const [productos, setProductos] = useState<ProductoDto[] | null>(null);
  const [resultado, setResultado] = useState<BusquedaDto | null>(null);
  const tipoFuente = useRef<HTMLButtonElement>(null);
  const puedeAgregar = kind !== 'pdf' && Boolean(nombre.trim() && (kind === 'url' ? url.trim() : contenido.trim()));

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      setFuentes(await apiFetch<FuenteDto[]>(config, session, tenant, '/knowledge/sources'));
    } catch (err) {
      setAviso(mensajeDeError(err));
      setFuentes([]);
    }
  }, [config, session, tenant]);
  useEffect(() => void cargar(), [cargar]);

  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;

  /**
   * Trae los .md y los manda en una tanda (#714).
   *
   * Los lee el navegador: son archivos de texto, chicos, y mandarlos por el
   * cuerpo evita el paso de la URL firmada que sí necesita un PDF de 20 MB.
   */
  const importar = async (lista: FileList | null): Promise<void> => {
    if (!session || !lista || lista.length === 0 || importando) return;
    setAviso(null);
    setImportando(true);
    setResumen(null);
    try {
      const archivos = await Promise.all(
        [...lista].map(async (f) => ({ nombre: f.name, contenido: await f.text() })),
      );
      setResumen(
        await apiFetch<ResumenImportacion>(config, session, tenant, '/knowledge/sources/markdown', {
          method: 'POST',
          body: JSON.stringify({ archivos }),
        }),
      );
      await cargar();
    } catch (err) {
      setAviso(mensajeDeError(err));
    } finally {
      setImportando(false);
    }
  };

  const agregar = async () => {
    if (!session || guardando || !puedeAgregar) return;
    setAviso(null);
    setGuardando(true);
    try {
      // FAQ: "pregunta | respuesta" por línea → JSON [{q,a}].
      const content =
        kind === 'faq'
          ? JSON.stringify(
              contenido
                .split('\n')
                .map((l) => l.split('|'))
                .filter((p) => p.length >= 2)
                .map(([pq, ...pa]) => ({ q: pq.trim(), a: pa.join('|').trim() })),
            )
          : contenido;
      await apiFetch(config, session, tenant, '/knowledge/sources', {
        method: 'POST',
        body: JSON.stringify({
          kind,
          name: nombre,
          content: kind === 'url' ? undefined : content,
          url: kind === 'url' ? url : undefined,
          validUntil: vigencia || undefined,
        }),
      });
      setNombre('');
      setContenido('');
      setUrl('');
      setVigencia('');
      await cargar();
    } catch (err) {
      setAviso(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (id: string) => {
    if (!session) return;
    try {
      await apiFetch(config, session, tenant, `/knowledge/sources/${id}`, { method: 'DELETE' });
      await cargar();
    } catch (err) {
      setAviso(mensajeDeError(err));
    }
  };

  const reindexar = async (id: string) => {
    if (!session || !tenant) return;
    setAviso(null);
    setReindexando(id);
    try {
      await apiFetch(config, session, tenant, `/knowledge/sources/${id}/reindex`, { method: 'POST' });
      await cargar();
    } catch (e) {
      setAviso(mensajeDeError(e));
    } finally {
      setReindexando(null);
    }
  };

  const probar = async () => {
    if (!session || !q.trim()) return;
    setAviso(null);
    try {
      // Las dos cosas que la IA consultaría con esa pregunta, juntas: el
      // pasaje del texto y el PRODUCTO con su precio (#447). Verlas por
      // separado escondía el caso que más importa — cuando la búsqueda
      // encuentra un pasaje que habla del precio y el catálogo tiene otro.
      const [hits, prods] = await Promise.all([
        apiFetch<BusquedaDto>(config, session, tenant, `/knowledge/search?q=${encodeURIComponent(q)}`),
        apiFetch<ProductoDto[]>(
          config,
          session,
          tenant,
          `/knowledge/products?q=${encodeURIComponent(q)}`,
        ).catch(() => []),
      ]);
      setResultado(hits);
      setProductos(prods);
    } catch (err) {
      setAviso(mensajeDeError(err));
    }
  };

  return (
    <div className={estilos.fuentesDeConocimiento}>
      <EncabezadoDePagina
        titulo="Lo que tu negocio dice"
        apoyo={revisando === null
          ? 'La IA responde solo con lo que cargas aquí y cita la fuente. Las fuentes vencidas dejan de usarse.'
          : undefined}
      />
      {revisando !== null ? (
        <>
          {/* La revisión reemplaza la pantalla: una decisión por vista, un
              primario por vista (ADR-0034). Volver la trae de vuelta tal cual. */}
          <Button variant="fantasma" size="chico" className="mt-4" onClick={() => setRevisando(null)}>
            Volver a las fuentes
          </Button>
          <RevisionDeLoAprendido
            sourceId={revisando}
            alVolver={async () => {
              setRevisando(null);
              await cargar();
            }}
            onAviso={setAviso}
          />
          {aviso && <AvisoResultado>{aviso}</AvisoResultado>}
        </>
      ) : (
      <div className={estilos.columnasConocimiento}>
      <div className={estilos.grupo}>
      <section className={estilos.panel}>
        <h2 className={estilos.titulo}><FilePlus2 aria-hidden /> Agregar fuente</h2>
        <div className={estilos.datosDeFuente}>
          <div className={estilos.campo}>
            <span id="conocimiento-tipo">Tipo de fuente</span>
            <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
              <SelectTrigger ref={tipoFuente} aria-labelledby="conocimiento-tipo" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="texto">Texto</SelectItem>
                <SelectItem value="faq">Preguntas frecuentes</SelectItem>
                <SelectItem value="catalogo">Catálogo (CSV)</SelectItem>
                <SelectItem value="url">Página web</SelectItem>
                <SelectItem value="pdf">PDF (una lista, un menú, tus políticas)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label className={estilos.campo}>
            Nombre de la fuente
            <Input
              placeholder="Ej: Lista de precios sept."
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </label>
          <label className={estilos.campo}>
            Vigencia (opcional)
            <Input
              aria-label="Vigencia"
              type="date"
              value={vigencia}
              onChange={(e) => setVigencia(e.target.value)}
            />
          </label>
        </div>
        {kind === 'pdf' ? (
          <div className="mt-3">
            <SubirPdf alTerminar={() => void cargar()} />
          </div>
        ) : kind === 'url' ? (
          <Input
            aria-label="URL"
            className="mt-3"
            placeholder="https://tu-negocio.cl/precios"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        ) : (
          <Textarea
            aria-label="Contenido"
            // Mono solo para el CSV del catálogo, donde las columnas importan;
            // un texto o unas preguntas son prosa y van en la letra de la
            // interfaz (Mesón: la mono nunca en prosa, #1346).
            className={cn('mt-3 text-sm', kind === 'catalogo' && 'font-mono')}
            rows={5}
            placeholder={PLACEHOLDER[kind]}
            value={contenido}
            onChange={(e) => setContenido(e.target.value)}
          />
        )}
        {/* El PDF tiene su propio botón: se sube y se indexa en un paso, así
            que un «Agregar e indexar» al lado sería un botón que no hace nada
            (#522). Antes acá había un texto que decía que la subida directa
            venía «con el onboarding» — ya llegó. */}
        {kind !== 'pdf' && (
          <Button
            className="mt-3 aria-disabled:opacity-50"
            aria-disabled={guardando || !puedeAgregar}
            tabIndex={puedeAgregar ? undefined : -1}
            onClick={() => void agregar()}
            data-testid="agregar-fuente"
          >
            {guardando ? 'Indexando…' : 'Agregar e indexar'}
          </Button>
        )}
      </section>

      {/* Traer markdown (#714). Sale de «¿sería bueno ponerle obsidian?»:
          Obsidian no encaja —de escritorio, de un usuario, sobre archivos
          locales— pero escribir en markdown y traerlo, sí. */}
      <section className={`mt-4 ${estilos.panel}`}>
        <h2 className={estilos.titulo}><Upload aria-hidden /> Traer archivos markdown</h2>
        <p className="mt-1 text-sm text-body">
          El nombre sale del contenido del archivo, y los enlaces entre páginas se conservan.
        </p>
        {/* Por la primitiva (#1144): el nativo decía «Choose Files · No file
            chosen», en inglés, en medio de una pantalla en español. */}
        <ElegirArchivo
          className="mt-3"
          acepta=".md,.markdown,text/markdown"
          varios
          deshabilitado={importando}
          etiqueta="Elegir archivos .md"
          aria-label="Archivos markdown"
          onElegir={(archivos) => void importar(archivos)}
        />
        {importando && <p className="ayuda mt-2">Indexando lo que llegó…</p>}
        {resumen && (
          <p className="mt-2 text-sm text-body">
            {resumen.importadas.length > 0 &&
              `Entraron ${resumen.importadas.length}: ${resumen.importadas.map((i) => i.nombre).join(', ')}.`}
            {resumen.fallidas.length > 0 && (
              <>
                {' '}
                {/* Se nombra cuál falló: «3 de 40 fallaron» obliga a revisarlos
                    todos a mano. */}
                No entraron {resumen.fallidas.length}:{' '}
                {resumen.fallidas.map((f) => `${f.archivo} (${f.motivo})`).join('; ')}
              </>
            )}
          </p>
        )}
      </section>

      </div>
      <div className={estilos.grupo}>
      <section className={estilos.panel}>
        <h2 className={estilos.titulo}><BookOpen aria-hidden /> Fuentes</h2>
        {fuentes === null ? (
          <Skeleton className="mt-3 h-20" />
        ) : fuentes.length === 0 ? (
          // Era un <p> que decía el problema y no la salida (#588). Es la
          // pantalla del onboarding: acá es donde el negocio le enseña a la
          // IA lo suyo, así que el vacío tiene que decir qué va a aparecer y
          // con qué acción — y ofrecer el camino del producto, pedírselo.
          <EstadoVacio
            compacto
            conMarca
            sinMarco
            className={estilos.vacioConocimiento}
            titulo="La IA todavía no sabe nada de tu negocio"
            descripcion="Sin nada cargado, el asistente no afirma ningún dato: te pasa la conversación."
            accion={{
              etiqueta: 'Agregar lo primero',
              onClick: () => tipoFuente.current?.focus(),
            }}
            pideleAIAxTi="Cárgame los horarios y precios de mi negocio en el conocimiento"
          />
        ) : (
          <ul className="mt-2 flex flex-col">
            {fuentes.map((f) => {
              const uso = fmtUso(f);
              return (
              <li key={f.id} className={estilos.filaFuente}>
                <div className="min-w-0 flex-[1_1_8rem]">
                  <p className="break-words text-sm font-semibold text-ink">{f.name}</p>
                  <p className="break-words text-xs text-muted">
                    {KIND_LABEL[f.kind]}
                    {f.chunkCount !== undefined && f.chunkCount > 0 && ` · ${f.chunkCount} pasajes`}
                    {f.validUntil && ` · vence ${new Date(f.validUntil).toLocaleDateString('es-CL')}`}
                    {f.error && ` · ${f.error}`}
                  </p>
                  {/* El uso (#714): una fuente que sostiene la mitad de las
                      respuestas y una que nadie usó nunca se veían idénticas.
                      Va como etiqueta y no solo con color, que es la regla de
                      Pulso: el color nunca es el único portador. */}
                  <p className="mt-1">
                    <Badge role={uso.role}>{uso.texto}</Badge>
                  </p>
                  {/* Los `[[enlaces]]` del documento. El que todavía no tiene
                      destino se muestra igual y se dice: es un documento que
                      falta, no un error. */}
                  {f.enlaces !== undefined && f.enlaces.length > 0 && (
                    <p className="mt-1 text-xs text-muted">
                      Enlaza a{' '}
                      {f.enlaces.map((e, i) => (
                        <span key={e.nombre}>
                          {i > 0 && ', '}
                          <span className={e.sourceId ? 'text-action-text' : 'text-warn-text'}>
                            {e.nombre}
                            {!e.sourceId && ' (sin cargar)'}
                          </span>
                        </span>
                      ))}
                    </p>
                  )}
                </div>
                <Badge role={ESTADO[f.status].role}>{ESTADO[f.status].label}</Badge>
                {/* Lo aprendido de los chats (#1406): entra a su revisión, y
                    de ahí salen aprobar, descartar y borrar. Acá no se ofrece
                    ni reindexar (aún no tiene nada indexado) ni eliminar
                    directo: la revisión es la única puerta, para que la
                    decisión de qué entra al asistente se tome viendo las
                    entradas. */}
                {f.status === 'por_revisar' && (
                  <Button variant="secundario" size="chico" onClick={() => setRevisando(f.id)}>
                    Revisar lo aprendido
                  </Button>
                )}
                {/* Reindexar (#447): la ruta existía y no la llamaba nadie,
                    así que una fuente que falló o que venció solo se podía
                    arreglar borrándola y volviendo a subirla — perdiendo
                    su historial. Se ofrece donde tiene sentido: en la que
                    no está sirviendo. */}
                {(f.status === 'failed' || f.status === 'expired') && (
                  <Button
                    variant="secundario"
                    size="chico"
                    disabled={reindexando === f.id}
                    onClick={() => void reindexar(f.id)}
                  >
                    {reindexando === f.id ? 'Reindexando…' : 'Reindexar'}
                  </Button>
                )}
                {/* Reindexar NO se ofrece sobre una fuente sin su archivo
                    (#631): el documento ya no está, así que volver a indexarlo
                    no puede salir bien. Lo que queda es terminar de borrarla
                    —el archivo ya no está, el borrado completa— y subir el
                    documento de nuevo, que es el control que está arriba en
                    esta misma pantalla. */}
                {f.status !== 'por_revisar' && (
                <Button
                      variant="quitar" size="chico" onClick={() => void eliminar(f.id)}>
                  {f.status === 'delete_failed' ? 'Terminar de borrar' : 'Eliminar'}
                </Button>
                )}
              </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={estilos.panel}>
        <h2 className={estilos.titulo}><Search aria-hidden /> Prueba qué encontraría la IA</h2>
        <div className="mt-3 flex gap-2">
          <Input
            aria-label="Pregunta de prueba"
            placeholder="Ej: ¿cuánto cuesta la manicure?"
            className="min-w-0"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void probar()}
          />
          <Button variant="secundario" onClick={() => void probar()}>Probar</Button>
        </div>
        {/* El catálogo primero: si la pregunta toca un producto, el precio
            exacto manda sobre cualquier pasaje de texto que lo mencione. */}
        {productos !== null && productos.length > 0 && (
          <div className="mt-3">
            <p className="rotulo">Del catálogo, con precio exacto</p>
            <ul className="mt-2 flex flex-col gap-2">
              {productos.map((p) => (
                <li key={`${p.sku ?? p.name}`} className="rounded-campo border border-line bg-bg p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">{p.name}</span>
                    <span className="dato text-ink">
                      {p.price === null ? 'sin precio' : fmtClp(p.price)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {p.sku ? `SKU ${p.sku} · ` : ''}
                    {p.stock === null ? 'sin stock declarado' : `${p.stock} en stock`} · {p.sourceName}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {resultado && (
          <div className="mt-3">
            {resultado.expiredSources.length > 0 && (
              <p className="mb-2 rounded-campo border border-warn-soft-br bg-warn-soft px-3 py-2 text-sm text-warn-text">
                Fuentes vencidas que la IA ya no usa: {resultado.expiredSources.join(', ')}.
              </p>
            )}
            {resultado.hits.length === 0 ? (
              <p className="text-sm text-muted">Nada por aquí: con esto la IA diría que no lo sabe (o escalaría).</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {resultado.hits.map((h, i) => (
                  <li key={i} className="rounded-campo border border-line bg-bg p-3 text-sm">
                    <p className="text-body">{h.content}</p>
                    <p className="dato mt-1 text-muted">según {h.sourceName} · afinidad {(h.score * 100).toFixed(0)} %</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
      </div>
      {aviso && <AvisoResultado>{aviso}</AvisoResultado>}
      </div>
      )}
    </div>
  );
}
