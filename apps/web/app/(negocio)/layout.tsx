import type { ReactNode } from 'react';
import { AppShell } from '../../components/app-shell';
import { internalApiUrl, publicConfig } from '../../lib/config';
import { navDesdeLaApi } from '../../lib/nav';

export const dynamic = 'force-dynamic';

export default async function LayoutNegocio({ children }: { children: ReactNode }) {
  const nav = await navDesdeLaApi(internalApiUrl());
  const config = publicConfig();
  const demoLocal = config.env === 'local' && process.env.IAXTI_LOGIN_DEV === '1';
  return <AppShell config={config} nav={nav} demoLocal={demoLocal}>{children}</AppShell>;
}
