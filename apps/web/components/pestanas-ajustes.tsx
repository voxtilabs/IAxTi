'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { Lock, Settings2, type LucideIcon } from 'lucide-react';
import type { NavItem } from '../lib/nav';
import estilos from './pestanas-ajustes.module.css';

/**
 * Las pestañas de la sección de ajustes en la que estás (#387).
 *
 * Eran dieciséis páginas sueltas: se entraba a una y no había forma de
 * saber qué más había cerca. Ahora cada pantalla muestra arriba las de su
 * misma sección, que es lo que Lino pidió — "la API en un solo lado, la IA
 * en un solo lado".
 *
 * Salen de `GET /modules/catalogo`, igual que el menú. Acá no hay lista: si un
 * módulo se apaga para el tenant, su pestaña desaparece sola.
 */
export function PestanasAjustes({ items, candados, iconos }: {
  items: NavItem[];
  candados: Set<string>;
  iconos: Readonly<Record<string, LucideIcon>>;
}) {
  const activa = usePathname();
  const barra = useRef<HTMLElement>(null);
  const seleccion = useRef<HTMLAnchorElement>(null);

  const aqui = items.find((i) => i.path === activa);
  const seccion = aqui?.seccion;
  const hermanas = items.filter((i) => i.seccion === seccion);

  useEffect(() => {
    const contenedor = barra.current;
    const enlace = seleccion.current;
    if (!contenedor || !enlace) return;
    const mostrarActiva = () => {
      const visible = contenedor.getBoundingClientRect();
      const seleccionado = enlace.getBoundingClientRect();
      if (seleccionado.left < visible.left) contenedor.scrollLeft += seleccionado.left - visible.left;
      if (seleccionado.right > visible.right) contenedor.scrollLeft += seleccionado.right - visible.right;
    };
    mostrarActiva();
    const cambiosDeAncho = new ResizeObserver(mostrarActiva);
    cambiosDeAncho.observe(contenedor);
    if (contenedor.firstElementChild) cambiosDeAncho.observe(contenedor.firstElementChild);
    return () => cambiosDeAncho.disconnect();
  }, [activa, hermanas.length]);

  // Sin sección no se dibuja nada: una barra de pestañas con una sola
  // pestaña es ruido con forma de navegación.
  if (!seccion || hermanas.length < 2) return null;

  return (
    // El nombre de la sección NO se repite acá: ya lo dicen la barra lateral
    // (la sección activa) y el rótulo de la propia pantalla. Puesto también
    // en las pestañas, "CANALES" salía dos veces seguidas.
    <nav ref={barra} aria-label={`Ajustes de ${seccion}`} className={estilos.navegacion}>
      <ul className={estilos.pestanas}>
        {hermanas.map((i) => {
          const puesta = i.path === activa;
          const conCandado = candados.has(i.path);
          const Icono = iconos[i.path] ?? Settings2;
          return (
            <li key={i.path}>
              <Link
                href={i.path}
                prefetch={false}
                ref={puesta ? seleccion : undefined}
                aria-current={puesta ? 'page' : undefined}
                title={conCandado ? 'Tu plan no incluye esta función: puedes mirar, no cambiar.' : undefined}
                className={estilos.enlace}
              >
                <Icono className="size-3.5 shrink-0" strokeWidth={1.7} aria-hidden="true" />
                {i.label}
                {/* El candado se ve: bajar de plan nunca esconde (SPEC §6). */}
                {conCandado && <Lock className="size-3 text-muted" aria-label="incluido en un plan superior" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
