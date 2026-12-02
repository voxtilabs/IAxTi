/**
 * El sello de un asistente (#1435): la roseta que se traza con lápiz pasta,
 * como la de una boleta o un timbre. Sale de su `id`, así que es siempre la
 * misma para el mismo asistente y distinta entre dos —también si se llaman
 * parecido o si uno se cambia el nombre.
 *
 * Son curvas y nada más: sin degradado ni brillo (ADR-0034).
 */
const PETALOS = [2, 3, 4, 5, 7, 8, 10, 13];

/** FNV-1a: chico, sin dependencias y estable entre servidor y navegador. */
function semilla(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Los trazos, en un lienzo de 100×100. `vueltas` es cuántas curvas lleva. */
export function trazosDelSello(id: string, vueltas: number): string[] {
  const s = semilla(id);
  const petalos = PETALOS[s % PETALOS.length];
  // El hueco del medio y lo hondo del pétalo: es lo que más los distingue a
  // tamaño chico. El borde no pasa de 48 de 50.
  const onda = 7 + ((s >>> 4) % 8);
  const giro = (((s >>> 8) % 100) / 100) * Math.PI;
  const doble = 1 + ((s >>> 16) % 4);
  const PUNTOS = 144;
  return Array.from({ length: vueltas }, (_, v) => {
    const fase = (v / vueltas) * Math.PI * 2;
    const puntos: string[] = [];
    for (let i = 0; i < PUNTOS; i++) {
      const t = (i / PUNTOS) * Math.PI * 2;
      const r = 46 - onda + onda * Math.sin(petalos * t + fase) + 2 * Math.cos(doble * petalos * t - fase);
      const x = (50 + r * Math.cos(t + giro)).toFixed(1);
      const y = (50 + r * Math.sin(t + giro)).toFixed(1);
      puntos.push(`${x} ${y}`);
    }
    return `M${puntos.join('L')}Z`;
  });
}
