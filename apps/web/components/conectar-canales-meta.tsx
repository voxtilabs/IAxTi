'use client';

import { useEffect, useRef, useState } from 'react';
import { AvisoResultado, Button, EstadoVacio, Skeleton, nombreCanal, useSession } from '@iaxti/ui/react';
import { apiFetch, avisoDe, type Aviso } from '../lib/api';
import { useSelectedTenant } from './tenant-switcher';
import { useCarga } from './use-carga';
import { AvisoDeCarga } from './aviso-de-carga';
import { Link2 } from 'lucide-react';
import { IconoDeMarca } from './icono-de-marca';
import estilos from './canales.module.css';

interface Opcion { senderId: string; kind: 'instagram' | 'messenger'; name: string }
interface Cuenta { id: string; kind: string; name: string; state: 'active' }
interface ConectarCanalesMetaProps {
  onConectado: (cuenta: Cuenta) => void;
}

export function ConectarCanalesMeta({ onConectado }: ConectarCanalesMetaProps) {
  const { session } = useSession();
  const tenant = useSelectedTenant();
  if (!session || !tenant) return null;
  // El montaje pertenece a una sesión/tenant. Una respuesta tardía nunca
  // sustituye las opciones ni muestra el resultado en el negocio siguiente.
  return <Conexiones key={`${tenant}:${session.access_token}`} onConectado={onConectado} />;
}

function Conexiones({ onConectado }: ConectarCanalesMetaProps) {
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const { carga, recargando, reintentar, reemplazar } = useCarga<Opcion[]>('/channels/conexiones-disponibles');
  const [enCurso, setEnCurso] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ opcion: string; error: Aviso } | null>(null);
  const viva = useRef(true);
  const ocupada = useRef(false);
  useEffect(() => { viva.current = true; return () => { viva.current = false; }; }, []);

  async function conectar(opcion: Opcion) {
    if (!session || !tenant || ocupada.current || recargando || carga.estado !== 'ok') return;
    const clave = `${opcion.senderId}:${opcion.kind}`;
    ocupada.current = true;
    setEnCurso(clave);
    setAviso(null);
    try {
      const cuenta = await apiFetch<Cuenta>(config, session, tenant, '/channels/conectar', {
        method: 'POST', body: JSON.stringify({ senderId: opcion.senderId, kind: opcion.kind }),
      });
      if (!viva.current) return;
      reemplazar(carga.dato.filter((o) => o.senderId !== opcion.senderId || o.kind !== opcion.kind));
      onConectado(cuenta);
    } catch (error) {
      if (viva.current) setAviso({ opcion: clave, error: avisoDe(error) });
    } finally {
      ocupada.current = false;
      if (viva.current) setEnCurso(null);
    }
  }

  const buscando = carga.estado === 'cargando' || carga.estado === 'nada-que-pedir';
  const opciones = carga.estado === 'ok' ? carga.dato : null;

  return (
    <section className={`${estilos.panel} ${estilos.meta}`} aria-label="Conectar Instagram y Messenger" aria-busy={enCurso !== null || buscando || recargando}>
      <h2 className={`${estilos.titulo} ${estilos.rotuloColumna}`}><Link2 aria-hidden="true" /> Instagram y Messenger</h2>
      <div className={estilos.bloque}>
        {buscando && <div className={estilos.lista} role="status" aria-label="Buscando conexiones">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>}
        <AvisoDeCarga carga={carga} onReintentar={reintentar} sinPermiso="Necesitas permiso para administrar canales y activar estas conexiones." />
        {opciones && (opciones.length === 0 ? (
          <EstadoVacio
            compacto
            className={estilos.vacio}
            titulo="No hay conexiones pendientes"
            descripcion="Primero conecta tu cuenta en Zavu y pide a quien administra el servicio que la habilite para tu negocio. Después vuelve a comprobar."
            accion={{ etiqueta: 'Volver a comprobar', onClick: reintentar }}
          />
        ) : (
          <ul className={estilos.lista} aria-label="Conexiones disponibles">
            {opciones.map((opcion) => {
              const clave = `${opcion.senderId}:${opcion.kind}`;
              const canal = nombreCanal(opcion.kind);
              const conectando = enCurso === clave;
              return (
                <li key={clave}>
                  <div className={`${estilos.fila} ${estilos.interior}`} role="group" aria-label={`${canal} de ${opcion.name}`}>
                    <div className={estilos.identidad}>
                      <IconoDeMarca servicio={opcion.kind} className={estilos.iconoCanal} />
                      <div className="min-w-0">
                        <h3 className={estilos.subtitulo}>{opcion.name}</h3>
                        <p className={estilos.metadato}>{canal}</p>
                      </div>
                    </div>
                    <Button
                      variant="secundario"
                      size="chico"
                      className={estilos.accionMeta}
                      aria-label={conectando ? 'Comprobando…' : `Conectar ${canal}`}
                      disabled={enCurso !== null || recargando}
                      onClick={() => void conectar(opcion)}
                    >
                      {conectando ? 'Comprobando…' : 'Conectar'}
                    </Button>
                    {aviso?.opcion === clave && (
                      <div className={estilos.errorFila}>
                        <AvisoResultado tono="error" persistente>
                          {aviso.error.texto}
                          {aviso.error.rastro && <span className="dato mt-1 block">{aviso.error.rastro}</span>}
                        </AvisoResultado>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ))}
      </div>
    </section>
  );
}
