import type { ReactNode } from 'react';
import { AppShell } from '../../components/app-shell';
import { internalApiUrl, publicConfig } from '../../lib/config';
import { navDesdeLaApi } from '../../lib/nav';

export const dynamic = 'force-dynamic';

// El layout conserva la sesión y la navegación al cambiar de pantalla.
export default async function LayoutNegocio({ children }: { children: ReactNode }) {
  const nav = await navDesdeLaApi(internalApiUrl());
  return (
    <AppShell config={publicConfig()} nav={nav}>
      {children}
    </AppShell>
  );
}
