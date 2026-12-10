'use client';

import { useId, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Building2, Check, ChevronsUpDown, IdCard, LogOut, Settings, Users } from 'lucide-react';
import {
  Avatar, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuTrigger, iniciales, useSession,
} from '@iaxti/ui/react';
import { useConfiguracion } from './configuracion-contexto';
import { selectTenant, type EstadoNegocios } from './tenant-switcher';
import styles from './menu-perfil.module.css';

export function MenuPerfil({ negocios, tenant, plegada, movil, puedeVerEquipo, asistentes, alAbrirAjuste }: {
  negocios: EstadoNegocios;
  tenant: string | null;
  plegada: boolean;
  movil: boolean;
  puedeVerEquipo: boolean;
  asistentes?: { path: string; label: string };
  alAbrirAjuste: () => void;
}) {
  const { session, supabase } = useSession();
  const configuracion = useConfiguracion();
  const ruta = usePathname();
  const disparador = useRef<HTMLButtonElement>(null);
  const focoDelegado = useRef(false);
  const idIdentidad = useId();
  const idDetalle = useId();
  const idNegocios = useId();
  const correo = session?.user.email?.trim();
  const metadata = session?.user.user_metadata;
  const nombre = [metadata?.full_name, metadata?.name, metadata?.display_name]
    .find((valor): valor is string => typeof valor === 'string' && Boolean(valor.trim()))?.trim();
  const nombreNegocio = negocios.negocios.find(({ tenantId }) => tenantId === tenant)?.tenantName.trim();
  const nombreCuenta = nombre || correo || 'Mi perfil';
  const detalleCuenta = correo || nombre;
  const detalleNegocio = nombreNegocio && detalleCuenta !== nombreNegocio ? detalleCuenta : undefined;
  const descripcion = detalleNegocio ? `${idIdentidad} ${idDetalle}` : idIdentidad;
  const avatar = nombre || correo?.split('@')[0];

  function abrirAjuste(destino: string) {
    focoDelegado.current = true;
    if (configuracion?.abrir(destino, disparador.current)) alAbrirAjuste();
    else focoDelegado.current = false;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          ref={disparador}
          type="button"
          className={styles.disparador}
          data-plegado={plegada || undefined}
          data-acceso-configuracion="perfil"
          aria-label="Perfil"
          aria-describedby={plegada ? undefined : descripcion}
          title={plegada ? 'Perfil' : undefined}
        >
          <span className={styles.avatar} aria-hidden="true">{iniciales(avatar)}</span>
          {!plegada && <>
            <span className={styles.identidadDisparador}>
              <span id={idIdentidad}>{nombreNegocio || nombreCuenta}</span>
              {detalleNegocio && <span id={idDetalle}>{detalleNegocio}</span>}
            </span>
            <ChevronsUpDown className={styles.flecha} size={14} aria-hidden="true" />
          </>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={movil ? 'start' : 'end'}
        side={movil ? 'top' : 'right'}
        sideOffset={8}
        collisionPadding={8}
        className={styles.contenido}
        onCloseAutoFocus={(evento) => {
          if (focoDelegado.current) evento.preventDefault();
          focoDelegado.current = false;
        }}
      >
        <DropdownMenuLabel className={styles.cuenta}>
          <Avatar nombre={avatar} className={styles.avatar} size="chico" />
          <div className={styles.identidad}>
            <p>{nombreCuenta}</p>
            {correo && correo !== nombreCuenta && <p>{correo}</p>}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className={styles.separador} />

        <div role="group" aria-labelledby={idNegocios}>
          <DropdownMenuLabel id={idNegocios} className={styles.rotulo}>Negocio</DropdownMenuLabel>
          {negocios.estado === 'cargando' ? <p role="status" className={styles.nota}>Cargando negocios…</p>
            : negocios.estado === 'error' ? (
              <DropdownMenuItem className={styles.accion} onSelect={negocios.reintentar}>
                <Building2 size={16} aria-hidden="true" /> Reintentar negocios
              </DropdownMenuItem>
            ) : negocios.negocios.length === 0 ? <p className={styles.nota}>Sin negocios disponibles.</p>
              : negocios.negocios.map(({ tenantId, tenantName }) => (
                <DropdownMenuItem
                  key={tenantId}
                  className={styles.accion}
                  aria-current={tenantId === tenant ? 'true' : undefined}
                  onSelect={() => { if (tenantId !== tenant) selectTenant(tenantId); }}
                >
                  <Building2 size={16} aria-hidden="true" />
                  <span>{tenantName}</span>
                  {tenantId === tenant && <Check size={14} className={styles.seleccion} aria-hidden="true" />}
                </DropdownMenuItem>
              ))}
        </div>
        <DropdownMenuSeparator className={styles.separador} />

        {configuracion && (
          <DropdownMenuItem className={styles.accion} aria-haspopup="dialog" onSelect={() => abrirAjuste('perfil')}>
            <Settings size={16} aria-hidden="true" /> Configuración
          </DropdownMenuItem>
        )}
        {configuracion && puedeVerEquipo && (
          <DropdownMenuItem className={styles.accion} aria-haspopup="dialog" onSelect={() => abrirAjuste('/ajustes/equipo')}>
            <Users size={16} aria-hidden="true" /> Equipo
          </DropdownMenuItem>
        )}
        {asistentes && (
          <DropdownMenuItem asChild className={styles.accion} onSelect={alAbrirAjuste}>
            <Link
              href={asistentes.path}
              prefetch={false}
              aria-current={ruta === asistentes.path ? 'page' : ruta?.startsWith(`${asistentes.path}/`) ? 'location' : undefined}
            >
              <IdCard size={16} aria-hidden="true" /> {asistentes.label}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator className={styles.separador} />
        <DropdownMenuItem
          className={styles.accion}
          onSelect={() => void supabase.auth.signOut().then(() => (window.location.href = '/login'))}
        >
          <LogOut size={16} aria-hidden="true" /> Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
