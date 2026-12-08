'use client';

import { AvisoResultado } from './ui/avisos';
import { EstadoVacio } from './estado-vacio';
import { Skeleton } from './ui/skeleton';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Search, ShieldCheck } from 'lucide-react';
import { Badge, type BadgeRole } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';

// El explorador del libro de auditoría (#72, SPEC §13). EL MISMO componente
// para el SuperAdmin (todos los tenants) y para el ADMIN de un tenant: lo
// único que cambia es el fetcher que le pasan y el filtro por tenant.

export interface AuditRow {
  id: number | string;
  tenant_id?: string;
  actor: string;
  actor_kind: string;
  action: string;
  resource: string | null;
  resource_id?: string | null;
  result: string | null;
  ip?: string | null;
  occurred_at: string;
}

export interface ChainCheckDto {
  valid: boolean;
  entries: number;
  brokenAtId?: number | null;
}

export interface SignedExportDto {
  format: string;
  sha256: string;
  signature: string | null;
  rows: number;
  payload: string;
}

export interface AuditFetcher {
  search(params: Record<string, string>): Promise<AuditRow[]>;
  /**
   * La misma búsqueda, con el cursor de la página siguiente (#799).
   *
   * Opcional porque el explorador se usa en dos lados y el `search` de
   * siempre sigue siendo válido: sin esto, no hay «ver más» y se ve lo mismo
   * que antes. Con esto, el libro deja de cortarse en cien sin decirlo.
   */
  searchPaginado?(
    params: Record<string, string>,
  ): Promise<{ entries: AuditRow[]; nextCursor: string | null }>;
  verify(tenantId?: string): Promise<ChainCheckDto>;
  exportar(format: 'csv' | 'json', params: Record<string, string>): Promise<SignedExportDto>;
  /** Solo el explorador global trae el filtro por tenant. */
  global?: boolean;
}

const CAMPOS = [
  { name: 'actor', label: 'Actor' },
  { name: 'actorKind', label: 'Tipo de actor' },
  { name: 'action', label: 'Acción' },
  { name: 'resource', label: 'Recurso' },
  { name: 'result', label: 'Resultado' },
  { name: 'ip', label: 'IP' },
  { name: 'from', label: 'Desde (AAAA-MM-DD)' },
  { name: 'to', label: 'Hasta (AAAA-MM-DD)' },
];

const TIPO_ACTOR: Record<string, string> = {
  user: 'Persona',
  agent: 'Agente',
  system: 'Sistema',
  apikey: 'API key',
  superadmin: 'SuperAdmin',
};

const RESULTADOS = new Map<string, { etiqueta: string; tono: BadgeRole }>([
  ['ok', { etiqueta: 'Correcto', tono: 'good' }],
  ['success', { etiqueta: 'Correcto', tono: 'good' }],
  ['denied', { etiqueta: 'Denegado', tono: 'bad' }],
  ['error', { etiqueta: 'Error', tono: 'bad' }],
]);

function ResultadoAuditoria({ codigo, adaptable }: { codigo: string; adaptable: boolean }) {
  if (!adaptable) return <Badge role={codigo === 'ok' ? 'good' : 'bad'}>{codigo}</Badge>;
  const resultado = RESULTADOS.get(codigo);
  return <Badge role={resultado?.tono ?? 'neutral'} title={codigo} data-audit-result={codigo}>{resultado?.etiqueta ?? codigo}</Badge>;
}

export function AuditExplorer({ fetcher, adaptable = false }: { fetcher: AuditFetcher; adaptable?: boolean }) {
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [filas, setFilas] = useState<AuditRow[] | null>(null);
  /** Desde dónde sigue; `null` es «no hay más» y `undefined` «todavía no sé». */
  const [siguiente, setSiguiente] = useState<string | null>(null);
  const [trayendoMas, setTrayendoMas] = useState(false);
  const [cadena, setCadena] = useState<ChainCheckDto | null>(null);
  const [firma, setFirma] = useState<SignedExportDto | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const consulta = useRef(0);
  const aplicados = useRef<Record<string, string>>({});

  const limpios = useCallback(
    () => Object.fromEntries(Object.entries(filtros).filter(([, v]) => v.trim())),
    [filtros],
  );

  /**
   * Una búsqueda, por el camino paginado si el fetcher lo tiene.
   *
   * El `cursor: ''` no sobra: la ruta devuelve la forma nueva solo cuando el
   * parámetro está PRESENTE, y en la primera página todavía no hay desde
   * dónde seguir. Mandarlo vacío es cómo se pide la primera.
   */
  const traer = useCallback(
    async (params: Record<string, string>) => {
      if (!fetcher.searchPaginado) {
        return { entries: await fetcher.search(params), nextCursor: null };
      }
      return fetcher.searchPaginado({ ...params, cursor: '' });
    },
    [fetcher],
  );

  const pedir = useCallback((params: Record<string, string>) => {
    const actual = ++consulta.current;
    aplicados.current = params;
    setCargando(true);
    setTrayendoMas(false);
    setAviso(null);
    setErrorBusqueda(null);
    void traer(params)
      .then((r) => {
        if (consulta.current !== actual) return;
        setFilas(r.entries);
        setSiguiente(r.nextCursor);
      })
      .catch((err: Error) => {
        if (consulta.current !== actual) return;
        if (adaptable) {
          setFilas(null);
          setSiguiente(null);
          setErrorBusqueda(err.message);
        } else {
          setAviso(err.message);
        }
      })
      .finally(() => {
        if (consulta.current === actual) setCargando(false);
      });
  }, [adaptable, traer]);

  const buscar = useCallback(() => pedir(limpios()), [pedir, limpios]);

  /**
   * La página siguiente se AGREGA abajo, no reemplaza.
   *
   * Reemplazar obligaría a volver atrás para releer lo de arriba, y acá se
   * está siguiendo el rastro de un hecho: lo que se lee es la secuencia.
   */
  const verMas = useCallback(() => {
    if (!fetcher.searchPaginado || !siguiente) return;
    const actual = consulta.current;
    setTrayendoMas(true);
    setAviso(null);
    fetcher
      .searchPaginado({ ...(adaptable ? aplicados.current : limpios()), cursor: siguiente })
      .then((r) => {
        if (consulta.current !== actual) return;
        setFilas((previas) => [...(previas ?? []), ...r.entries]);
        setSiguiente(r.nextCursor);
      })
      .catch((err: Error) => {
        if (consulta.current === actual) setAviso(err.message);
      })
      .finally(() => {
        if (consulta.current === actual) setTrayendoMas(false);
      });
  }, [adaptable, fetcher, limpios, siguiente]);

  /**
   * La accion del estado vacio: quitar los filtros y volver a buscar (#588).
   *
   * Un estado vacio que solo dice «no hay nada» es un callejon, y la regla de
   * Pulso pide la accion que lo provoca. Aca la accion correcta es la que
   * deshace lo unico que pudo esconder las filas: los filtros.
   *
   * Y no se limpia sin buscar: dejar los campos en blanco y la tabla igual
   * seria pedirle a la persona que adivine que ahora tiene que apretar Buscar.
   */
  const limpiarYBuscar = useCallback(() => {
    setFiltros({});
    pedir({});
  }, [pedir]);

  // Primera carga sin filtros: el libro se abre en la última página escrita.
  // Solo al montar — después manda el botón, no cada tecla del filtro.
  const [cargadoUnaVez, setCargadoUnaVez] = useState(false);
  useEffect(() => {
    if (cargadoUnaVez) return;
    setCargadoUnaVez(true);
    pedir({});
  }, [cargadoUnaVez, pedir]);

  useEffect(() => () => {
    consulta.current += 1;
  }, []);

  const campos = fetcher.global
    ? [{ name: 'tenantId', label: 'Tenant (uuid)' }, ...CAMPOS]
    : CAMPOS;

  const correrVerify = () => {
    setAviso(null);
    fetcher
      .verify(filtros.tenantId)
      .then(setCadena)
      .catch((err: Error) => setAviso(err.message));
  };

  const Filtros = adaptable ? 'form' : 'div';
  const etiqueta = (nombre: string) => adaptable && <span className="hidden" data-audit-label aria-hidden>{nombre}</span>;

  return (
    <div>
      <Filtros
        className="pulso-panel rounded-tarjeta border border-line bg-raised p-4"
        onSubmit={adaptable ? (e) => {
          e.preventDefault();
          if (!cargando) buscar();
        } : undefined}
      >
        {adaptable && <h2 data-audit-title>Buscar registros</h2>}
        <div data-audit-filters className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {campos.map((c) => {
            const input = (
              <Input
                key={c.name}
                aria-label={c.label}
                placeholder={adaptable ? (c.name === 'from' || c.name === 'to' ? 'AAAA-MM-DD' : undefined) : c.label}
                value={filtros[c.name] ?? ''}
                onChange={(e) => setFiltros({ ...filtros, [c.name]: e.target.value })}
              />
            );
            return adaptable
              ? <label key={c.name}>{c.label.replace(' (AAAA-MM-DD)', '')}{input}</label>
              : input;
          })}
        </div>
        <div data-audit-actions className="mt-3 flex flex-wrap gap-2">
          <Button type={adaptable ? 'submit' : 'button'} onClick={adaptable ? undefined : buscar} disabled={cargando}>
            {adaptable && <Search aria-hidden className="size-4" />}
            {cargando ? 'Buscando…' : 'Buscar'}
          </Button>
          <Button variant="secundario" onClick={correrVerify}>
            {adaptable && <ShieldCheck aria-hidden className="size-4" />}
            Verificar cadena
          </Button>
          {(['csv', 'json'] as const).map((f) => (
            <Button
              key={f}
              variant="secundario"
              onClick={() =>
                void fetcher
                  .exportar(f, limpios())
                  .then(setFirma)
                  .catch((err: Error) => setAviso(err.message))
              }
            >
              {adaptable && <ArrowDownToLine aria-hidden className="size-4" />}
              Exportar {f.toUpperCase()}
            </Button>
          ))}
        </div>

        {cadena && (
          <div
            className={`mt-3 rounded-campo border px-3 py-2 text-sm ${
              cadena.valid
                ? 'border-good-soft-br bg-good-soft text-good-text'
                : 'border-bad-soft-br bg-bad-soft text-bad-text'
            }`}
          >
            {cadena.valid
              ? `Cadena íntegra: ${cadena.entries} entradas encadenadas sin un solo hueco.`
              : `Cadena ROTA en la entrada ${cadena.brokenAtId}. Alguien tocó el libro por debajo.`}
          </div>
        )}

        {firma && (
          <div className="mt-3 rounded-campo border border-line bg-bg p-3">
            <p className="rotulo">
              Export {firma.format.toUpperCase()} · {firma.rows} filas
            </p>
            <p className="dato mt-1 break-all text-xs text-muted">sha256: {firma.sha256}</p>
            <p className="dato break-all text-xs text-muted">
              firma:{' '}
              {firma.signature ?? (
                <span className="text-warn-text">
                  sin firmar — al servidor le falta AUDIT_EXPORT_SECRET
                </span>
              )}
            </p>
            <textarea
              readOnly
              aria-label="Contenido exportado"
              className="dato mt-2 h-32 w-full rounded-campo border border-line bg-raised p-2 text-xs text-body"
              value={firma.payload}
            />
          </div>
        )}

        {errorBusqueda && <p role="alert" className="mt-3 text-sm text-bad-text">{errorBusqueda} Puedes volver a buscar.</p>}
        {aviso && (
          <AvisoResultado>
            {aviso}
          </AvisoResultado>
        )}
      </Filtros>

      {/* A 360 px el vacío explicativo ocupa 408 px; reservar el mismo marco
          evita el salto también cuando la consulta vuelve sin entradas. */}
      <div data-audit-results className="mt-4 overflow-x-auto pulso-panel rounded-tarjeta border border-line bg-raised max-[399px]:min-h-[408px]">
        {adaptable && <h2 data-audit-title>Actividad registrada</h2>}
        <table role={adaptable ? 'table' : undefined} aria-label={adaptable ? 'Actividad de auditoría' : undefined} className="w-full min-w-[46rem] text-sm">
          <thead role={adaptable ? 'rowgroup' : undefined}>
            <tr role={adaptable ? 'row' : undefined} className="border-b border-line bg-rest text-left">
              {['Cuándo', ...(fetcher.global ? ['Tenant'] : []), 'Actor', 'Tipo', 'Acción', 'Recurso', 'IP', 'Resultado'].map(
                (h) => (
                  <th key={h} scope="col" role={adaptable ? 'columnheader' : undefined} className="rotulo px-3 py-2 font-normal">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody role={adaptable ? 'rowgroup' : undefined}>
            {/*
              Mientras busca NO se muestran las filas viejas (#588).

              Lo normal en una tabla es dejar el resultado anterior puesto
              mientras llega el nuevo, y acá eso es peor: las filas que se ven
              NO coinciden con los filtros que la persona acaba de escribir.
              En un libro de auditoría, mostrar registros que no corresponden
              a lo que se preguntó no es un detalle de estilo — es una
              respuesta equivocada a una pregunta concreta, y alguien puede
              concluir que algo pasó, o que no pasó, mirando filas de otra
              consulta.

              Así que durante la búsqueda manda el esqueleto de abajo, que no
              afirma nada.
            */}
            {(cargando ? [] : filas ?? []).map((f) => (
              <tr key={String(f.id)} role={adaptable ? 'row' : undefined} className="border-b border-line last:border-0">
                <td role={adaptable ? 'cell' : undefined} data-audit-column="date" className="dato whitespace-nowrap px-3 py-2 text-xs text-muted">
                  {etiqueta('Cuándo')}
                  {new Date(f.occurred_at).toLocaleString('es-CL')}
                </td>
                {fetcher.global && (
                  <td role={adaptable ? 'cell' : undefined} className="dato px-3 py-2 text-xs text-faint">
                    {etiqueta('Tenant')}
                    {String(f.tenant_id ?? '').slice(0, 8)}
                  </td>
                )}
                <td role={adaptable ? 'cell' : undefined} data-audit-column="actor" title={adaptable ? f.actor : undefined} className="dato px-3 py-2 text-xs text-body">
                  {etiqueta('Actor')}{f.actor.slice(0, 13)}
                </td>
                <td role={adaptable ? 'cell' : undefined} data-audit-column="actor-kind" className="px-3 py-2 text-xs text-body">
                  {etiqueta('Tipo')}
                  {TIPO_ACTOR[f.actor_kind] ?? f.actor_kind}
                </td>
                <td role={adaptable ? 'cell' : undefined} data-audit-column="action" title={adaptable ? f.action : undefined} className="dato px-3 py-2 text-xs text-ink">
                  {etiqueta('Acción')}
                  {adaptable ? f.action.split('.').map((parte, i, partes) => (
                    <Fragment key={i}>{parte}{i < partes.length - 1 && <>.<wbr /></>}</Fragment>
                  )) : f.action}
                </td>
                <td role={adaptable ? 'cell' : undefined} data-audit-column="resource" title={adaptable ? f.resource_id ?? undefined : undefined} className="dato px-3 py-2 text-xs text-muted">
                  {etiqueta('Recurso')}
                  {f.resource}
                  {f.resource_id ? ` · ${String(f.resource_id).slice(0, 8)}` : ''}
                </td>
                <td role={adaptable ? 'cell' : undefined} data-audit-column="ip" className="dato px-3 py-2 text-xs text-muted">
                  {etiqueta('IP')}{f.ip ?? '—'}
                </td>
                <td role={adaptable ? 'cell' : undefined} data-audit-column="result" className="px-3 py-2 text-xs">
                  {etiqueta('Resultado')}
                  {f.result ? (
                    <ResultadoAuditoria codigo={f.result} adaptable={adaptable} />
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {/*
          Tres pixeles distintos para tres cosas distintas (#588).

          Antes había uno: la tabla en blanco servía para «cargando», para
          «no busqué todavía» y para «no hay nada». El issue lo anotó así —
          «es la pantalla donde alguien va a buscar qué pasó, y no distingue
          no hay registros de no cargó»— y la excepción de la guarda lo decía
          con más precisión: «el mismo pixel sirve para buscando y para no hay
          nada».

          Y eso duele acá más que en otras pantallas: el libro de auditoría es
          donde alguien entra cuando algo pasó y necesita saber qué. Una tabla
          vacía que puede significar «nadie hizo nada» o «no cargó» no sirve
          para decidir nada, y en la segunda lectura es peor que un error:
          parece una respuesta.

          Sin filas y con un error, el aviso de arriba ofrece volver a buscar.
        */}
        {cargando && (
          <div aria-busy="true" aria-label="Buscando en el libro de auditoría" data-audit-loading className="flex flex-col gap-2 px-3 py-3">
            {/*
              Cinco filas, medidas junto al encabezado y el resumen: 325 px
              frente a 328 con cinco entradas a 360 px (#588). Las barras de
              32 px dejaban el marco 73 px más corto.
            */}
            {[0, 1, 2, 3, 4].map((n) => (
              <Skeleton key={n} className="h-control w-full" />
            ))}
          </div>
        )}
        {!cargando && filas !== null && filas.length === 0 && (
          <EstadoVacio
            compacto
            className="m-3"
            titulo="No hay nada registrado con esos filtros"
            descripcion={
              'El libro guarda cada acción importante con quién, cuándo y desde dónde. Si esperabas ' +
              'ver algo, prueba con un rango de fechas más amplio o quita algún filtro: lo que no ' +
              'coincide no aparece, y el libro no se puede editar ni borrar.'
            }
            accion={{ etiqueta: 'Buscar sin filtros', onClick: limpiarYBuscar }}
          />
        )}
        {/* Cuántas se están viendo, y cómo traer más (#799).
            El conteo va SIEMPRE que haya filas, no solo cuando falta página:
            «100 entradas» sin más contexto es justo lo que hacía creer que el
            libro tenía cien y nada más. */}
        {!cargando && filas !== null && filas.length > 0 && (
          <p className="flex flex-wrap items-center gap-3 border-t border-line p-3 text-sm text-muted">
            <span>
              {filas.length === 1 ? '1 entrada' : `${filas.length} entradas`}
              {siguiente ? ' — hay más' : ''}
            </span>
            {siguiente && (
              <Button variant="fantasma" size="chico" onClick={verMas} disabled={trayendoMas}>
                {trayendoMas ? 'Trayendo…' : 'Ver más'}
              </Button>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
