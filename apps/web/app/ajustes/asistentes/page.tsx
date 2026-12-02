import { AppShell } from '../../../components/app-shell';
import { navDesdeLaApi } from '../../../lib/nav';
import { TusAsistentes } from '../../../components/asistentes/tus-asistentes';
import { internalApiUrl, publicConfig } from '../../../lib/config';

export const dynamic = 'force-dynamic';

/**
 * «Tus asistentes» (#1429): quiénes trabajan en el negocio, cuál le contesta
 * hoy a los clientes y qué puede hacer cada uno. Es una pestaña de la sección
 * Asistente; «Tu asistente» sigue siendo la conversación con IAxTi (#1135).
 */
export default async function PaginaTusAsistentes() {
  const nav = await navDesdeLaApi(internalApiUrl());
  return (
    <AppShell config={publicConfig()} nav={nav}>
      <TusAsistentes />
    </AppShell>
  );
}
