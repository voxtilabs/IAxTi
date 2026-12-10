'use client';

import { AvisoResultado, EncabezadoDePagina, ElegirArchivo } from '@iaxti/ui/react';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FileSearch, Upload } from 'lucide-react';
import { Badge, Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from '../tenant-switcher';
import { apiFetch, mensajeDeError } from '../../lib/api';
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
  const tenant = useSelectedTenant();
  return <ImportarDelNegocio key={tenant ?? ''} tenant={tenant} />;
}

function ImportarDelNegocio({ tenant }: { tenant: string | null }) {
  const { session, config } = useSession();
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [resultado, setResultado] = useState<{ created: number; skipped: number } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const lectura = useRef(0);

  function cambiarCsv(texto: string) {
    setCsv(texto);
    setPreview(null);
    setResultado(null);
    setAviso(null);
  }

  async function api<T>(path: string, body: unknown): Promise<T> {
    if (!session || !tenant) throw new Error('Elige un negocio en el selector.');
    return apiFetch<T>(config, session, tenant, path, { method: 'POST', body: JSON.stringify(body) });
  }

  async function verPrevia(mapping?: Record<number, string>) {
    if (trabajando || leyendo) return;
    setAviso(null);
    setResultado(null);
    setTrabajando(true);
    try {
      setPreview(await api<Preview>('/contacts/import/preview', { csv, mapping }));
    } catch (err) {
      setAviso(mensajeDeError(err));
    } finally {
      setTrabajando(false);
    }
  }

  async function confirmar() {
    if (!preview || trabajando || leyendo) return;
    setTrabajando(true);
    setAviso(null);
    try {
      setResultado(await api('/contacts/import/confirm', { csv, mapping: preview.mapping }));
      setPreview(null);
      setCsv('');
    } catch (err) {
      setAviso(mensajeDeError(err));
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
        className={estilos.cabeceraImportar}
      />

      <section className={estilos.origenCsv} aria-label="Origen de los contactos" aria-busy={leyendo || trabajando}>
        {/* Por la primitiva (#1144). Tenía las clases `file:` —el botón con
            la piel de Pulso y el texto de al lado todavía del navegador, en
            inglés—, que es media solución y la peor de las tres que había. */}
        <div className={estilos.controlArchivo}>
          <Upload className={estilos.iconoArchivo} size={15} aria-hidden="true" />
          <ElegirArchivo
            acepta=".csv,text/csv"
            etiqueta="Elegir archivo CSV"
            aria-label="Archivo CSV"
            deshabilitado={trabajando || !tenant}
            className={estilos.archivo}
            onElegir={async (archivos) => {
              const archivo = archivos?.[0];
              if (!archivo) return;
              const numero = ++lectura.current;
              setLeyendo(true);
              try {
                const texto = await archivo.text();
                if (numero === lectura.current) cambiarCsv(texto);
              } catch (err) {
                if (numero === lectura.current) setAviso(mensajeDeError(err));
              } finally {
                if (numero === lectura.current) setLeyendo(false);
              }
            }}
          />
        </div>
        <label className={estilos.etiquetaCsv}>
          Contenido CSV
          <Textarea
            placeholder={'nombre;telefono;rut\nMaría Paz;+56 9 1234 5678;11.111.111-1'}
            rows={6}
            className={`dato text-sm ${estilos.contenidoCsv}`}
            value={csv}
            disabled={trabajando || !tenant}
            onChange={(e) => {
              lectura.current += 1;
              setLeyendo(false);
              cambiarCsv(e.target.value);
            }}
          />
        </label>
        <div>
          <Button className={estilos.accionCsv} onClick={() => void verPrevia()} disabled={!tenant || !csv.trim() || trabajando || leyendo}>
            <FileSearch size={16} aria-hidden="true" />
            {leyendo ? 'Leyendo archivo…' : trabajando ? 'Revisando…' : 'Ver la vista previa'}
          </Button>
        </div>
        <p className={estilos.notaCsv}>
          Los contactos se importan <strong>sin consentimiento</strong>. Puedes escribirles cuando te contacten primero
          o cuando registres su autorización.
        </p>
      </section>

      {aviso && (
        <AvisoResultado tono="error">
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
          <h2 className="text-lg font-semibold text-ink">Vista previa</h2>
          <p className="mt-1 text-sm text-muted">
            Ajusta a qué campo va cada columna si adivinamos mal. Nada se guarda todavía.
          </p>
          <div className={estilos.tablaPrevia} role="region" aria-label="Vista previa de la importación" tabIndex={0}>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-rest">
                  <th className="rotulo px-3 py-2 text-left">Fila</th>
                  {preview.headers.map((h, i) => (
                    <th key={i} className="px-3 py-2 text-left">
                      <span className={estilos.columnaCsv}>{h}</span>
                      <Select
                        value={preview.mapping[i] ?? SIN_CAMPO}
                        disabled={trabajando || leyendo}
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
          <div className="mt-4 flex items-center gap-4">
            <Button className={estilos.accionCsv} onClick={() => void confirmar()} disabled={preview.validas === 0 || trabajando || leyendo}>
              Importar {preview.validas} contactos
            </Button>
            <span className="text-sm text-muted">
              {preview.rows.length - preview.validas} filas quedan fuera (errores o repetidas).
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
