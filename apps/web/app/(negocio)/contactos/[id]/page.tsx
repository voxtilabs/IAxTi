import { FichaYConversaciones } from '../../../../components/crm/ficha-y-conversaciones';

export const dynamic = 'force-dynamic';

export default async function PaginaContacto({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <FichaYConversaciones contactId={id} />
  );
}
