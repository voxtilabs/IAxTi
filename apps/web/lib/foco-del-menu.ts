export function enfocarMenuSiSeOcultoElDisparador(evento: Event, disparador: HTMLButtonElement | null) {
  if (disparador?.getClientRects().length) return;
  const menu = document.querySelector<HTMLButtonElement>('.iaxti-cabecera-movil [data-sidebar="trigger"]');
  if (!menu?.getClientRects().length) return;
  evento.preventDefault();
  menu.focus();
}
