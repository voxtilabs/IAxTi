import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { FichaContacto } from '../../../../components/crm/ficha-contacto';
import { HistoriaConversaciones } from '../../../../components/crm/historia-conversaciones';
import estilos from '../../../../components/crm/ficha-y-cartera.module.css';

export const dynamic = 'force-dynamic';

export default async function PaginaContacto({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <>
      <Link href="/contactos" className={estilos.retorno}><ArrowLeft size={15} aria-hidden="true" /> Volver a contactos</Link>
      <div className={estilos.paginaFicha}>
        <FichaContacto contactId={id} />
        <aside className={estilos.historial} aria-label="Historial del contacto"><HistoriaConversaciones contactId={id} /></aside>
      </div>
    </>
  );
}
