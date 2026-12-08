'use client';

import { useCallback, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { enfocarMenuSiSeOcultoElDisparador } from '../lib/foco-del-menu';

const ESCRITORIO = '(min-width: 768px)';

export const esEscritorio = () => window.matchMedia?.(ESCRITORIO).matches ?? (window.innerWidth >= 768);
const esEscritorioEnServidor = () => false;

function observarEscritorio(notificar: () => void) {
  const consulta = window.matchMedia?.(ESCRITORIO);
  consulta?.addEventListener('change', notificar);
  return () => consulta?.removeEventListener('change', notificar);
}

const MARGEN = 12;
const PASO_TECLADO = 16;
const TAMANO_MINIMO = { width: 340, height: 310 };
const TAMANO_AMPLIADO = 680;
const INCREMENTO_AMPLIACION = 64;
const ELEMENTOS_INTERACTIVOS = 'a, button, input, select, textarea, label, [contenteditable], [tabindex]';

interface Punto {
  x: number;
  y: number;
}

type Tamano = Pick<DOMRectReadOnly, 'width' | 'height'>;
type Rectangulo = Punto & Tamano;
type AccionDeArrastre = 'mover' | 'redimensionar';

interface Geometria {
  posicion: Punto | null;
  tamano: Tamano | null;
}

const GEOMETRIA_INICIAL: Geometria = { posicion: null, tamano: null };

export interface MemoriaVentanaFlotante {
  geometria: Geometria;
  antesDeAmpliar: Geometria | null;
}

export function crearMemoriaVentanaFlotante(): MemoriaVentanaFlotante {
  return { geometria: { ...GEOMETRIA_INICIAL }, antesDeAmpliar: null };
}

interface Arrastre {
  accion: AccionDeArrastre;
  puntero: number;
  agarre: HTMLDivElement;
  inicio: Punto;
  origen: Rectangulo;
}

const FLECHAS = new Map<string, Punto>([
  ['ArrowLeft', { x: -PASO_TECLADO, y: 0 }],
  ['ArrowRight', { x: PASO_TECLADO, y: 0 }],
  ['ArrowUp', { x: 0, y: -PASO_TECLADO }],
  ['ArrowDown', { x: 0, y: PASO_TECLADO }],
]);

function espacioDisponible(elemento: HTMLDivElement): Tamano {
  const { clientWidth, clientHeight } = elemento.ownerDocument.documentElement;
  return {
    width: Math.max(0, (clientWidth || window.innerWidth) - 2 * MARGEN),
    height: Math.max(0, (clientHeight || window.innerHeight) - 2 * MARGEN),
  };
}

function rectanguloDeVentana(elemento: HTMLDivElement): Rectangulo {
  const { left, top, width, height } = elemento.getBoundingClientRect();
  return { x: left, y: top, width, height };
}

function colocarVentana(elemento: HTMLDivElement, destino: Punto): Punto {
  const disponible = espacioDisponible(elemento);
  const { width, height } = elemento.getBoundingClientRect();
  const x = Math.max(MARGEN, Math.min(destino.x, disponible.width + MARGEN - width));
  const y = Math.max(MARGEN, Math.min(destino.y, disponible.height + MARGEN - height));
  const inset = `${y}px auto auto ${x}px`;
  if (elemento.style.inset !== inset) elemento.style.inset = inset;
  return { x, y };
}

function limitarTamano(tamano: Tamano, disponible: Tamano): Tamano {
  return {
    width: Math.min(disponible.width, Math.max(TAMANO_MINIMO.width, tamano.width)),
    height: Math.min(disponible.height, Math.max(TAMANO_MINIMO.height, tamano.height)),
  };
}

function aplicarGeometria(elemento: HTMLDivElement, destino: Geometria, redimensionable: boolean): Geometria {
  if (redimensionable) {
    if (destino.tamano) {
      const { width, height } = limitarTamano(destino.tamano, espacioDisponible(elemento));
      if (elemento.style.width !== `${width}px`) elemento.style.width = `${width}px`;
      if (elemento.style.height !== `${height}px`) elemento.style.height = `${height}px`;
    } else {
      elemento.style.removeProperty('width');
      elemento.style.removeProperty('height');
    }
  }
  if (destino.posicion) return { ...destino, posicion: colocarVentana(elemento, destino.posicion) };
  elemento.style.removeProperty('inset');
  return destino;
}

function useMovimientoVentana(activo: boolean, redimensionable: boolean, memoriaCompartida?: RefObject<MemoriaVentanaFlotante>) {
  const ventana = useRef<HTMLDivElement | null>(null);
  const memoriaLocal = useRef(crearMemoriaVentanaFlotante());
  const memoria = memoriaCompartida ?? memoriaLocal;
  const [ampliada, setAmpliada] = useState(() => memoria.current.antesDeAmpliar !== null);
  const arrastre = useRef<Arrastre | null>(null);

  const terminarArrastre = useCallback(() => {
    const actual = arrastre.current;
    if (!actual) return;

    arrastre.current = null;
    if (actual.agarre.hasPointerCapture?.(actual.puntero)) {
      actual.agarre.releasePointerCapture(actual.puntero);
    }
  }, []);

  const refVentana = useCallback((elemento: HTMLDivElement | null) => {
    ventana.current = elemento;
    if (!elemento) return;
    if (!activo) {
      aplicarGeometria(elemento, GEOMETRIA_INICIAL, redimensionable);
      return;
    }

    const escritorio = window.matchMedia?.(ESCRITORIO);
    const reencuadrar = () => {
      if (ventana.current !== elemento) return;
      // El resize puede avisar del paso a móvil antes de que llegue el nuevo valor de activo.
      if (!(escritorio?.matches ?? esEscritorio())) {
        terminarArrastre();
        aplicarGeometria(elemento, GEOMETRIA_INICIAL, redimensionable);
        return;
      }
      const encuadrada = aplicarGeometria(elemento, memoria.current.geometria, redimensionable);
      // Conserva la posición solicitada del asistente si cambia el espacio disponible.
      if (!redimensionable) memoria.current.geometria = encuadrada;
    };

    reencuadrar();
    window.addEventListener('resize', reencuadrar);
    const observador = typeof ResizeObserver === 'function' ? new ResizeObserver(reencuadrar) : null;
    observador?.observe(elemento, { box: 'border-box' });

    return () => {
      terminarArrastre();
      observador?.disconnect();
      window.removeEventListener('resize', reencuadrar);
      ventana.current = null;
    };
  }, [activo, memoria, redimensionable, terminarArrastre]);

  function recordarTamanoAnterior(geometria: Geometria | null) {
    memoria.current.antesDeAmpliar = geometria;
    setAmpliada(geometria !== null);
  }

  function moverVentana(elemento: HTMLDivElement, origen: Punto, paso: Punto) {
    const posicion = colocarVentana(elemento, { x: origen.x + paso.x, y: origen.y + paso.y });
    memoria.current.geometria = { ...memoria.current.geometria, posicion };
  }

  function redimensionarVentana(elemento: HTMLDivElement, origen: Rectangulo, paso: Punto) {
    const disponible = espacioDisponible(elemento);
    const derecha = Math.min(origen.x + origen.width, disponible.width + MARGEN);
    const inferior = Math.min(origen.y + origen.height, disponible.height + MARGEN);
    const tamano = limitarTamano({
      width: Math.min(origen.width - paso.x, derecha - MARGEN),
      height: Math.min(origen.height - paso.y, inferior - MARGEN),
    }, disponible);
    const actual = rectanguloDeVentana(elemento);
    if (actual.width === tamano.width && actual.height === tamano.height) return;

    memoria.current.geometria = aplicarGeometria(elemento, {
      posicion: { x: derecha - tamano.width, y: inferior - tamano.height },
      tamano,
    }, redimensionable);
    recordarTamanoAnterior(null);
  }

  function alternarTamano() {
    const elemento = ventana.current;
    if (!activo || !redimensionable || !elemento || elemento.dataset.state === 'closed') return;
    terminarArrastre();

    const { antesDeAmpliar, geometria } = memoria.current;
    if (antesDeAmpliar) {
      memoria.current.geometria = antesDeAmpliar;
      aplicarGeometria(elemento, antesDeAmpliar, redimensionable);
      recordarTamanoAnterior(null);
      return;
    }

    const origen = rectanguloDeVentana(elemento);
    const tamano = {
      width: Math.max(TAMANO_AMPLIADO, origen.width + INCREMENTO_AMPLIACION),
      height: Math.max(TAMANO_AMPLIADO, origen.height + INCREMENTO_AMPLIACION),
    };
    const { width, height } = limitarTamano(tamano, espacioDisponible(elemento));
    recordarTamanoAnterior(geometria);
    memoria.current.geometria = aplicarGeometria(elemento, {
      posicion: { x: origen.x + origen.width - width, y: origen.y + origen.height - height },
      tamano,
    }, redimensionable);
  }

  function onPointerDown(evento: PointerEvent<HTMLDivElement>, accion: AccionDeArrastre) {
    const elemento = ventana.current;
    if (!activo || !elemento || elemento.dataset.state === 'closed' || arrastre.current) return;
    if (!evento.isPrimary || evento.button !== 0 || evento.defaultPrevented) return;

    const { target, currentTarget } = evento;
    const interactivo = target instanceof Element && target.closest(ELEMENTOS_INTERACTIVOS);
    if (interactivo && interactivo !== currentTarget) return;

    // El panel deja al descubierto la página a medida que se mueve. Evita que
    // el gesto se convierta en el arrastre nativo de un enlace del fondo.
    evento.preventDefault();
    currentTarget.focus({ preventScroll: true });
    const origen = rectanguloDeVentana(elemento);
    currentTarget.setPointerCapture?.(evento.pointerId);
    arrastre.current = {
      accion,
      puntero: evento.pointerId,
      agarre: currentTarget,
      inicio: { x: evento.clientX, y: evento.clientY },
      origen,
    };
  }

  function onPointerMove(evento: PointerEvent<HTMLDivElement>) {
    const elemento = ventana.current;
    const actual = arrastre.current;
    if (!elemento || !actual || actual.puntero !== evento.pointerId || actual.agarre !== evento.currentTarget) return;
    if (elemento.dataset.state === 'closed' || (evento.buttons & 1) === 0) {
      terminarArrastre();
      return;
    }

    const x = evento.clientX - actual.inicio.x;
    const y = evento.clientY - actual.inicio.y;
    if (!memoria.current.geometria.posicion && x === 0 && y === 0) return;
    if (actual.accion === 'redimensionar') redimensionarVentana(elemento, actual.origen, { x, y });
    else moverVentana(elemento, actual.origen, { x, y });
  }

  function onFinalizarPuntero(evento: PointerEvent<HTMLDivElement>) {
    if (arrastre.current?.puntero === evento.pointerId) terminarArrastre();
  }

  function onKeyDown(evento: KeyboardEvent<HTMLDivElement>, accion: AccionDeArrastre) {
    const elemento = ventana.current;
    if (!activo || !elemento || elemento.dataset.state === 'closed' || arrastre.current) return;
    if (evento.target !== evento.currentTarget || evento.defaultPrevented) return;
    if (evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;

    const paso = FLECHAS.get(evento.key);
    if (!paso) return;
    evento.preventDefault();
    const origen = rectanguloDeVentana(elemento);
    if (accion === 'redimensionar') redimensionarVentana(elemento, origen, paso);
    else moverVentana(elemento, origen, paso);
  }

  function controlesPara(accion: AccionDeArrastre) {
    return {
      onPointerDown: (evento: PointerEvent<HTMLDivElement>) => onPointerDown(evento, accion),
      onPointerMove,
      onPointerUp: onFinalizarPuntero,
      onPointerCancel: onFinalizarPuntero,
      onLostPointerCapture: onFinalizarPuntero,
      onKeyDown: (evento: KeyboardEvent<HTMLDivElement>) => onKeyDown(evento, accion),
    };
  }

  return {
    refVentana,
    controles: controlesPara('mover'),
    propsRedimension: activo && redimensionable ? controlesPara('redimensionar') : {},
    alternarTamano,
    ampliada,
  };
}

export function useVentanaFlotante(
  nombre: 'asistente' | 'configuracion',
  memoria?: RefObject<MemoriaVentanaFlotante>,
  disparadorExterno?: RefObject<HTMLButtonElement | null>,
) {
  const escritorio = useSyncExternalStore(observarEscritorio, esEscritorio, esEscritorioEnServidor);
  const { refVentana, controles, propsRedimension, alternarTamano, ampliada } = useMovimientoVentana(escritorio, nombre === 'asistente', memoria);
  const disparadorLocal = useRef<HTMLButtonElement>(null);
  const disparador = disparadorExterno ?? disparadorLocal;
  const cabecera = useRef<HTMLDivElement>(null);
  const focoAnterior = useRef<HTMLElement | null>(null);

  function prepararFoco(evento: Event, inicial: HTMLElement | null) {
    if (!escritorio) return;
    const origen = document.activeElement;
    focoAnterior.current = origen instanceof HTMLElement && origen !== document.body ? origen : disparador.current;
    if (!inicial) return;
    evento.preventDefault();
    inicial.focus({ preventScroll: true });
  }

  function restaurarFoco(evento: Event) {
    if (document.querySelector(`[data-ventana-flotante="${nombre}"][data-state="open"]`)) {
      evento.preventDefault();
      return;
    }
    if (!escritorio) {
      enfocarMenuSiSeOcultoElDisparador(evento, disparador.current);
      if (disparadorExterno && !evento.defaultPrevented) {
        evento.preventDefault();
        disparador.current?.focus({ preventScroll: true });
      }
      return;
    }
    evento.preventDefault();
    if (document.activeElement !== document.body) return;
    const destino = focoAnterior.current?.isConnected ? focoAnterior.current : disparador.current;
    destino?.focus({ preventScroll: true });
  }

  function dejarNavegarConTab(evento: KeyboardEvent<HTMLDivElement>) {
    if (evento.key !== 'Tab' || evento.altKey || evento.ctrlKey || evento.metaKey || !disparador.current) return;
    // Radix hace que Tab vuelva al otro extremo incluso cuando el diálogo es no modal.
    const limite = evento.shiftKey ? cabecera.current : evento.currentTarget.lastElementChild;
    if (evento.target !== limite) return;
    evento.preventDefault();
    disparador.current.focus({ preventScroll: true });
  }

  const propsVentana = {
    ref: refVentana,
    'aria-modal': !escritorio,
    'data-ventana-flotante': nombre,
    onInteractOutside: escritorio ? (evento: Event) => evento.preventDefault() : undefined,
    onCloseAutoFocus: restaurarFoco,
    onKeyDown: escritorio ? dejarNavegarConTab : undefined,
  };

  const propsCabecera = escritorio ? {
    ...controles,
    ref: cabecera,
    tabIndex: 0,
    role: 'group',
    'aria-label': `Mover la ventana ${nombre === 'asistente' ? 'del asistente' : 'de Configuración'} con las flechas`,
    'aria-keyshortcuts': 'ArrowUp ArrowDown ArrowLeft ArrowRight',
    title: 'Arrastra esta cabecera o usa las flechas para mover la ventana',
  } : {};

  return { escritorio, disparador, cabecera, prepararFoco, propsVentana, propsCabecera, propsRedimension, alternarTamano, ampliada };
}
