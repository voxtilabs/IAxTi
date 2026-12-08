import { FichaDelAsistente } from '../../../../../components/asistentes/ficha-del-asistente';

export const dynamic = 'force-dynamic';

/** La página de UN asistente (#1429): se llega desde «Tus asistentes». */
export default async function PaginaDelAsistente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <FichaDelAsistente id={id} />
  );
}
