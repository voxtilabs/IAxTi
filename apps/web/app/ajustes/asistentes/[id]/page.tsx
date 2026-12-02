import { AppShell } from '../../../../components/app-shell';
import { navDesdeLaApi } from '../../../../lib/nav';
import { FichaDelAsistente } from '../../../../components/asistentes/ficha-del-asistente';
import { internalApiUrl, publicConfig } from '../../../../lib/config';

export const dynamic = 'force-dynamic';

/** La página de UN asistente (#1429): se llega desde «Tus asistentes». */
export default async function PaginaDelAsistente({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, nav] = await Promise.all([params, navDesdeLaApi(internalApiUrl())]);
  return (
    <AppShell config={publicConfig()} nav={nav}>
      <FichaDelAsistente id={id} />
    </AppShell>
  );
}
