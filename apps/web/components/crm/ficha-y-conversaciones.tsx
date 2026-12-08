'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from '../tenant-switcher';
import { apiFetch, type ConversacionItem } from '../../lib/api';
import { FichaContacto } from './ficha-contacto';
import { HistoriaConversaciones } from './historia-conversaciones';
import estilos from './ficha-y-cartera.module.css';

/**
 * La ficha y su historia, con las conversaciones pedidas UNA vez (#1395).
 *
 * El encabezado de la ficha necesita saber cuál es la conversación más
 * reciente —para «Abrir conversación»— y la historia las necesita todas. Si
 * cada uno pidiera `GET /conversations?contactId=` por su cuenta, abrir una
 * ficha costaría dos viajes para traer lo mismo; las conversaciones se piden
 * acá, una sola vez, y bajan a los dos.
 */
export function FichaYConversaciones({ contactId }: { contactId: string }) {
  const tenant = useSelectedTenant();
  return <FichaYConversacionesDelNegocio key={`${tenant ?? ''}/${contactId}`} contactId={contactId} tenant={tenant} />;
}

function FichaYConversacionesDelNegocio({ contactId, tenant }: { contactId: string; tenant: string | null }) {
  const { session, config } = useSession();
  const [conversaciones, setConversaciones] = useState<ConversacionItem[] | null>(null);

  const cargar = useCallback(async () => {
    if (!session || !tenant) return;
    try {
      const res = await apiFetch<{ items: ConversacionItem[] }>(
        config, session, tenant, `/conversations?contactId=${contactId}`,
      );
      // La API las devuelve de la más reciente a la más vieja: la primera de
      // la lista es la que abre «Abrir conversación».
      setConversaciones(Array.isArray(res.items) ? res.items : []);
    } catch {
      // Sin conversaciones conocidas la ficha se dibuja igual: el botón
      // principal no aparece y la historia dice que no hay.
      setConversaciones([]);
    }
  }, [config, session, tenant, contactId]);
  useEffect(() => void cargar(), [cargar]);

  // En el celular las conversaciones van PRIMERO (#1412): son lo segundo más
  // importante de la ficha —quién es y cómo hablarle— y caían al fondo después
  // de toda la administración. En escritorio la ficha queda a la izquierda,
  // como en toda la app (la bandeja también tiene la ficha a la derecha).
  return (
    <>
      <Link href="/contactos" className={estilos.retorno}><ArrowLeft size={15} aria-hidden="true" /> Volver a contactos</Link>
      <div className={estilos.paginaFicha}>
        <div className="order-last lg:order-none"><FichaContacto contactId={contactId} conversaciones={conversaciones} /></div>
        <aside className={estilos.historial} aria-label="Historial del contacto"><HistoriaConversaciones items={conversaciones} /></aside>
      </div>
    </>
  );
}
