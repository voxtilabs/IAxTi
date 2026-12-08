'use client';

import { ArrowLeft, ArrowUpRight, Bot, List, NotebookPen, PanelRightClose, Sparkles, UserRoundCheck } from 'lucide-react';

import { useRef, useState, type Ref } from 'react';
import {
  AvisoResultado,
  Avatar,
  Badge,
  Button,
  Skeleton,
  Textarea,
  cn,
  nombreCanal,
  nombreVisible,
} from '@iaxti/ui/react';
import {
  etiquetaDeLaVentana,
  type AnalisisDto,
  type Aviso,
  type ConversacionDetalle,
  type EtiquetaDto,
  type FichaContacto as FichaDeContacto,
  type NotaDto,
} from '../../lib/api';
import type { Pieza } from '../arranque';
import type { InscripcionDto, SecuenciaDto } from './secuencias-ficha';
import { FichaContacto } from '../crm/ficha-contacto';
import { CanalBandeja } from './canal-bandeja';
import { ESTADOS, fmtEspera, insigniaDePrioridad } from './estado';
import { SecuenciasFicha } from './secuencias-ficha';
import { RetencionAviso } from './retencion-aviso';
import { QuienLoHizo } from '../quien-lo-hizo';
import { Reasignaciones } from './reasignaciones';
import type { ChatProps } from './chat';
import styles from './chat-detalles.module.css';

function Fila({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className={styles.filaFicha}>
      <dt>{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Panel derecho (SPEC §11): la ficha mínima; la completa llega con #32. */
export function Ficha({
  detalle,
  cargando,
  notas,
  analisis,
  sinSugerencia,
  onModo,
  cambiandoModo,
  fichaEscritorio,
  refAcciones,
  onVolver,
  onAgregarNota,
  onReintentarNotas,
  fichaDelContacto,
  etiquetasDelContacto,
  secuencias,
  inscripciones,
}: {
  detalle: ConversacionDetalle | null;
  cargando?: boolean;
  notas: Pieza<NotaDto[]> | null;
  analisis: AnalisisDto | null;
  sinSugerencia?: ChatProps['sinSugerencia'];
  onModo?: ChatProps['onModo'];
  cambiandoModo?: boolean;
  fichaEscritorio?: ChatProps['fichaEscritorio'];
  refAcciones?: Ref<HTMLDivElement>;
  onVolver: () => void;
  onAgregarNota: (texto: string) => Promise<Aviso | null>;
  onReintentarNotas: () => void;
  /**
   * Lo que ya trajo el arranque de la conversación (#761), para que los
   * componentes de abajo no lo pidan otra vez. Todo opcional: sin esto se
   * comportan como antes, que es lo que necesita la pantalla de contactos.
   */
  fichaDelContacto?: FichaDeContacto | null;
  etiquetasDelContacto?: EtiquetaDto[];
  secuencias?: SecuenciaDto[] | null;
  inscripciones?: InscripcionDto[] | null;
}) {
  const [borrador, setBorrador] = useState<{ id: string; texto: string } | null>(null);
  const [errorNota, setErrorNota] = useState<{ id: string; aviso: Aviso } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const campoNota = useRef<HTMLTextAreaElement>(null);
  const cabecera = (
    <header className={styles.cabeceraFicha}>
      <h2>Detalles</h2>
      <div className={styles.accionesFicha}>
        <div ref={refAcciones} className={styles.accionesEnFicha} />
        <Button variant="fantasma" size="chico" className={styles.volverFicha} onClick={onVolver}>
          <ArrowLeft className={styles.iconoAccion} aria-hidden="true" /> Volver al chat
        </Button>
        {fichaEscritorio?.abierta && detalle && (
          <Button
            variant="fantasma"
            size="icono"
            className={cn(styles.controlCabecera, styles.cerrarDetalles)}
            id={`${fichaEscritorio.id}-cerrar`}
            aria-label="Cerrar Detalles"
            title="Cerrar Detalles"
            aria-expanded="true"
            aria-controls={fichaEscritorio.id}
            onClick={() => {
              fichaEscritorio.alternar();
              window.requestAnimationFrame(() => {
                document.getElementById(`${fichaEscritorio.id}-disparador`)?.focus({ preventScroll: true });
              });
            }}
          >
            <PanelRightClose className={styles.iconoAccion} aria-hidden="true" />
          </Button>
        )}
      </div>
    </header>
  );
  if (!detalle) {
    return <div className={styles.contenidoFicha}>
      {cabecera}
      {cargando ? (
        <div role="status">
          <span className="sr-only">Cargando detalles</span>
          <div className={styles.identidadFicha} aria-hidden="true">
            <Skeleton className="size-[42px] shrink-0 rounded-full" />
            <div className="grid w-full gap-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
          <Skeleton className="h-20" />
        </div>
      ) : <p className={styles.fichaVacia}>Aquí verás la ficha del contacto y los datos de la conversación que abras.</p>}
    </div>;
  }
  const id = detalle.id;
  const nota = borrador?.id === id ? borrador.texto : '';
  const avisoNota = errorNota?.id === id ? errorNota.aviso : null;
  // El consentimiento, con sus tres partes (#696).
  //
  // La regla pide fecha, CANAL y evidencia, y las tres se guardaban desde el
  // principio: la consulta de la ficha pedía solo la fecha. Así que decía «dio su
  // consentimiento» sin poder decir a qué consintió — y no son equivalentes: quien
  // lo dio por el formulario del sitio no autorizó recibir WhatsApp.
  //
  // El día que alguien reclame, la evidencia para contestarle estaba escrita y sin
  // forma de mostrarla. Una evidencia que no se puede mostrar no es evidencia.
  const consentimiento = detalle.contactOptedOutAt
    ? { role: 'bad' as const, label: 'Pidió no recibir mensajes' }
    : detalle.contactOptInAt
      ? { role: 'good' as const, label: 'Dio su consentimiento' }
      : { role: 'neutral' as const, label: 'Escribió primero' };
  const contacto = nombreVisible({
    name: detalle.contactName,
    phone: detalle.contactPhone,
    channel: detalle.channel,
    identity: detalle.contactIdentity,
  });
  const modo = analisis?.mode;
  const ventana = etiquetaDeLaVentana(detalle);
  const sinCredencial = sinSugerencia?.codigo === 'sin_llave' || sinSugerencia?.codigo === 'llave_invalida';
  const piloto = modo === 'autonomous';
  const puedeCambiarModo = modo === 'assist' || piloto;
  const estadoDelAgente = modo === 'off'
    ? 'Agente desactivado'
    : sinCredencial
      ? 'Agente no disponible'
      : piloto ? 'Piloto automático configurado' : 'Modo asistido';
  const orientacionDelAgente = modo === 'off'
    ? 'El equipo controla las respuestas.'
    : sinCredencial
      ? sinSugerencia.queHacer || sinSugerencia.texto
      : piloto ? 'Con el modo asistido, el equipo controla las respuestas.' : 'El equipo revisa las sugerencias y decide qué enviar.';

  return (
    <div className={styles.contenidoFicha}>
      {cabecera}
      <div className={styles.identidadFicha}>
        <Avatar
          nombre={detalle.contactName}
          fallback={detalle.contactPhone ?? nombreCanal(detalle.channel)}
          className={styles.avatarFicha}
        />
        <div className={styles.datosIdentidad}>
          <h3 className={styles.nombreFicha} title={contacto}>{contacto}</h3>
          <div className={styles.contactoMeta}>
            {detalle.contactPhone && detalle.contactPhone !== contacto && (
              <p className={cn('font-mono', styles.telefonoFicha)}>{detalle.contactPhone}</p>
            )}
            <a
              href={`/contactos/${detalle.contactId}`}
              className={styles.enlaceFicha}
              aria-label="Abrir la ficha completa"
              title="Abrir la ficha completa"
            >
              Ficha completa <ArrowUpRight className={styles.iconoDato} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
      {modo && (
        <section
          className={styles.agenteFicha}
          data-atencion={modo !== 'off' && (sinCredencial || piloto)}
          aria-label="Agente de la conversación"
        >
          <Bot className={cn(styles.iconoDato, styles.iconoAgente)} aria-hidden="true" />
          <div className="min-w-0">
            <h3 className={styles.estadoAgente} aria-live="polite">{estadoDelAgente}</h3>
            <p className={styles.orientacionAgente}>{orientacionDelAgente}</p>
            {onModo && puedeCambiarModo && (
              <Button
                variant="soft"
                size="chico"
                className={styles.controlAgente}
                disabled={cambiandoModo}
                title={piloto ? 'Cambiar al modo asistido' : 'Configurar piloto automático para esta conversación'}
                onClick={() => void onModo(piloto ? 'assist' : 'autonomous')}
              >
                {piloto ? <UserRoundCheck className={styles.iconoAccion} aria-hidden="true" /> : <Bot className={styles.iconoAccion} aria-hidden="true" />}
                {cambiandoModo ? 'Cambiando…' : piloto ? 'Tomar el control' : 'Activar piloto automático'}
              </Button>
            )}
          </div>
        </section>
      )}
      <section className={styles.contactoFicha} aria-label="Datos de la conversación">
        <h3 className={styles.tituloFicha}>
          <List className={styles.iconoDato} aria-hidden="true" /> Datos de la conversación
        </h3>
        <dl>
          <Fila rotulo="Estado">
            <Badge className={styles.estadoChat} role={ESTADOS[detalle.state].role} data-estado={detalle.state}>
              <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
              {ESTADOS[detalle.state].label}
            </Badge>
          </Fila>
          {/* La prioridad, solo si no es normal (#550). Acá va con su fila
              rotulada: la ficha es donde se mira el detalle, así que el rótulo
              «Prioridad» cabe y la insignia sola no tendría que explicarse. */}
          {insigniaDePrioridad(detalle.priority) && (
            <Fila rotulo="Prioridad">
              <Badge className="px-2" role={insigniaDePrioridad(detalle.priority)!.role}>
                {insigniaDePrioridad(detalle.priority)!.label}
              </Badge>
            </Fila>
          )}
          <Fila rotulo="Canal"><CanalBandeja canal={detalle.channel} /></Fila>
          {detalle.contactEmail && <Fila rotulo="Correo">{detalle.contactEmail}</Fila>}
          {ventana && <Fila rotulo="Ventana de respuesta">
            <Badge className={styles.estadoChat} role={ventana.rol} title={ventana.titulo}>{ventana.texto}</Badge>
          </Fila>}
          {detalle.unansweredSeconds !== null && (
            <Fila rotulo="Esperando respuesta">
              <span className="dato text-warn-text">{fmtEspera(detalle.unansweredSeconds)}</span>
            </Fila>
          )}
          <Fila rotulo="Primera respuesta">
            {detalle.firstResponseAt ? (
              <span className="dato">{new Date(detalle.firstResponseAt).toLocaleString('es-CL')}</span>
            ) : (
              'Todavía sin responder'
            )}
          </Fila>
          <Fila rotulo="Consentimiento">
            <Badge className="rounded-campo px-2" role={consentimiento.role}>{consentimiento.label}</Badge>
          </Fila>
          {detalle.contactOptInAt && (
            <Fila rotulo="Lo dio">
              <span className="dato">
                {new Date(detalle.contactOptInAt).toLocaleString('es-CL')}
                {detalle.contactOptInChannel ? ` · por ${detalle.contactOptInChannel}` : ''}
              </span>
            </Fila>
          )}
          {detalle.contactOptInAt && detalle.contactOptInEvidence && (
            <Fila rotulo="Con qué evidencia">{detalle.contactOptInEvidence}</Fila>
          )}
        </dl>
      </section>

      {/* Notas internas (SPEC §11): visibles SOLO para el equipo. */}
      <section className={styles.notasFicha}>
        <h3 className={styles.tituloFicha}>
          <NotebookPen className={styles.iconoDato} aria-hidden="true" /> Notas del equipo
        </h3>
        {notas === null && <p role="status" className={styles.estadoNotas}>Cargando notas…</p>}
        {notas?.estado === 'sin-permiso' && <p className={styles.estadoNotas}>Tu rol no tiene acceso a las notas del equipo.</p>}
        {notas?.estado === 'modulo-apagado' && <p className={styles.estadoNotas}>Las notas no están disponibles en este negocio.</p>}
        {notas?.estado === 'falla' && <div className={styles.estadoNotas}>
          <p role="status">No pudimos cargar las notas.</p>
          <Button variant="fantasma" size="chico" className={styles.accionNota} onClick={onReintentarNotas}>Reintentar notas</Button>
        </div>}
        {notas?.estado === 'ok' && <>
          {notas.dato.length === 0 && (
            <div className={styles.estadoNotas}>
              <p>Sin notas todavía. Solo tu equipo puede verlas.</p>
              <Button variant="fantasma" size="chico" className={styles.accionNota} onClick={() => {
                campoNota.current?.scrollIntoView({ block: 'nearest' });
                campoNota.current?.focus();
              }}>Escribir la primera</Button>
            </div>
          )}
          {notas.dato.length > 0 && <ul>
            {notas.dato.map((n) => (
              <li key={n.id} className={styles.notaGuardada}>
                <p>{n.body}</p>
                <time dateTime={n.createdAt} className="dato">{new Date(n.createdAt).toLocaleString('es-CL')}</time>
              </li>
            ))}
          </ul>}
          <form
            className={styles.formNota}
            onSubmit={(e) => {
              e.preventDefault();
              if (!nota.trim() || guardando) return;
              setErrorNota(null);
              setGuardando(true);
              void onAgregarNota(nota.trim()).then((aviso) => {
                if (aviso) setErrorNota({ id, aviso });
                else setBorrador((actual) => actual?.id === id && actual.texto === nota ? null : actual);
              }).finally(() => {
                setGuardando(false);
              });
            }}
          >
            {avisoNota && <div id="error-nota-bandeja" className="w-full">
              <AvisoResultado tono="error" persistente>
                {avisoNota.texto}
                {avisoNota.rastro && <span className="dato mt-1 block text-rotulo text-muted">{avisoNota.rastro}</span>}
              </AvisoResultado>
            </div>}
            <Textarea
              ref={campoNota}
              aria-label="Nota interna"
              aria-invalid={avisoNota ? true : undefined}
              aria-describedby={avisoNota ? 'error-nota-bandeja' : undefined}
              placeholder="Nota para el equipo (con @menciones)…"
              className={styles.nota}
              rows={2}
              value={nota}
              onChange={(e) => setBorrador({ id, texto: e.target.value })}
            />
            <Button type="submit" variant="soft" size="chico" className={styles.guardarNota} disabled={!nota.trim() || guardando}>
              {guardando ? 'Guardando…' : 'Guardar nota'}
            </Button>
          </form>
        </>}
      </section>

      {/* La lectura de la IA (#48): resumen, intención y calificación. */}
      {analisis && (analisis.summary || analisis.intent || analisis.acciones.length > 0) && (
        <section className={styles.insightsFicha}>
          <h3 className={styles.tituloFicha}>
            <Sparkles className={styles.iconoDato} aria-hidden="true" /> Lectura de la IA
          </h3>
          <div className={styles.lecturaFicha}>
            {analisis.summary && (
              <>
                <h4 className={styles.resumenFicha}>Resumen de la conversación</h4>
                <p className="mt-1 text-sm">{analisis.summary}</p>
              </>
            )}
            <p className="mt-2 flex flex-wrap gap-2">
              {analisis.mode === 'autonomous' && <Badge role="warn"><Bot className={cn(styles.iconoDato, 'mr-1 inline-block align-[-0.1em]')} aria-hidden="true" />Piloto automático</Badge>}
              {analisis.intent && <Badge role="action">{analisis.intent}</Badge>}
              {analisis.leadScore && (
                <Badge role={analisis.leadScore === 'caliente' ? 'good' : analisis.leadScore === 'tibio' ? 'warn' : 'neutral'}>
                  Lead {analisis.leadScore}
                </Badge>
              )}
            </p>
            {/* Quién lo puso en piloto automático (#697). `set_by` se escribía
                en cada cambio y acá se mostraba solo el modo: dejar que la IA
                conteste sola a un cliente es la decisión más delicada del
                producto, y quien abre la conversación después tiene que poder
                ver quién la tomó, no solo que está tomada. */}
            {analisis.marcaManual && (
              <p className="mt-2">
                <QuienLoHizo
                  accion={analisis.marcaManual.mode === 'autonomous' ? 'Piloto automático puesto' : 'Modo marcado a mano'}
                  quien={analisis.marcaManual.puestoPor}
                  cuando={analisis.marcaManual.puestoEl}
                />
              </p>
            )}
            {analisis.acciones.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1">
                {analisis.acciones.slice(0, 5).map((a, i) => (
                  <li key={i} className="text-xs text-muted">
                    <span className="dato">{new Date(a.at).toLocaleString('es-CL')}</span> · {a.que}
                    {' '}({a.estado}{a.feedback ? `, ${a.feedback === 'up' ? 'sirvió' : 'no sirvió'}` : ''})
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <div className={styles.seguimientoFicha}>
        <SecuenciasFicha
          contactId={detalle.contactId}
          conversationId={detalle.id}
          precargadas={secuencias}
          inscripcionesPrecargadas={inscripciones}
          esperandoPrecarga
        />
        <RetencionAviso />
        <Reasignaciones conversationId={detalle.id} />
      </div>

      {/* La MISMA ficha del CRM (#32): oportunidades y actividades aquí. */}
      <div className={styles.fichaCrm}>
        <FichaContacto
          contactId={detalle.contactId}
          compacta
          precargada={fichaDelContacto}
          etiquetasPrecargadas={etiquetasDelContacto}
          esperandoPrecarga
        />
      </div>
    </div>
  );
}
