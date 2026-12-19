'use client';

import { createContext, useContext, useRef } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { ContactRound, Ellipsis, IdCard, Mail, Phone, SquareCheck, SquareMinus } from 'lucide-react';
import {
  Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger, toast,
} from '@iaxti/ui/react';
import estilos from './contactos.module.css';

export type AnclajeDeMenu = { x: number; y: number; foco: HTMLElement; boton: HTMLButtonElement };

export const AccionesDeFila = createContext<{
  abierto: string | undefined;
  alternar: (id: string, boton: HTMLButtonElement) => void;
} | null>(null);

function idMenu(id: string) {
  return `acciones-contacto-${id}`;
}

export function BotonDeAcciones({ id, nombre }: { id: string; nombre: string }) {
  const acciones = useContext(AccionesDeFila);
  if (!acciones) return null;
  const abierto = acciones.abierto === id;
  return <Button variant="fantasma" size="icono" className={estilos.accionesContacto}
    data-acciones-contacto aria-label={`Acciones de ${nombre}`} aria-haspopup="menu"
    aria-expanded={abierto} aria-controls={abierto ? idMenu(id) : undefined}
    onClick={(evento) => acciones.alternar(id, evento.currentTarget)}>
    <Ellipsis size={18} aria-hidden />
  </Button>;
}

async function copiar(valor: string, confirmacion: string) {
  try {
    await navigator.clipboard.writeText(valor);
    toast.success(confirmacion);
  } catch {
    toast.error('No se pudo acceder al portapapeles.');
  }
}

type AccionesDeContacto = {
  contacto: { id: string; name: string | null; phone: string | null; email: string | null; rut: string | null };
  anclaje: AnclajeDeMenu;
  seleccionado: boolean;
  onCambiarSeleccion: () => void;
  onCerrar: () => void;
};

export function MenuDeContacto({ acciones }: { acciones: AccionesDeContacto | null }) {
  // Radix detecta la modalidad de entrada antes de abrir el menú.
  return <DropdownMenu open={!!acciones} modal={false} onOpenChange={(abierto) => { if (!abierto) acciones?.onCerrar(); }}>
    {acciones && <ContenidoDeMenu key={acciones.contacto.id} {...acciones} />}
  </DropdownMenu>;
}

function ContenidoDeMenu({ contacto, anclaje, seleccionado, onCambiarSeleccion, onCerrar }: AccionesDeContacto) {
  const devolverFoco = useRef(true);
  const IconoSeleccion = seleccionado ? SquareMinus : SquareCheck;
  const nombre = contacto.name ?? 'Sin nombre aún';
  const datos = [
    { etiqueta: 'Copiar teléfono', confirmacion: 'Teléfono copiado.', valor: contacto.phone, icono: Phone },
    { etiqueta: 'Copiar correo', confirmacion: 'Correo copiado.', valor: contacto.email, icono: Mail },
    { etiqueta: 'Copiar RUT', confirmacion: 'RUT copiado.', valor: contacto.rut, icono: IdCard },
  ];

  return createPortal(<>
    <DropdownMenuTrigger aria-hidden tabIndex={-1} className={estilos.anclajeDeMenu}
      style={{ left: anclaje.x, top: anclaje.y }} />
    <DropdownMenuContent id={idMenu(contacto.id)} aria-labelledby={undefined} aria-label={`Acciones de ${nombre}`}
      className={`${estilos.menuExportar} ${estilos.menuContacto}`} align="start" sideOffset={4} collisionPadding={8}
      onEscapeKeyDown={(evento) => {
        evento.preventDefault();
        onCerrar();
        anclaje.foco.focus({ preventScroll: true });
      }}
      onKeyDownCapture={(evento) => {
        if (evento.key !== 'Tab') return;
        // El navegador continúa la tabulación desde la fila tras cerrar el menú.
        evento.stopPropagation();
        devolverFoco.current = false;
        anclaje.foco.focus({ preventScroll: true });
        onCerrar();
      }}
      onInteractOutside={(evento) => {
        const destino = evento.detail.originalEvent.target;
        if (destino instanceof Node && anclaje.boton.contains(destino)) {
          evento.preventDefault();
          return;
        }
        devolverFoco.current = false;
      }}
      onCloseAutoFocus={(evento) => {
        evento.preventDefault();
        if (devolverFoco.current && anclaje.foco.isConnected && document.activeElement === document.body) {
          anclaje.foco.focus({ preventScroll: true });
        }
      }}>
      <DropdownMenuLabel className={estilos.nombreEnMenu}>{nombre}</DropdownMenuLabel>
      <DropdownMenuItem asChild className={estilos.formato} onSelect={() => { devolverFoco.current = false; }}>
        <Link href={`/contactos/${contacto.id}`}><ContactRound aria-hidden />Abrir ficha</Link>
      </DropdownMenuItem>
      {datos.map(({ etiqueta, confirmacion, valor, icono: Icono }) => valor && (
        <DropdownMenuItem key={etiqueta} className={estilos.formato} onSelect={() => void copiar(valor, confirmacion)}>
          <Icono aria-hidden />{etiqueta}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator className="my-1" />
      <DropdownMenuItem className={estilos.formato} onSelect={onCambiarSeleccion}>
        <IconoSeleccion aria-hidden />{seleccionado ? 'Quitar de la selección' : 'Seleccionar contacto'}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </>, document.body);
}
