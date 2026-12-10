'use client';

/**
 * La conversación con IAxTi: UNA, usada en los dos lugares (#1129).
 *
 * Vive en el popup —«Pídeselo a IAxTi», desde cualquier pantalla— y
 * incrustada arriba de «Tu asistente», que es la pantalla que ADR-0025 dice
 * que TIENE que ser esta conversación.
 *
 * No son dos chats: el hilo está en `estado.tsx` y este componente solo lo
 * dibuja. Copiarlo habría dejado dos conversaciones que se desincronizan, y
 * la que se desincroniza es siempre la que nadie está mirando.
 */
import { useEffect, useState, type RefObject } from 'react';
import dynamic from 'next/dynamic';
import { ArrowUp, ArrowUpRight } from 'lucide-react';
import {
  AvisoResultado,
  Badge,
  Button,
  cn,
  Conversation,
  ConversationContent,
  ConversationScrollButton,
  Loader,
  Message,
  MessageContent,
  Textarea,
  toast,
  useSession,
} from '@iaxti/ui/react';
import { apiFetch } from '../../lib/api';
import { useSelectedTenant } from '../tenant-switcher';
import { useAgente } from './estado';
import { Propuesta } from './propuesta';

// La vista es la única parte del chat que arrastra JSON Render (~40 kB), y
// este archivo lo importa el shell de TODAS las páginas a través del popup.
// Puesta: la vista llega cuando el modelo mandó una — la prosa ya está en
// pantalla y no hay nada que esperar. `ssr: false` porque el hilo es del
// navegador: no hay nada que prerenderizar.
const VistaDelAgente = dynamic(() => import('./vistas').then((m) => m.VistaDelAgente), {
  ssr: false,
});

/**
 * La espera, contada en voz alta (#688).
 *
 * Decía «Buscando entre sus herramientas…» y nada más, para siempre. El 28/09
 * NVIDIA se puso a encolar —`curl` pelado con «di hola» tardó 139 s y 178 s,
 * cuando la noche anterior tardaba 2— y eso se vio exactamente igual que el
 * producto roto: «es como que no hay IA conectada».
 *
 * Un spinner mudo no distingue «está pensando» de «esto no va a volver nunca».
 * El número sí: a los diez segundos se dice que está tardando más de lo normal,
 * y de quién es el problema —del proveedor, no de tu cuenta—.
 *
 * El segundero es del componente y no del padre: si viviera arriba, cada tic
 * volvería a dibujar la conversación entera.
 */
function Esperando() {
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    const reloj = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(reloj);
  }, []);
  // A los 10 s avisaba que iba lento. En ESTE camino diez segundos son
  // normales: son hasta seis viajes al proveedor, no uno (#712). Avisar antes
  // de tiempo enseña a ignorar el aviso, que es justo lo contrario de para qué
  // está.
  const lento = segundos >= 30;
  return (
    <span className="flex flex-col gap-1 text-dato text-muted">
      <span className="flex items-center gap-2">
        <Loader size={14} /> Buscando entre sus herramientas…
        {segundos >= 3 ? <span className="font-mono">{segundos}s</span> : null}
      </span>
      {lento ? (
        <span>
          Está tardando más de lo normal. Buscar la herramienta y preparar la acción son varios
          viajes al proveedor de IA, y hoy va lento — no es algo de tu cuenta. Si no vuelve,
          ciérralo y pídeselo de nuevo.
        </span>
      ) : null}
    </span>
  );
}


/**
 * El nombre de persona de un paso (#1401).
 *
 * Sobre la respuesta se dibujaba el nombre técnico crudo —`agents.objetivos`,
 * `agents.create`— y encima el módulo (`agents`) en color. Quien atiende un
 * local no programa: los pasos se cuentan como se cuentan, o no se cuentan.
 *
 * Mapa chico a propósito: un paso que no está acá no se muestra. Inventarle
 * un rótulo a una herramienta que no conocemos sería la jerga de nuevo, con
 * más palabras. Lo que no se nombra no se pierde: la respuesta ya dice qué
 * pasó en prosa.
 */
const NOMBRE_DEL_PASO: Record<string, string> = {
  'agents.objetivos': 'Revisé qué puede hacer un asistente',
  'agents.create': 'Preparé tu asistente',
  'agents.update': 'Preparé el cambio',
  'agents.list': 'Revisé tus asistentes',
};

export function Conversacion({ alto, campoPropio, flotante = false }: {
  alto?: string;
  campoPropio?: RefObject<HTMLTextAreaElement | null>;
  flotante?: boolean;
}) {
  const {
    turnos, texto, setTexto, pensando, aplicando, abriendoHilo, aviso, sugerencias,
    pedirSugerencias, preguntar, resolver, campo, iaRota,
  } = useAgente();
  const { config, session } = useSession();
  const tenant = useSelectedTenant();
  const entrada = campoPropio ?? campo;
  /**
   * La primera vez, dicha como primera vez (#1401).
   *
   * El saludo de siempre («Dime qué necesitas en tus palabras…») presupone
   * un negocio ya andando; a quien recién se registró se le habla de lo que
   * falta: el asistente. Se pregunta por `GET /agents` — la ruta que ya usa
   * la app, no una nueva — y solo mientras el hilo está vacío: con
   * conversación encima, el saludo ya no se dibuja.
   */
  const [sinAsistentes, setSinAsistentes] = useState<boolean | null>(null);
  useEffect(() => {
    if (!session || !tenant || turnos.length > 0) return;
    setSinAsistentes(null);
    let vigente = true;
    void apiFetch<Array<{ active: boolean }>>(config, session, tenant, '/agents')
      .then((agentes) => {
        if (vigente) setSinAsistentes(agentes.every((a) => !a.active));
      })
      // En silencio: sin saberlo, se muestra el saludo de siempre. Un saludo
      // caído no puede tapar la conversación, que es el producto.
      .catch(() => undefined);
    return () => { vigente = false; };
  }, [config, session, tenant, turnos.length]);

  // Las de ESTA pantalla, al montarse. En el popup eso es al abrirlo; en la
  // pantalla, al entrar.
  useEffect(() => { pedirSugerencias(); }, [pedirSugerencias]);

  return (
    <>
      {/* `alto` lo decide quien la monta (#1135): en el popup es una ventana
          con tope, en la pantalla del asistente es TODO lo que queda. */}
      <Conversation className={alto ?? (flotante ? 'min-h-0' : 'min-h-[220px]')}>
        {/* Centrado cuando no hay nada dicho todavía (#1135). Con el chat a
            pantalla completa, el saludo pegado arriba y 600 px de nada debajo
            se lee como contenido que no cargó. Va en `ConversationContent` y
            no en un hijo: el hijo mide lo que mide su texto, y `min-h-full`
            ahí no se refiere a la altura del panel. */}
        {/* Acotado y centrado (#1169): a 1.280 px el hilo usaba los 1.120 de
            la columna, o sea líneas de ~120 caracteres. El mismo componente
            en el popup corre a 672, así que la pantalla dedicada era la
            versión peor de las dos. */}
        <ConversationContent
          scrollClassName="iaxti-asistente-desplazamiento"
          className={cn(
            'mx-auto w-full max-w-hilo',
            turnos.length === 0 && !flotante ? 'h-full justify-center' : undefined,
          )}
        >
            {turnos.length === 0 && !iaRota && (
              // El saludo y sus sugerencias en UN bloque con fondo (#1417 de
              // pulido): flotando sueltos sobre el vacío se leían como texto
              // de sistema; con la superficie, es la tarjeta que invita a
              // escribir.
              <div className={cn('flex min-w-0 flex-col gap-3', !flotante && 'rounded-tarjeta border border-line bg-raised p-5')}>
                {flotante && <p className="text-lg font-semibold text-ink">¿En qué te ayudo?</p>}
                {(!flotante || sinAsistentes) && <p className="text-cuerpo text-body">
                  {sinAsistentes
                    ? 'Cuéntame a qué se dedica tu negocio y te armo un asistente que conteste por ti. Antes de que hable con alguien, lo apruebas.'
                    : 'Dime qué necesitas en tus palabras. Puedo revisar cómo va tu negocio, dejar reglas que trabajen solas, armar tus embudos o cambiar cómo atiendes.'}
                </p>}
                {/* Mismo largo y alineadas a la izquierda (#1169): con el
                    ancho del texto, tres de largo distinto en columna se leen
                    como una lista rota. Campo y no pastilla, con `h-auto`
                    para que una sugerencia larga crezca en alto (#1344) en
                    vez de partirse en dos líneas centradas. */}
                <ul className={flotante ? 'iaxti-asistente-sugerencias flex flex-col gap-1' : 'grid gap-2 sm:grid-cols-2'}>
                  {(sugerencias ?? []).map((e) => (
                    <li key={e}>
                      <Button
                        variant={flotante ? 'fantasma' : 'secundario'}
                        size="chico"
                        disabled={abriendoHilo}
                        className={cn('h-auto rounded-campo py-2 text-left', flotante ? 'w-full justify-between' : 'justify-start')}
                        onClick={() => void preguntar(e, entrada.current)}
                      >
                        <span className="min-w-0 whitespace-normal">{e}</span>
                        {flotante && <ArrowUpRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {turnos.map((t, i) => (
              <Message key={`${i}-${t.content.slice(0, 12)}`} from={t.role}>
                {/* Los pasos: qué se hizo, contado para una persona (#1401).
                    Se muestran ARRIBA de la respuesta porque es el orden en
                    que pasaron, y porque explican de dónde salió lo que dice.
                    Los que no tienen nombre de persona no se dibujan: el
                    nombre técnico crudo (`agents.objetivos`, `agents.create`)
                    era jerga justo donde el producto se presenta. */}
                {t.pasos && t.pasos.some((p) => NOMBRE_DEL_PASO[p.herramienta]) && (
                  <ul className="flex flex-col gap-1">
                    {t.pasos.map((p, n) => {
                      const nombre = NOMBRE_DEL_PASO[p.herramienta];
                      if (!nombre) return null;
                      return (
                        <li
                          key={`${p.herramienta}-${n}`}
                          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-campo border border-line bg-rest px-3 py-1.5"
                        >
                          <span className="text-rotulo text-ink">{nombre}</span>
                          {!p.ok && <Badge role="bad">no se pudo</Badge>}
                        </li>
                      );
                    })}
                  </ul>
                )}
                <MessageContent>{t.content}</MessageContent>
                {/*
                  El dibujo de la respuesta (#1380), bajo la prosa y encima de
                  lo demás. Se dibuja SOLO si revalida contra el catálogo —el
                  hilo guardado puede traer cualquier cosa— y «Copiar» sigue
                  copiando la prosa: la vista es para mirar, no para pegar.
                */}
                <VistaDelAgente vista={t.vista} />
                {/*
                  Copiar lo que redactó (#584).
                  
                  El agente escribe cosas para pegar en otra parte —un texto
                  para mandarle a un cliente, una descripción, un horario— y
                  hasta ahora había que seleccionarlo a mano dentro de un
                  popup, que es justo donde seleccionar sale mal.
                  
                  Solo en lo que dice ÉL: copiar lo que uno mismo escribió no
                  le sirve a nadie, y un botón que no sirve en la mitad de los
                  mensajes enseña a no mirar los botones.
                  
                  Mismo patrón que el rastro del error en la bandeja: con
                  confirmación de que se copió, y con el caso del navegador
                  que no deja —que existe, en contextos sin HTTPS o con el
                  permiso denegado— dicho en vez de callado.
                */}
                {t.role === 'assistant' && t.content.trim() !== '' && (
                  <button
                    type="button"
                    className="self-start text-rotulo text-action-text underline"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(t.content)
                        .then(() => toast.success('Copiado.'))
                        .catch(() =>
                          toast.error('Tu navegador no dejó copiar. Selecciónalo a mano.'),
                        );
                    }}
                  >
                    Copiar
                  </button>
                )}
                {t.propuesta && (
                  <Propuesta
                    propuesta={t.propuesta}
                    resuelta={t.resuelta}
                    aplicando={aplicando || abriendoHilo}
                    onAplicar={(aplicar) => void resolver(i, aplicar)}
                  />
                )}
              </Message>
            ))}

            {pensando && (
              <Message from="assistant">
                <MessageContent>
                  <Esperando />
                </MessageContent>
              </Message>
            )}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        {/* `px-4` en angosto (#1133): con `px-6` fijos, el relleno del panel
            más el del compositor dejaban al campo ~130 px a 360. */}
        <div className="iaxti-asistente-pie flex shrink-0 flex-col gap-2 border-t border-line px-4 py-3 sm:px-6">
          {abriendoHilo && <p className="mx-auto w-full max-w-hilo ayuda" role="status">Abriendo conversación…</p>}
          {/* Con su rastro (#788): un error sin `code · requestId` deja a la
              persona sin nada que pegar al pedir ayuda. Mismo patrón que la
              bandeja. */}
          {aviso && (
            <div className="mx-auto w-full max-w-hilo">
              <AvisoResultado tono="error">
                {aviso.texto}
                {aviso.rastro && <span className="dato mt-1 block break-all">{aviso.rastro}</span>}
              </AvisoResultado>
            </div>
          )}
          {/* Apilado en angosto (#1133). En el popup esto vivía en un diálogo
              de `max-w-2xl` y la fila entraba; incrustado en una columna de
              680 que a 360 se vuelve ~300, no: «Pídele lo que necesitas»
              envolvía a dos líneas dentro de un campo de UNA, y la segunda
              quedaba cortada por la mitad.
              El botón ocupa el ancho abajo en vez de encogerse a un icono: es
              la acción de la pantalla y en el teléfono se aprieta con el
              pulgar. */}
          {/* Al MISMO ancho que el hilo: si solo se acota lo que se lee, el
              campo de escribir queda más ancho y el eje de la pantalla se
              parte al medio. */}
          <form
            className={cn('mx-auto flex w-full max-w-hilo gap-2', flotante ? 'items-end' : 'flex-col items-stretch sm:flex-row sm:items-end')}
            onSubmit={(e) => {
              e.preventDefault();
              void preguntar(texto, entrada.current);
            }}
          >
            <Textarea
              ref={entrada}
              rows={1}
              value={texto}
              readOnly={iaRota || abriendoHilo}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void preguntar(texto, entrada.current);
                }
              }}
              placeholder={iaRota ? '' : 'Pídele lo que necesitas'}
              aria-label="Pídele algo a IAxTi"
              className="min-w-0 max-h-32 resize-none"
            />
            {/* Sin placeholder cuando está muerto (#1326): un campo que no
                acepta texto no invita, y el mensaje de qué hacer ya lo da la
                señal roja de arriba. Un placeholder largo además envolvería a
                dos líneas en un rows=1 a 360 px y el campo «recortaría» su
                propio contenido (lo mide densidad.spec). */}
            {/* Dice que está pidiendo (#1169). La respuesta tarda 10-30 s y
                el botón se quedaba igual: la única señal de que algo pasaba
                era un spinner de 14 px allá arriba. El patrón ya estaba en
                este archivo, en el botón de aplicar una propuesta. */}
            {/* Con la IA rota el campo NO invita (#1326): el texto no entra,
                el botón está apagado, y la señal de arriba lleva a configurar.
                La misma regla de siempre: si no puede, no ofrece. */}
            <Button type="submit" size="icono" variant={flotante ? 'fantasma' : 'primario'}
              className={flotante ? 'iaxti-asistente-enviar' : undefined}
              aria-label={pensando ? 'Pidiendo…' : 'Pedir'} disabled={iaRota || pensando || abriendoHilo || !texto.trim()}>
              {pensando ? <Loader size={16} /> : <ArrowUp size={18} aria-hidden />}
            </Button>
          </form>
        </div>
    </>
  );
}
