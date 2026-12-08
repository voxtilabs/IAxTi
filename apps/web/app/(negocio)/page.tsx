import { PuestaEnMarcha } from '../../components/puesta-en-marcha';
import { internalApiUrl } from '../../lib/config';
import { widgetsDesdeLaApi } from '../../lib/nav';

export const dynamic = 'force-dynamic';

export default async function Home() {
  // Cada módulo activo declara sus widgets en el catálogo (#517).
  const widgets = await widgetsDesdeLaApi(internalApiUrl());
  return <PuestaEnMarcha widgets={widgets} />;
}
