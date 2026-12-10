'use client';

import { useEffect, useRef, useState } from 'react';
import { CalendarDays, CreditCard, MessagesSquare, Receipt, RefreshCw, Settings2 } from 'lucide-react';
import { Badge, Button, EncabezadoDePagina, Skeleton, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { LlevarseLosDatos } from './llevarse-los-datos';
import { CancelarSuscripcion } from './cancelar-suscripcion';
import { apiFetch, avisoDe, fmtClp, type Aviso } from '../lib/api';
import { diaLegible } from '../lib/dia';
import styles from './facturacion.module.css';

// Facturación (#67, SPEC §20): el plan, el próximo cobro y las facturas
// con los TRES costos separados — montos en mono, nada de totales mágicos.

interface FacturacionDto {
  subscription: { plan: string; status: string; nextChargeAt?: string | null };
  invoices: Array<{
    id: string;
    periodStart: string;
    periodEnd: string;
    lines: Array<{ concepto: string; detalle: string; amountClp: number }>;
    totalClp: number;
    status: 'issued' | 'paid' | 'overdue' | 'void';
    dueAt: string;
    /**
     * De qué plan y de qué suscripción es (#702).
     *
     * `invoices.subscription_id` se escribía al emitir y ninguna consulta la
     * devolvía: la factura no podía decir de qué plan era. Un negocio que
     * cambió de plan a mitad de mes no entendía su factura, y ésa es la llamada
     * que nadie quiere recibir.
     */
    subscriptionId: string | null;
    plan: string | null;
  }>;
  /**
   * El consumo del ciclo, desglosado (#702).
   *
   * «Costos visibles, sin margen escondido»: un contador que no se puede abrir
   * no es verificable. Esto sale de la marca que hace que cada conversación se
   * cuente una sola vez, así que calza con el medidor por construcción.
   */
  consumo: Array<{
    /** `AAAA-MM-01`: el valor crudo del ciclo, para que calce con el medidor. */
    periodo: string;
    conversaciones: number;
    tope: number | null;
    plan: string | null;
  }>;
}

const ESTADO: Record<string, { label: string; role: 'good' | 'warn' | 'bad' | 'neutral' }> = {
  issued: { label: 'Por pagar', role: 'warn' },
  paid: { label: 'Pagada', role: 'good' },
  overdue: { label: 'Vencida', role: 'bad' },
  void: { label: 'Anulada', role: 'neutral' },
  active: { label: 'Al día', role: 'good' },
  past_due: { label: 'Con deuda', role: 'bad' },
  cancelled: { label: 'Cancelada', role: 'neutral' },
};

const mes = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const numero = new Intl.NumberFormat('es-CL');

type EstadoFacturacion =
  | { tipo: 'cargando' }
  | { tipo: 'error'; aviso: Aviso }
  | { tipo: 'lista'; datos: FacturacionDto };

export function Facturacion() {
  const tenant = useSelectedTenant();
  const { config, session } = useSession();

  return (
    <div className={styles.vista}>
      <EncabezadoDePagina titulo="Tu plan y tus facturas" />
      {tenant ? (
        <FacturacionDelNegocio
          key={`${tenant}:${session?.user.id ?? ''}`}
          tenant={tenant}
          config={config}
          session={session}
        />
      ) : <p className="text-sm text-muted">Elige un negocio en el selector.</p>}
    </div>
  );
}

function FacturacionDelNegocio({ tenant, config, session }: { tenant: string } & Pick<ReturnType<typeof useSession>, 'config' | 'session'>) {
  const [estado, setEstado] = useState<EstadoFacturacion>({ tipo: 'cargando' });
  const [revision, setRevision] = useState(0);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    void apiFetch<FacturacionDto | null>(config, session, tenant, '/billing', { signal: controller.signal })
      .then((datos) => {
        if (controller.signal.aborted) return;
        if (!datos?.subscription) throw new Error('No pudimos leer la suscripción de este negocio.');
        setEstado({ tipo: 'lista', datos });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setEstado({ tipo: 'error', aviso: avisoDe(error) });
      });
    return () => controller.abort();
  }, [config, session, tenant, revision]);

  const recargar = () => setRevision((actual) => actual + 1);
  const reintentar = () => {
    panel.current?.focus({ preventScroll: true });
    setEstado({ tipo: 'cargando' });
    recargar();
  };

  return (
    <div ref={panel} role="region" aria-label="Datos de facturación" tabIndex={-1}>
      {estado.tipo === 'error' ? (
        <div className="rounded-campo border border-warn-soft-br bg-warn-soft p-4 text-sm text-warn-text">
          <p role="alert">
            {estado.aviso.texto}
            {estado.aviso.rastro && <span className="dato mt-1 block break-all text-rotulo">{estado.aviso.rastro}</span>}
          </p>
          <Button type="button" variant="secundario" className="mt-3" onClick={reintentar}>
            <RefreshCw className="size-4" aria-hidden="true" /> Reintentar
          </Button>
        </div>
      ) : estado.tipo === 'cargando' ? (
        <>
          <p className="sr-only" role="status">Cargando facturación…</p>
          <div className={styles.resumen} aria-hidden="true">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
        </>
      ) : <FacturacionCargada datos={estado.datos} recargar={recargar} />}
    </div>
  );
}

function FacturacionCargada({ datos, recargar }: { datos: FacturacionDto; recargar: () => void }) {
  const sub = datos.subscription;
  return (
    <>
      <div className={styles.resumen}>
        <section className={styles.panel} aria-labelledby="facturacion-plan">
          <h2 id="facturacion-plan" className={styles.titulo}><CreditCard aria-hidden="true" /> Plan actual</h2>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <strong className="text-seccion font-semibold text-ink">IAxTi completo</strong>
            <Badge role={ESTADO[sub.status]?.role ?? 'neutral'}>{ESTADO[sub.status]?.label ?? sub.status}</Badge>
          </div>
          {sub.nextChargeAt && (
            <dl className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-line pt-2 text-sm">
              <dt className="flex items-center gap-2 text-muted">
                <CalendarDays className="size-[15px] shrink-0" aria-hidden="true" />
                {sub.status === 'cancelled' ? 'Fin del período' : 'Próximo cobro'}
              </dt>
              <dd className="dato text-ink"><time dateTime={sub.nextChargeAt}>{diaLegible(sub.nextChargeAt)}</time></dd>
            </dl>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="facturacion-consumo">
          <h2 id="facturacion-consumo" className={styles.titulo}><MessagesSquare aria-hidden="true" /> Conversaciones por ciclo</h2>
          <p className={styles.ayuda}>Cada conversación cuenta una vez, cuando entra su primer mensaje del ciclo.</p>
          {datos.consumo.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Todavía no hay consumo registrado.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {datos.consumo.map((c) => {
                const periodo = mes.format(new Date(c.periodo));
                const tope = c.tope !== null && c.tope > 0 ? c.tope : null;
                return (
                  <li key={c.periodo} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                      <time className="dato text-body" dateTime={c.periodo.slice(0, 7)}>{periodo}</time>
                      <span className="text-muted">
                        <strong className="dato font-semibold text-ink">{numero.format(c.conversaciones)}</strong>
                        {tope !== null && <> de <span className="dato">{numero.format(tope)}</span> del ciclo</>}
                      </span>
                    </div>
                    {tope !== null && (
                      <meter
                        className={styles.medidor}
                        min={0}
                        max={tope}
                        value={Math.min(c.conversaciones, tope)}
                        aria-label={`Uso de conversaciones en ${periodo}`}
                        aria-valuetext={`${numero.format(c.conversaciones)} de ${numero.format(tope)}`}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className={styles.detalle}>
        <section className={styles.panel} aria-labelledby="facturacion-facturas">
          <h2 id="facturacion-facturas" className={styles.titulo}><Receipt aria-hidden="true" /> Facturas</h2>
          <p className={styles.ayuda}>La factura y la boleta detallan por separado la suscripción, el exceso de WhatsApp y la ampliación de IA.</p>
          {datos.invoices.length === 0 ? (
            <div className="mt-2 border-t border-line pt-2 text-sm text-muted">
              <p className="font-medium text-ink">Todavía no hay facturas emitidas.</p>
              <p>Cuando se emita una factura, verás aquí el período, el detalle y el total.</p>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-line border-t border-line">
              {datos.invoices.map((f) => (
                <li key={f.id} className="py-2 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="dato text-sm text-body">
                      <time dateTime={f.periodStart}>{diaLegible(f.periodStart)}</time>
                      {' a '}
                      <time dateTime={f.periodEnd}>{diaLegible(f.periodEnd)}</time>
                    </p>
                    <Badge role={ESTADO[f.status].role}>{ESTADO[f.status].label}</Badge>
                  </div>
                  {/* El plan histórico identifica qué se cobró en esa factura (#702). */}
                  {f.plan && <p className="mt-1 text-xs text-muted">Plan {f.plan} en este período.</p>}
                  <dl className="mt-2 space-y-1">
                    {f.lines.map((l, i) => (
                      <div key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                        <dt className="text-muted [overflow-wrap:anywhere]">{l.detalle}</dt>
                        <dd className="dato ml-auto text-body">{fmtClp(l.amountClp)}</dd>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-line pt-1">
                      <dt className="text-sm font-medium text-ink">Total</dt>
                      <dd className="dato ml-auto font-semibold text-ink">{fmtClp(f.totalClp)}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${styles.panel} ${styles.gestion}`} aria-labelledby="facturacion-cuenta">
          <h2 id="facturacion-cuenta" className={styles.titulo}><Settings2 aria-hidden="true" /> Gestión de la cuenta</h2>
          <div className={styles.acciones}>
            <LlevarseLosDatos />
            {sub.status !== 'cancelled' && <CancelarSuscripcion onCancelada={recargar} />}
          </div>
        </section>
      </div>
    </>
  );
}
