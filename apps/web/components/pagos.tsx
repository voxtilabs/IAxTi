'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { CreditCard, Link2, Plug, RefreshCw, SlidersHorizontal } from 'lucide-react';
import {
  AvisoResultado,
  Badge,
  Button,
  EncabezadoDePagina,
  Formulario,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  useSession,
} from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { ApiError, apiFetch, fmtClp } from '../lib/api';
import type { Quien } from '@iaxti/sdk';
import { QuienLoHizo } from './quien-lo-hizo';
import styles from './ajustes-cuenta.module.css';

/**
 * «No mover» como valor del desplegable.
 *
 * Radix no acepta `value=""` en un SelectItem, y `null` es exactamente lo que
 * hay que mandar para apagarlo: este centinela hace el viaje de ida y vuelta.
 */
const SIN_MOVER = '__sin_mover__';

// Pagos (#60/#61, SPEC §17): proveedores con credenciales POR REFERENCIA
// (aquí solo se escribe el NOMBRE de la variable de entorno) y los links
// con su estado. Montos SIEMPRE en mono.

interface ProveedorDto {
  id: string;
  kind: string;
  name: string;
  credentialRef: string;
  mode: 'test' | 'live';
  active: boolean;
}

interface LinkDto {
  id: string;
  amountClp: number;
  concept: string;
  status: 'created' | 'sent' | 'paid' | 'expired' | 'cancelled';
  url: string | null;
  createdAt: string;
  paidAt: string | null;
  /** Quién generó el cobro (#697). `null` si lo generó una automatización. */
  creadoPor: Quien | null;
}

interface AjustesDto {
  maxLinkClpUser: number | null;
  paidStageName: string | null;
  etapasDisponibles: string[];
}

interface LecturaPagos {
  proveedores: PromiseSettledResult<ProveedorDto[]>;
  links: PromiseSettledResult<LinkDto[]>;
  ajustes: PromiseSettledResult<AjustesDto>;
}

function sinPermiso(resultado: PromiseSettledResult<unknown> | undefined) {
  return resultado?.status === 'rejected' &&
    resultado.reason instanceof ApiError && resultado.reason.status === 403;
}

function ErrorDeLectura({ error, recargar }: { error: unknown; recargar: () => void }) {
  return (
    <div className={`${styles.errorCarga} mt-3`}>
      <p role="alert">{error instanceof Error ? error.message : 'No pudimos cargar esta sección.'}</p>
      <Button variant="fantasma" className={styles.accionDiscreta} onClick={recargar}>
        <RefreshCw aria-hidden className="size-4" /> Reintentar
      </Button>
    </div>
  );
}

const KINDS = [
  { value: 'flow', label: 'Flow' },
  { value: 'webpay', label: 'Webpay (pronto)' },
  { value: 'mercadopago', label: 'Mercado Pago (pronto)' },
  { value: 'simulado', label: 'Simulador (staging)' },
];

const ESTADO_LINK: Record<LinkDto['status'], { label: string; role: 'good' | 'neutral' | 'warn' | 'action' }> = {
  created: { label: 'Creado', role: 'neutral' },
  sent: { label: 'Enviado', role: 'action' },
  paid: { label: 'Pagado', role: 'good' },
  expired: { label: 'Vencido', role: 'warn' },
  cancelled: { label: 'Cancelado', role: 'neutral' },
};

export function Pagos() {
  const tenant = useSelectedTenant();
  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;
  return <PagosDelNegocio key={tenant} tenant={tenant} />;
}

function PagosDelNegocio({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const [lectura, setLectura] = useState<LecturaPagos | null>(null);
  const [revision, setRevision] = useState(0);
  const [kind, setKind] = useState('flow');
  const [nombre, setNombre] = useState('');
  const [credRef, setCredRef] = useState('');
  const [secretRef, setSecretRef] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [errorProveedor, setErrorProveedor] = useState<string | null>(null);
  const [errorAjustes, setErrorAjustes] = useState<string | null>(null);
  const [guardandoProveedor, setGuardandoProveedor] = useState(false);
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [guardandoTope, setGuardandoTope] = useState(false);
  const [borrador, setBorrador] = useState<{ monto: string; etapa: string } | null>(null);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.allSettled([
      apiFetch<ProveedorDto[]>(config, session, tenant, '/payments/providers', { signal }),
      apiFetch<LinkDto[]>(config, session, tenant, '/payments/links', { signal }),
      apiFetch<AjustesDto>(config, session, tenant, '/payments/ajustes', { signal }),
    ]).then(([proveedores, links, ajustes]) => {
      if (signal.aborted) return;
      setLectura({ proveedores, links, ajustes });
    });
    return () => controller.abort();
  }, [config, session, tenant, revision]);

  const proveedores = lectura?.proveedores;
  const links = lectura?.links;
  const ajustes = lectura?.ajustes;
  const ajustesVigentes = ajustes?.status === 'fulfilled' ? ajustes.value : null;
  const etapasDisponibles = ajustesVigentes?.etapasDisponibles ?? [];
  const montoVigente = ajustesVigentes?.maxLinkClpUser ?? null;
  const montoEditado = borrador?.monto ?? (montoVigente === null ? '' : String(montoVigente));
  const etapaEditada = borrador?.etapa ?? ajustesVigentes?.paidStageName ?? SIN_MOVER;

  const recargar = () => {
    setLectura(null);
    setRevision((actual) => actual + 1);
  };

  /**
   * Guarda el tope del vendedor (#535).
   *
   * Vacío es `null` —sin tope—, y es distinto de 0: un tope de cero dejaría al
   * vendedor sin poder cobrar nada y en la pantalla se vería igual que «sin
   * tope», porque los dos son cero. El servidor rechaza el 0 y acá se manda
   * null.
   */
  const guardarTope = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!session || !ajustesVigentes || guardandoTope) return;
    const limpio = montoEditado.replace(/\D/g, '');
    setGuardandoTope(true);
    setErrorAjustes(null);
    setAviso(null);
    try {
      const r = await apiFetch<{
        maxLinkClpUser: number | null;
        paidStageName: string | null;
        enEmbudos: string[];
        faltaEn: string[];
      }>(
        config,
        session,
        tenant,
        '/payments/ajustes',
        {
          method: 'PUT',
          body: JSON.stringify({
            maxLinkClpUser: limpio ? Number(limpio) : null,
            paidStageName: etapaEditada === SIN_MOVER ? null : etapaEditada,
          }),
        },
      );
      setLectura((actual) => actual && {
        ...actual,
        ajustes: { status: 'fulfilled', value: {
          ...ajustesVigentes,
          maxLinkClpUser: r.maxLinkClpUser,
          paidStageName: r.paidStageName,
        } },
      });
      setBorrador(null);
      // Cuando el negocio tiene dos embudos y la etapa está en uno solo, el
      // servidor lo dice al guardar: descubrirlo cuando el otro no se movió es
      // descubrirlo tarde.
      setAviso(
        r.faltaEn?.length
          ? `Guardado. Ojo: "${r.paidStageName}" no existe en ${r.faltaEn.join(' ni ')}, así que ahí la oportunidad no se va a mover sola.`
          : null,
      );
    } catch (err) {
      setErrorAjustes((err as Error).message);
    } finally {
      setGuardandoTope(false);
    }
  };

  const cancelar = async (l: LinkDto) => {
    if (!session || !tenant || cancelando) return;
    setCancelando(l.id);
    try {
      await apiFetch(config, session, tenant, `/payments/links/${l.id}/cancel`, { method: 'POST' });
      setAviso(null);
      const nuevosLinks = await apiFetch<LinkDto[]>(config, session, tenant, '/payments/links');
      setLectura((actual) => actual && { ...actual, links: { status: 'fulfilled', value: nuevosLinks } });
    } catch (err) {
      // Un link ya pagado no se cancela: eso es una devolución, y la hace
      // el proveedor. El servidor lo dice con su propio mensaje.
      setAviso((err as Error).message);
    } finally {
      setCancelando(null);
    }
  };

  const conectar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!session || proveedores?.status !== 'fulfilled' || guardandoProveedor) return;
    setErrorProveedor(null);
    setGuardandoProveedor(true);
    try {
      await apiFetch(config, session, tenant, '/payments/providers', {
        method: 'POST',
        body: JSON.stringify({
          kind,
          name: nombre,
          credentialRef: credRef,
          webhookSecretRef: secretRef || undefined,
          mode: 'test',
        }),
      });
      setNombre('');
      setCredRef('');
      setSecretRef('');
      const nuevosProveedores = await apiFetch<ProveedorDto[]>(config, session, tenant, '/payments/providers');
      setLectura((actual) => actual && { ...actual, proveedores: { status: 'fulfilled', value: nuevosProveedores } });
    } catch (err) {
      setErrorProveedor((err as Error).message);
    } finally {
      setGuardandoProveedor(false);
    }
  };

  return (
    <div className={styles.vista}>
      <EncabezadoDePagina
        className={styles.cabecera}
        titulo="Cobra con links desde el chat"
        apoyo="Conecta tu pasarela y configura los cobros que crea el equipo desde la conversación."
      />

      <div className={styles.pila}>
        <div className={`${styles.pila} ${styles.pagos}`}>
          {!sinPermiso(proveedores) && (
            <section className={styles.panel} aria-labelledby="pagos-proveedores">
              <h2 id="pagos-proveedores" className={styles.titulo}><CreditCard aria-hidden /> Proveedores</h2>
              {!proveedores ? (
                <div aria-busy="true" aria-label="Cargando proveedores">
                  <Skeleton className="mt-3 h-16" />
                </div>
              ) : proveedores.status === 'rejected' ? (
                <ErrorDeLectura error={proveedores.reason} recargar={recargar} />
              ) : (
                <>
                  {proveedores.value.length === 0 ? (
                    <p className={styles.sinFilas}>
                      <Plug aria-hidden /> Cuando conectes una pasarela, el equipo podrá cobrar desde el chat.
                    </p>
                  ) : (
                    <ul className={styles.lista}>
                      {proveedores.value.map((p) => (
                        <li key={p.id} className={styles.fila}>
                          <div className={styles.identidad}>
                            <strong>{p.name}</strong>
                            <p className={styles.detalle}>{p.kind} · <span className="dato">{p.credentialRef}</span></p>
                          </div>
                          <Badge role={p.mode === 'test' ? 'warn' : 'good'}>
                            {p.mode === 'test' ? 'Modo test' : 'Producción'}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Formulario onSubmit={conectar} className={`${styles.formulario} ${styles.filaConBorde}`}>
                    <div>
                      <h3 className="text-sm font-semibold text-ink">Conectar proveedor</h3>
                      <p className={styles.ayuda}>Escribe los nombres de las variables de entorno del servidor. Las credenciales se guardan allí.</p>
                    </div>
                    <div className={`${styles.campos} ${styles.camposProveedor}`}>
                      <label className={styles.campo} htmlFor="pagos-pasarela">
                        Pasarela
                        <Select value={kind} onValueChange={setKind} disabled={guardandoProveedor}>
                          <SelectTrigger id="pagos-pasarela"><SelectValue /></SelectTrigger>
                          <SelectContent className={styles.opciones}>
                            {KINDS.map((k) => (
                              <SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </label>
                      <label className={styles.campo}>
                        Nombre
                        <Input placeholder="Ej: Flow sandbox" value={nombre} disabled={guardandoProveedor} onChange={(e) => setNombre(e.target.value)} />
                      </label>
                      <label className={styles.campo}>
                        Variable de credenciales
                        <Input className="dato" placeholder="FLOW_SANDBOX_CREDENTIALS" value={credRef} disabled={guardandoProveedor} onChange={(e) => setCredRef(e.target.value)} />
                      </label>
                      <label className={styles.campo}>
                        <span>
                          Variable del secreto de webhook <span className="text-xs font-normal text-muted">(opcional)</span>
                        </span>
                        <Input className="dato" placeholder="FLOW_WEBHOOK_SECRET" value={secretRef} disabled={guardandoProveedor} onChange={(e) => setSecretRef(e.target.value)} />
                      </label>
                    </div>
                    {errorProveedor && <p role="alert" className="text-sm text-bad-text">{errorProveedor}</p>}
                    <div className={styles.botonera}>
                      <Button disabled={guardandoProveedor || !nombre.trim() || !credRef.trim()} type="submit">
                        {guardandoProveedor ? 'Conectando…' : 'Conectar en modo test'}
                      </Button>
                    </div>
                  </Formulario>
                </>
              )}
            </section>
          )}

          {!sinPermiso(ajustes) && (
            <section className={`${styles.panel} ${styles.reglasCobro}`} aria-labelledby="pagos-ajustes">
              <h2 id="pagos-ajustes" className={styles.titulo}><SlidersHorizontal aria-hidden /> Ajustes de cobro</h2>
              {!ajustes ? (
                <div aria-busy="true" aria-label="Cargando ajustes de cobro">
                  <Skeleton className="mt-3 h-24" />
                </div>
              ) : ajustes.status === 'rejected' ? (
                <ErrorDeLectura error={ajustes.reason} recargar={recargar} />
              ) : (
                <Formulario onSubmit={guardarTope} className={styles.formulario}>
                  <div className={styles.campos}>
                    <label className={styles.campo}>
                      Tope por cobro
                      <Input
                        aria-label="Tope por cobro en pesos"
                        aria-describedby="pagos-tope-ayuda"
                        inputMode="numeric"
                        className="dato"
                        placeholder="Sin tope"
                        value={montoEditado}
                        disabled={guardandoTope}
                        onChange={(e) => setBorrador({ monto: e.target.value.replace(/\D/g, ''), etapa: etapaEditada })}
                      />
                    </label>
                    <p id="pagos-tope-ayuda" className={styles.detalle}>
                      Aplica a quien atiende. Déjalo vacío para permitir cobros sin tope.
                      {montoVigente !== null && <> Tope vigente <span className="dato text-body">{fmtClp(montoVigente)}</span>.</>}
                    </p>
                  </div>
                  <div className={`${styles.campos} ${styles.filaConBorde}`}>
                    <label className={styles.campo} htmlFor="pagos-etapa">
                      Etapa al pagar
                      <Select value={etapaEditada} disabled={guardandoTope} onValueChange={(etapa) => setBorrador({ monto: montoEditado, etapa })}>
                        <SelectTrigger id="pagos-etapa" aria-describedby="pagos-etapa-ayuda"><SelectValue /></SelectTrigger>
                        <SelectContent className={styles.opciones}>
                          <SelectItem value={SIN_MOVER}>No mover (lo hago yo)</SelectItem>
                          {etapasDisponibles.map((e) => (
                            <SelectItem key={e} value={e}>{e}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </label>
                    <p id="pagos-etapa-ayuda" className={styles.detalle}>
                      {etapasDisponibles.length === 0
                        ? 'Todavía no tienes etapas. Puedes crearlas en tu embudo.'
                        : 'Al recibir el pago, el sistema mueve la oportunidad a esta etapa. Puedes moverla de vuelta.'}
                    </p>
                  </div>
                  {errorAjustes && <p role="alert" className="text-sm text-bad-text">{errorAjustes}</p>}
                  <div className={styles.botonera}>
                    <Button variant="secundario" disabled={guardandoTope} type="submit">
                      {guardandoTope ? 'Guardando…' : 'Guardar ajustes'}
                    </Button>
                  </div>
                </Formulario>
              )}
            </section>
          )}
        </div>

        <section className={styles.panel} aria-labelledby="pagos-recientes">
          <h2 id="pagos-recientes" className={styles.titulo}><Link2 aria-hidden /> Links recientes</h2>
          {!links ? (
            <div aria-busy="true" aria-label="Cargando links recientes">
              <Skeleton className="mt-3 h-16" />
            </div>
          ) : links.status === 'rejected' ? (
            sinPermiso(links)
              ? <p className={styles.sinFilas}>No tienes acceso al historial de pagos.</p>
              : <ErrorDeLectura error={links.reason} recargar={recargar} />
          ) : links.value.length === 0 ? (
            <p className={styles.sinFilas}>Los cobros que cree tu equipo desde el chat aparecerán aquí con su estado.</p>
          ) : (
            <ul className={styles.lista}>
              {links.value.slice(0, 12).map((l) => (
                <li key={l.id} className={styles.fila}>
                  <div className={styles.identidad}>
                    <strong>{l.concept}</strong>
                    <p className={styles.detalle}>
                      Creado el <time className="dato" dateTime={l.createdAt}>{new Date(l.createdAt).toLocaleDateString('es-CL')}</time>
                      {l.paidAt && <> · Pagado el <time className="dato" dateTime={l.paidAt}>{new Date(l.paidAt).toLocaleDateString('es-CL')}</time></>}
                    </p>
                    {l.creadoPor && <QuienLoHizo accion="Generado" quien={l.creadoPor} />}
                  </div>
                  <div className={styles.accionesFila}>
                    <span className="dato font-bold text-ink">{fmtClp(l.amountClp)}</span>
                    <Badge role={ESTADO_LINK[l.status].role}>{ESTADO_LINK[l.status].label}</Badge>
                    {(l.status === 'created' || l.status === 'sent') && (
                      <Button
                        className={styles.accionDiscreta}
                        variant="fantasma"
                        size="chico"
                        disabled={cancelando === l.id}
                        onClick={() => void cancelar(l)}
                      >
                        {cancelando === l.id ? 'Cancelando…' : 'Cancelar'}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {aviso && <AvisoResultado>{aviso}</AvisoResultado>}
    </div>
  );
}
