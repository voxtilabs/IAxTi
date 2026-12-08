'use client';

import { AvisoResultado, EncabezadoDePagina } from '@iaxti/ui/react';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FileSearch, Upload } from 'lucide-react';
import { Badge, Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea, useSession } from '@iaxti/ui/react';
import { selectedTenant } from '../tenant-switcher';
import { apiFetch } from '../../lib/api';
import estilos from './ficha-y-cartera.module.css';

// Importación CSV (#34, SPEC §10): mapeo de columnas, validación fila por
// fila con el formato único de errores, y NADA se escribe hasta confirmar.
// Los importados nacen sin opt-in.

interface FilaPreview {
  fila: number;
  ok: boolean;
  data?: { phone: string; name?: string; email?: string; rut?: string };
  errores: Array<{ field: string; message: string }>;
  duplicadoEnArchivo: boolean;
  yaExiste: boolean;
}

interface Preview {
  headers: string[];
  mapping: Record<number, string>;
  rows: FilaPreview[];
  validas: number;
}

/**
 * Radix reserva la cadena vacía para "sin selección", así que una opción
 * elegible no puede valer ''. La columna que no se importa usa este
 * centinela y se traduce de vuelta al salir.
 */
const SIN_CAMPO = '__sin_campo__';

const CAMPOS = [
  { value: '', label: '(ignorar)' },
  { value: 'phone', label: 'Teléfono' },
  { value: 'name', label: 'Nombre' },
  { value: 'email', label: 'Correo' },
  { value: 'rut', label: 'RUT' },
];

export function Importar() {
  const { session, config } = useSession();
  const inputArchivo = useId();
  const [csv, setCsv] = useState('');
  const [nombreArchivo, setNombreArchivo] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const tituloPreview = useRef<HTMLHeadingElement>(null);
  const habiaPreview = useRef(false);
  const [resultado, setResultado] = useState<{ created: number; skipped: number } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const tenant = typeof window !== 'undefined' ? selectedTenant() : null;
  const filasFuera = preview ? preview.rows.length - preview.validas : 0;

  useEffect(() => {
    if (preview && !habiaPreview.current) tituloPreview.current?.focus();
    habiaPreview.current = Boolean(preview);
  }, [preview]);

  function actualizarContenido(texto: string, archivo = '') {
    setCsv(texto);
    setNombreArchivo(archivo);
    setPreview(null);
  }

  async function api<T>(path: string, body: unknown): Promise<T> {
    if (!session || !tenant) throw new Error('Elige un negocio en el selector.');
    return apiFetch<T>(config, session, tenant, path, { method: 'POST', body: JSON.stringify(body) });
  }

  async function verPrevia(mapping?: Record<number, string>) {
    setAviso(null);
    setResultado(null);
    setTrabajando(true);
    try {
      setPreview(await api<Preview>('/contacts/import/preview', { csv, mapping }));
    } catch (err) {
      setAviso((err as Error).message);
    } finally {
      setTrabajando(false);
    }
  }

  async function confirmar() {
    if (!preview) return;
    setTrabajando(true);
    setAviso(null);
    try {
      setResultado(await api('/contacts/import/confirm', { csv, mapping: preview.mapping }));
      setPreview(null);
      setCsv('');
      setNombreArchivo('');
    } catch (err) {
      setAviso((err as Error).message);
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <div className={estilos.importacion}>
      <Link href="/contactos" className={estilos.retorno}><ArrowLeft size={15} aria-hidden="true" /> Volver a contactos</Link>
      <EncabezadoDePagina
        titulo="Importar desde una planilla"
        apoyo="Sube un archivo CSV o pega su contenido. Puedes revisar las filas antes de importar."
      />
      <section className={estilos.origenCsv} aria-label="Origen de los contactos">
        <div className={estilos.archivo}>
          <input
            id={inputArchivo}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            disabled={trabajando}
            onChange={(e) => {
              const archivo = e.target.files?.[0];
              if (!archivo) return;
              e.target.value = '';
              setTrabajando(true);
              void archivo.text().then((contenido) => {
                actualizarContenido(contenido, archivo.name);
                setAviso(null);
              }).catch(() => setAviso('No pudimos leer el archivo CSV.')).finally(() => setTrabajando(false));
            }}
          />
          <label htmlFor={inputArchivo} className={estilos.elegirArchivo}><Upload size={15} aria-hidden="true" /> Elegir archivo CSV</label>
          {nombreArchivo && <span role="status">{nombreArchivo}</span>}
        </div>
        <label className="grid gap-1.5 text-sm font-medium text-ink">
          Contenido CSV
          <Textarea
            placeholder={'nombre;telefono;rut\nMaría Paz;+56 9 1234 5678;11.111.111-1'}
            rows={6}
            className={`dato text-sm ${estilos.contenidoCsv}`}
            value={csv}
            disabled={trabajando}
            onChange={(e) => actualizarContenido(e.target.value)}
          />
        </label>
        <div>
          <Button onClick={() => void verPrevia()} disabled={!csv.trim() || trabajando}>
            <FileSearch size={16} aria-hidden="true" />
            {trabajando ? 'Revisando…' : 'Ver la vista previa'}
          </Button>
        </div>
        <p className="max-w-prose text-sm text-muted">Los contactos se importan sin consentimiento. Puedes escribirles cuando te contacten primero o cuando registres su autorización.</p>
      </section>

      {aviso && (
        <AvisoResultado>
          {aviso}
        </AvisoResultado>
      )}

      {resultado && (
        <AvisoResultado tono="success">
          Listo: {resultado.created} contactos creados, {resultado.skipped} filas saltadas.
        </AvisoResultado>
      )}

      {preview && (
        <div className="mt-8">
          <h2 ref={tituloPreview} tabIndex={-1} className="text-lg font-bold text-ink">Vista previa</h2>
          <p className="mt-1 text-sm text-muted">
            Ajusta a qué campo va cada columna si adivinamos mal. Nada se guarda todavía.
          </p>
          <div
            className={estilos.tablaPrevia}
            tabIndex={0}
            role="region"
            aria-label="Columnas y filas del CSV"
          >
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-rest">
                  <th className="rotulo px-3 py-2 text-left">Fila</th>
                  {preview.headers.map((h, i) => (
                    <th key={i} className="px-3 py-2 text-left">
                      <span className={estilos.columnaCsv} title={h}>{h}</span>
                      <Select
                        value={preview.mapping[i] ?? SIN_CAMPO}
                        disabled={trabajando}
                        onValueChange={(valor) => {
                          const mapping = { ...preview.mapping };
                          if (valor && valor !== SIN_CAMPO) mapping[i] = valor;
                          else delete mapping[i];
                          void verPrevia(mapping);
                        }}
                      >
                        <SelectTrigger className={estilos.selectorCsv} aria-label={`Campo para la columna ${h}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CAMPOS.map((c) => (
                            <SelectItem key={c.value} value={c.value || SIN_CAMPO}>{c.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </th>
                  ))}
                  <th className="px-3 py-2 text-left">Estado</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 50).map((fila) => (
                  <tr key={fila.fila} className="border-t border-line">
                    <td className="dato px-3 py-2 text-muted">{fila.fila}</td>
                    {preview.headers.map((_, i) => (
                      <td key={i} className="max-w-40 truncate px-3 py-2 text-body">
                        {fila.data && preview.mapping[i]
                          ? (fila.data[preview.mapping[i] as keyof typeof fila.data] ?? '')
                          : ''}
                      </td>
                    ))}
                    <td className="px-3 py-2">
                      {fila.yaExiste ? (
                        <Badge role="neutral">Ya existe</Badge>
                      ) : fila.duplicadoEnArchivo ? (
                        <Badge role="warn">Repetida en el archivo</Badge>
                      ) : fila.ok ? (
                        <Badge role="good">Lista</Badge>
                      ) : (
                        fila.errores.map((e) => (
                          <span key={e.field} className="block text-xs text-bad-text">
                            {e.message}
                          </span>
                        ))
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.rows.length > 50 && (
            <p className="mt-2 text-xs text-muted">
              Mostrando 50 de {preview.rows.length} filas; la validación corrió sobre todas.
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={() => void confirmar()} disabled={preview.validas === 0 || trabajando}>
              Importar {preview.validas} {preview.validas === 1 ? 'contacto' : 'contactos'}
            </Button>
            {filasFuera > 0 && (
              <span className="text-sm text-muted">
                {filasFuera === 1 ? '1 fila queda fuera' : `${filasFuera} filas quedan fuera`} por errores o duplicados.
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
