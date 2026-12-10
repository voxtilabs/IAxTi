'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, CalendarDays, LayoutGrid, Library, MessageCircle, Plug, Search, Settings2, UserRound } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import {
  AvisoResultado, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
  Dialog, DialogTrigger, DialogContent, DialogDescription, DialogTitle, useSession,
} from '@iaxti/ui/react';
import { apiFetch, ApiError, type BusquedaHit } from '../lib/api';
import { enfocarMenuSiSeOcultoElDisparador } from '../lib/foco-del-menu';
import { etiquetaDeConfiguracion } from '../lib/nav';
import { useSelectedTenant } from './tenant-switcher';
import { useConfiguracion } from './configuracion-contexto';

const ACCESOS_FRECUENTES = [
  { path: '/ajustes/canales', icono: Plug },
  { path: '/agenda', icono: CalendarDays },
  { path: '/ajustes/conocimiento', icono: Library },
];
const ACCESO_CONFIGURACION = { path: '/ajustes', label: 'Configuración' };

interface Contacto {
  id: string;
  name: string | null;
  phone: string | null;
}

interface Resultados {
  sesion: Session;
  tenant: string;
  consulta: string;
  intento: number;
  contactos: Contacto[];
  conversaciones: BusquedaHit[];
  fallo: boolean;
}

export function PaletaComandos({ nav, alNavegar }: {
  nav: Array<{ path: string; label: string }>;
  alNavegar?: () => void;
}) {
  const { session, config } = useSession();
  const tenant = useSelectedTenant();
  const configuracion = useConfiguracion();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [intento, setIntento] = useState(0);
  const [resultados, setResultados] = useState<Resultados | null>(null);
  const disparador = useRef<HTMLButtonElement>(null);
  const estaAbiertaConfiguracion = configuracion?.estaAbierta;
  const consultaRemota = q.trim();
  const puedeBuscar = open && session && tenant && consultaRemota.length >= 2;
  const vigentes = puedeBuscar && resultados && resultados.sesion === session
    && resultados.tenant === tenant && resultados.consulta === consultaRemota && resultados.intento === intento
    ? resultados : null;
  const contacts = vigentes?.contactos ?? [];
  const conversations = vigentes?.conversaciones ?? [];
  const loading = puedeBuscar && !vigentes;
  const error = vigentes?.fallo;

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.isComposing && !event.altKey) {
        event.preventDefault();
        if (estaAbiertaConfiguracion?.()) return;
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [estaAbiertaConfiguracion]);
  useEffect(() => {
    if (!open) {
      setQ('');
      setResultados(null);
    }
  }, [open]);
  useEffect(() => {
    setOpen(false);
  }, [tenant]);
  useEffect(() => {
    if (!open || !session || !tenant || consultaRemota.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const query = encodeURIComponent(consultaRemota);
      const [contactos, conversaciones] = await Promise.allSettled([
        apiFetch<{ items: Contacto[] }>(config, session, tenant, `/contacts?q=${query}&limit=5`, { signal: controller.signal }),
        apiFetch<BusquedaHit[]>(config, session, tenant, `/search?q=${query}`, { signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      setResultados({
        sesion: session,
        tenant,
        consulta: consultaRemota,
        intento,
        contactos: contactos.status === 'fulfilled' ? contactos.value.items : [],
        conversaciones: conversaciones.status === 'fulfilled'
          ? conversaciones.value.filter((hit, indice, todos) =>
            todos.findIndex(({ conversationId }) => conversationId === hit.conversationId) === indice).slice(0, 5)
          : [],
        fallo: [contactos, conversaciones].some((resultado) =>
          resultado.status === 'rejected' && !(resultado.reason instanceof ApiError && resultado.reason.status === 403)),
      });
    }, 250);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [config, session, tenant, consultaRemota, open, intento]);

  const go = (path: string) => {
    const destino = path === ACCESO_CONFIGURACION.path ? 'perfil' : path;
    const seAbreEnConfiguracion = configuracion?.abrir(destino, disparador.current);
    setOpen(false);
    alNavegar?.();
    if (!seAbreEnConfiguracion) router.push(path);
  };
  const normal = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const consulta = normal(q.trim());
  const destinos = (configuracion ? [ACCESO_CONFIGURACION, ...nav] : nav)
    .map((item) => ({ ...item, label: etiquetaDeConfiguracion(item) }));
  const frecuentes = consulta ? [] : ACCESOS_FRECUENTES.flatMap(({ path, icono }) => {
    const destino = destinos.find((item) => item.path === path);
    return destino ? [{ ...destino, icono }] : [];
  });
  const pantallas = destinos.filter(({ path, label }) =>
    (normal(label).includes(consulta) || (path === ACCESO_CONFIGURACION.path && 'ajustes'.includes(consulta)))
    && !frecuentes.some((acceso) => acceso.path === path),
  );
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild>
      <button
        ref={disparador}
        type="button"
        className="pulso-topbar-pill iaxti-busqueda-superior flex items-center gap-2 rounded-full border border-line bg-raised px-4 py-2 text-sm text-body transition-colors hover:bg-rest hover:text-ink"
        aria-label="Buscar o ir a"
        title="Buscar o ir a…"
        aria-keyshortcuts="Control+k Meta+k"
      >
        <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
        <span className="hidden sm:inline">Buscar</span>
        <kbd className="iaxti-atajo hidden whitespace-nowrap lg:inline" aria-hidden="true">Ctrl K</kbd>
      </button>
    </DialogTrigger>
    <DialogContent className="pulso-entrada iaxti-paleta overflow-hidden p-0" overlayClassName="pulso-dialog-velo"
      onCloseAutoFocus={(evento) => {
        if (configuracion?.estaAbierta()) evento.preventDefault();
        else enfocarMenuSiSeOcultoElDisparador(evento, disparador.current);
      }}>
      <DialogTitle className="sr-only">Buscar o ir a una pantalla</DialogTitle>
      <DialogDescription className="sr-only">Ctrl+K o ⌘K abre la paleta. Usa las flechas para elegir y Enter para abrir.</DialogDescription>
      <Command className="iaxti-paleta-comandos" shouldFilter={false} label="Buscar pantallas, contactos o conversaciones" loop>
        <div className="iaxti-paleta-entrada relative mx-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <CommandInput className="pl-10" aria-label="Buscar pantallas, contactos o conversaciones" placeholder="Buscar" value={q} onValueChange={setQ} />
        </div>
        <CommandList aria-label="Destinos y resultados">
          {loading && <p role="status" className="p-3 text-dato text-muted">Buscando…</p>}
          {error && (
            <AvisoResultado persistente>
              No pudimos completar la búsqueda.{' '}
              <button type="button" className="underline" onClick={() => setIntento((anterior) => anterior + 1)}>Reintentar</button>
            </AvisoResultado>
          )}
          {!loading && !error && <CommandEmpty className="p-3 text-dato text-muted">Sin coincidencias. Prueba con otra palabra.</CommandEmpty>}
          {frecuentes.length > 0 && (
            <CommandGroup heading="Accesos rápidos">
              {frecuentes.map(({ path, label, icono: Icono }) => (
                <CommandItem key={path} value={`pagina:${path}`} onSelect={() => go(path)}>
                  <Icono className="size-4 shrink-0 text-action-text" aria-hidden="true" />
                  {label}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {pantallas.length > 0 && (
            <CommandGroup heading="Pantallas">
              {pantallas.map(({ path, label }) => {
                const Icono = path === ACCESO_CONFIGURACION.path ? Settings2 : LayoutGrid;
                return (
                  <CommandItem key={path} value={`pagina:${path}`} onSelect={() => go(path)}>
                    <Icono className="size-4 shrink-0 text-muted" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    <ArrowUpRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                  </CommandItem>
                );
              })}
            </CommandGroup>
          )}
          {contacts.length > 0 && (
            <CommandGroup heading="Contactos">
              {contacts.map((c) => (
                <CommandItem key={c.id} value={`contacto:${c.id}`} onSelect={() => go(`/contactos/${c.id}`)}>
                  <UserRound className="size-4 shrink-0 text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{c.name ?? 'Contacto sin nombre'}</span>
                    {c.phone && <span className="block truncate font-mono text-rotulo text-muted">{c.phone}</span>}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {conversations.length > 0 && (
            <CommandGroup heading="Conversaciones">
              {conversations.map((c) => {
                const contacto = c.contactName?.trim() || c.contactPhone?.trim() || 'Contacto sin nombre';
                const fragmento = c.snippet.replace(/<\/?b>/gi, '');
                const coincidencia = c.kind === 'nota' ? `Nota · ${fragmento}` : fragmento;
                return (
                  <CommandItem key={c.conversationId} value={`conversacion:${c.conversationId}`}
                    aria-label={`Abrir conversación con ${contacto}. ${coincidencia}`}
                    onSelect={() => go(`/bandeja?conversationId=${encodeURIComponent(c.conversationId)}`)}>
                    <MessageCircle className="size-4 shrink-0 text-action-text" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{contacto}</span>
                      <span className="block truncate text-rotulo text-muted">{coincidencia}</span>
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          )}
        </CommandList>
      </Command>
      <div className="iaxti-paleta-pie hidden items-center gap-4 border-t border-line px-5 py-3 text-rotulo text-muted sm:flex" aria-hidden="true">
        <span><kbd className="iaxti-atajo">↑ ↓</kbd> Navegar</span>
        <span><kbd className="iaxti-atajo">↵</kbd> Abrir</span>
        <span className="ml-auto"><kbd className="iaxti-atajo">Esc</kbd> Cerrar</span>
      </div>
    </DialogContent>
  </Dialog>;
}
