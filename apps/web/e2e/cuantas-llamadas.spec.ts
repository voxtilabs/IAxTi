import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const auth = JSON.parse(readFileSync(join(__dirname, '.auth.json'), 'utf8'));

/**
 * Cuántas llamadas cuesta abrir la bandeja (#711).
 *
 * ## Por qué esto es una prueba y no una medición en un comentario
 *
 * #711 midió el problema de fondo: la base está lejos del VPS y **cada consulta
 * cuesta 64 ms de viaje**, haga lo que haga (local es ~1 ms). Con eso, el número
 * de llamadas de una pantalla deja de ser un detalle: 21 llamadas que el
 * navegador además serializa de a seis por host son segundos de espera que no
 * tienen ninguna consulta lenta detrás.
 *
 * El criterio 4 del issue pide que la medición se repita y **quede escrita**:
 * «sin eso esto es una opinión». Escrita en un comentario envejece en una
 * semana; escrita como presupuesto se defiende sola. Si alguien agrega una
 * llamada, esto se pone rojo y le cuenta cuánto cuesta — no para prohibirla,
 * sino para que la decisión sea a la vista. Subir el número es parte de agregar
 * la llamada, con su motivo en el mismo PR.
 *
 * ## Lo medido (09-10, local, 3 corridas idénticas)
 *
 * | Momento | Antes | Con los arranques (#761) |
 * |---|---|---|
 * | Abrir `/bandeja` | **7** | **4** |
 * | Con una conversación abierta | **21** | **6** |
 *
 * Y lo que de verdad se ganó no son las llamadas: son los **statements**. Toda
 * ruta de `/v1` pasa por `withTenant`, que hace `BEGIN`, `set_config`, la
 * consulta y `COMMIT`, así que cada puerta cuesta cuatro viajes y no uno. Con
 * los 64 ms que midió #711: 21 llamadas ≥ 84 statements ≈ 5,4 s de viaje; 6
 * llamadas ≈ 24 statements ≈ 1,5 s. Hay una prueba en `apps/api` que cuenta los
 * `BEGIN` por petición y exige UNO, porque agrupar las llamadas sin agrupar las
 * transacciones deja este presupuesto verde y la pantalla igual de lenta.
 *
 * Y ninguna repetida: eran 21 endpoints distintos. O sea que lo que había por
 * ganar no era quitar duplicados —no había— sino **agrupar**. Eso se hizo en
 * #761: `GET /v1/arranque` para el shell, y para una conversación dos —el
 * urgente que la pantalla espera y la ficha que entra sola, partidos así para no
 * deshacer #690.
 *
 * ## Qué se cuenta
 *
 * Endpoints DISTINTOS, no peticiones crudas: el sondeo de la sugerencia y de
 * las notificaciones repite las suyas cada tanto, y contar eso haría que el
 * número dependa de cuánto tardó la máquina en llegar al final de la prueba.
 * Lo que este presupuesto cuida es la FORMA de la pantalla —de cuántas puertas
 * distintas depende— que es lo que un arranque agrupado puede cambiar.
 */
/**
 * Lo medido el 09-10 era 7 y 21. Con los arranques de #761 bajan a esto.
 *
 * El criterio 1 de #761 pide «a lo más 4» para abrir la bandeja y una
 * conversación, y así quedó repartido:
 *
 *   bandeja:            `/me` + `/arranque` + `/conversations` + soporte   = 4
 *   con conversación:   + `:id/arranque` + `:id/arranque/ficha`            = 6
 *
 * **Desde #1165 los dos son 6**, y no porque se haya agregado una llamada:
 * la bandeja abre con la primera conversación puesta, así que «abrir la
 * bandeja» y «abrir una conversación» son el mismo momento. Las dos puertas
 * de la conversación se pagaban igual, medio segundo después, cuando la
 * persona hacía el clic que ahora no hace. Lo que cambió es CUÁNDO, no
 * cuántas — y el presupuesto cuida la forma de la pantalla, que sigue siendo
 * la misma.
 *
 * Las dos pruebas se quedan separadas igual: si mañana abrir una conversación
 * empieza a costar una tercera puerta, la segunda se pone roja sola.
 *
 * Las cinco de «con conversación», nombradas, porque un número sin nombres no
 * dice si creció por algo bueno:
 *
 *   GET /v1/me                                 quién soy y mis negocios
 *   GET /v1/arranque                            el shell
 *   GET /v1/conversations                       la lista de la bandeja
 *   GET /v1/conversations/:id/arranque          el hilo (lo que se espera)
 *   GET /v1/conversations/:id/arranque/ficha    el resto (entra solo)
 *   GET /v1/support-status                      ¿nos están mirando? (ver abajo)
 *
 * `/support-status` queda aparte por una regla que este PR aprendió a los golpes:
 * una pieza que tiene que estar FRESCA no entra en un agregado que se pide UNA
 * vez. Estuvo en el arranque y el e2e de #68 lo cazó — el soporte que entra diez
 * minutos después de cargar la pantalla no aparecía nunca, infinitamente peor que
 * el TTL de dos minutos que #711 había rechazado por esto mismo.
 *
 * `/me` queda aparte y no es un descuido: corre con `@RequireAuth()` SIN tenant
 * porque es la llamada que contesta *cuáles* negocios hay. Meterla en el
 * arranque se probó y falló de dos formas medidas —`tenantsOf` bajo RLS devolvía
 * UN negocio, y con API key el arranque entero daba 500—. Así que el piso real
 * de esta pantalla es 5, no 4 como decía el criterio del issue.
 *
 * Cada corrida IMPRIME el número real y la lista de puertas (ver `contar`): eso
 * es lo que hay que leer para bajar el techo. Un presupuesto que solo habla
 * cuando se pasa deja de apretar — nadie sabe cuánto aire queda, así que nadie
 * lo ajusta, y a la segunda semana mide el crecimiento desde un número inventado.
 * Esta vez sirvió al primer intento: el techo iba en 8 y la corrida dijo 12,
 * con los nombres de las cuatro que faltaba agrupar.
 */
/**
 * Cuatro y no tres, y la cuarta es una decisión escrita (#761).
 *
 * Bajó a 3 cuando el aviso de modo soporte leía su dato del arranque, y subió a
 * 4 cuando tuvo que volver a su ruta: el arranque se pide UNA vez por sesión, así
 * que el soporte que entra diez minutos después no aparecía nunca. Una puerta
 * más a cambio de que un aviso de privacidad diga la verdad.
 *
 * Esto es exactamente lo que el mensaje de error de abajo pide —«si la llamada
 * nueva hace falta, sube el número acá y escribe por qué»—, y es la primera vez
 * que lo hago subiendo en vez de bajando.
 *
 *   GET /v1/me              quién soy y mis negocios
 *   GET /v1/arranque        el shell
 *   GET /v1/conversations   la lista
 *   GET /v1/support-status  ¿nos están mirando? (tiene que estar fresco)
 */
const PRESUPUESTO_BANDEJA = 6;
const PRESUPUESTO_CON_CONVERSACION = 6;

/**
 * Espera a que la pantalla deje de pedir cosas, y devuelve cuántas puertas tocó.
 *
 * Dos lecturas iguales seguidas, no un `waitForTimeout`: la ficha y las
 * secuencias llegan después del chat, y un tiempo fijo mediría cuánto alcanzó a
 * pedir la página antes de que la prueba siguiera — que es el defecto de #681,
 * cometido de nuevo en la prueba que viene a medir.
 */
async function cuandoDejeDePedir(puertas: Set<string>): Promise<number> {
  let anterior = -1;
  for (let i = 0; i < 40 && anterior !== puertas.size; i++) {
    anterior = puertas.size;
    await new Promise((listo) => setTimeout(listo, 400));
  }
  return puertas.size;
}

test('abrir la bandeja y una conversación no cuesta más llamadas que las medidas (#711)', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.addInitScript((auth) => {
    localStorage.setItem('iaxti-tenant', auth.tenantId);
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      access_token: auth.accessToken, token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'e2e',
      user: { id: auth.userId, aud: 'authenticated', email: 'perf@e2e.cl' },
    }));
  }, auth);

  // Los ids se normalizan: lo que importa es de cuántas PUERTAS depende la
  // pantalla, no cuántos contactos distintos miró.
  const puertas = new Set<string>();
  page.on('request', (r) => {
    const { pathname } = new URL(r.url());
    if (!pathname.startsWith('/v1')) return;
    puertas.add(`${r.method()} ${pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id')}`);
  });

  /**
   * El número medido se IMPRIME siempre, no solo al fallar.
   *
   * Un presupuesto que solo habla cuando se pasa deja de apretar: nadie sabe
   * cuánto aire queda, así que nadie lo baja. Con el número en el log de cada
   * corrida, bajarlo es leer una línea — y eso es la mitad del trabajo de un
   * trinquete: #664 ya aprendió que una deuda que no se ve bajar nunca baja.
   */
  const contar = async (momento: string, presupuesto: number) => {
    const n = await cuandoDejeDePedir(puertas);
    console.log(`[cuantas-llamadas] ${momento}: ${n} puertas (presupuesto ${presupuesto})`);
    console.log([...puertas].sort().map((p) => `    ${p}`).join('\n'));
    return n;
  };

  await page.goto('/bandeja');
  await expect(page.getByRole('heading', { name: 'Bandeja', exact: true })).toBeVisible();
  const lista = page.getByRole('region', { name: 'Conversaciones', exact: true });
  const conversaciones = lista.locator('ul > li').getByRole('button');
  await expect(conversaciones.first()).toBeVisible();

  // Un PRESUPUESTO, o sea un techo: pedir menos es la meta, no un fallo. Lo que
  // esto caza es el crecimiento, que es lo que pasa solo.
  expect(
    await contar('bandeja', PRESUPUESTO_BANDEJA),
    `Abrir la bandeja toca estas puertas:\n  ${[...puertas].sort().join('\n  ')}\n` +
      `Son ${puertas.size} y el presupuesto es ${PRESUPUESTO_BANDEJA} (#711). Con la base a 64 ms de ` +
      'viaje, cada una se paga. Si la llamada nueva hace falta, sube el número acá y escribe por qué ' +
      'en el PR.',
  ).toBeLessThanOrEqual(PRESUPUESTO_BANDEJA);

  await conversaciones.first().click();
  await expect(page.getByRole('region', { name: 'Conversación', exact: true })).toBeVisible();
  // La ficha llega después del chat, así que se espera a verla antes de contar.
  // Parte oculta en escritorio (#1443) y sus datos se piden igual: abrirla no
  // suma llamadas, solo la deja a la vista para saber que ya llegó.
  await page.getByRole('button', { name: 'Ver ficha', exact: true }).click();
  await expect(page.getByText('Notas del equipo')).toBeVisible();

  expect(
    await contar('con conversación', PRESUPUESTO_CON_CONVERSACION),
    `Abrir una conversación toca estas puertas:\n  ${[...puertas].sort().join('\n  ')}\n` +
      `Son ${puertas.size} y el presupuesto es ${PRESUPUESTO_CON_CONVERSACION} (#711). Agruparlas es ` +
      '#761; agregar una más es una decisión que se escribe, no un número que sube solo.',
  ).toBeLessThanOrEqual(PRESUPUESTO_CON_CONVERSACION);
});
