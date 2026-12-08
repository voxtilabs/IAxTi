export function enfocarMenuSiSeOcultoElDisparador(evento: Event, disparador: HTMLButtonElement | null) {
  if (disparador?.getClientRects().length && !disparador.closest('[data-mobile="true"][data-state="closed"]')) return;
  const menu = document.querySelector<HTMLButtonElement>('.iaxti-cabecera-movil [data-sidebar="trigger"]');
  if (!menu?.getClientRects().length) return;
  evento.preventDefault();
  menu.focus({ preventScroll: true });
}
