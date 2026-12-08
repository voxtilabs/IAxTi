'use client';

import { useEffect, useState } from 'react';
import { CalendarDays, CreditCard, MessagesSquare, Receipt, RefreshCw, Settings2 } from 'lucide-react';
import { Badge, Button, EncabezadoDePagina, Skeleton, useSession } from '@iaxti/ui/react';
import { useSelectedTenant } from './tenant-switcher';
import { LlevarseLosDatos } from './llevarse-los-datos';
import { CancelarSuscripcion } from './cancelar-suscripcion';
import { apiFetch, fmtClp } from '../lib/api';
import styles from './ajustes-cuenta.module.css';

// Facturación (#67, SPEC §20): el plan, el próximo cobro y las facturas
// con los TRES costos separados — montos en mono, nada de totales mágicos.

interface FacturacionDto {
  subscription: { plan: string; status: string; nextChargeAt: string };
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

const fechaCorta = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeZone: 'UTC' });
const mes = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const numero = new Intl.NumberFormat('es-CL');

export function Facturacion() {
  const tenant = useSelectedTenant();
  if (!tenant) return <p className="text-muted">Elige un negocio en el selector.</p>;
  return <FacturacionDelNegocio key={tenant} tenant={tenant} />;
}

function FacturacionDelNegocio({ tenant }: { tenant: string }) {
  const { session, config } = useSession();
  const [datos, setDatos] = useState<FacturacionDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    void apiFetch<FacturacionDto>(config, session, tenant, '/billing', { signal: controller.signal })
      .then((respuesta) => {
        if (!controller.signal.aborted) setDatos(respuesta);
      })
      .catch((err: Error) => {
        if (controller.signal.aborted) return;
        setDatos(null);
        setError(err.message);
      });
    return () => controller.abort();
  }, [config, session, tenant, revision]);

  const recargar = () => {
    setError(null);
    setRevision((actual) => actual + 1);
  };

  const sub = datos?.subscription;
  return (
    <div className={styles.vista}>
      <EncabezadoDePagina
        className={styles.cabecera}
        titulo="Tu plan y tus facturas"
      />

      {error ? (
        <div className={styles.errorCarga}>
          <p role="alert">{error}</p>
          <Button className={`mt-2 ${styles.accionDiscreta}`} variant="fantasma" onClick={recargar}>
            <RefreshCw aria-hidden className="size-4" /> Reintentar
          </Button>
        </div>
      ) : !datos || !sub ? (
        <div className={styles.resumen} aria-busy="true" aria-label="Cargando facturación">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : (
        <div className={`${styles.pila} ${styles.facturacion}`}>
          <div className={styles.resumen}>
            <section className={styles.panel} aria-labelledby="facturacion-plan">
              <h2 id="facturacion-plan" className={styles.titulo}>
                <CreditCard aria-hidden /> Plan actual
              </h2>
              <div className={`${styles.linea} ${styles.plan}`}>
                <strong>Plan <span className="capitalize">{sub.plan}</span></strong>
                <Badge role={ESTADO[sub.status]?.role ?? 'neutral'}>{ESTADO[sub.status]?.label ?? sub.status}</Badge>
              </div>
              <dl className={`${styles.linea} ${styles.filaConBorde}`}>
                <dt className={styles.rotuloConIcono}>
                  <CalendarDays aria-hidden /> {sub.status === 'cancelled' ? 'Fin del período' : 'Próximo cobro'}
                </dt>
                <dd className="dato text-ink">
                  <time dateTime={sub.nextChargeAt}>{fechaCorta.format(new Date(sub.nextChargeAt))}</time>
                </dd>
              </dl>
            </section>

            <section className={styles.panel} aria-labelledby="facturacion-consumo">
              <h2 id="facturacion-consumo" className={styles.titulo}>
                <MessagesSquare aria-hidden /> Conversaciones por ciclo
              </h2>
              <p className={styles.ayuda}>Cada conversación cuenta una vez, cuando entra su primer mensaje del ciclo.</p>
              {datos.consumo.length === 0 ? (
                <p className="mt-3 text-sm text-muted">Todavía no hay consumo registrado.</p>
              ) : (
                <ul className="mt-3">
                  {datos.consumo.map((c) => {
                    const periodo = mes.format(new Date(c.periodo));
                    const tope = c.tope !== null && c.tope > 0 ? c.tope : null;
                    return (
                      <li key={c.periodo} className={styles.ciclo}>
                        <div className={`${styles.linea} text-sm`}>
                          <time className="dato text-body" dateTime={c.periodo.slice(0, 7)}>{periodo}</time>
                          <span className="text-muted">
                            <strong className={`dato ${styles.consumo}`}>{numero.format(c.conversaciones)}</strong>
                            {tope !== null && (
                              <> de <span className="dato">{numero.format(tope)}</span>
                                {c.plan && <> del plan <span className="capitalize">{c.plan}</span></>}
                              </>
                            )}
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

          <section className={styles.panel} aria-labelledby="facturacion-facturas">
            <h2 id="facturacion-facturas" className={styles.titulo}><Receipt aria-hidden /> Facturas</h2>
            <p className={styles.ayuda}>
              La factura y la boleta separan el costo del plan, el exceso de WhatsApp y la ampliación de IA.
            </p>
            {datos.invoices.length === 0 ? (
              <div className={`${styles.sinFilas} ${styles.filaConBorde}`}>
                <div>
                  <p className="font-medium text-ink">Todavía no hay facturas emitidas.</p>
                  <p>Cuando se emita una factura, verás aquí el período, el detalle y el total.</p>
                </div>
              </div>
            ) : (
              <ul className={`mt-3 ${styles.filaConBorde}`}>
                {datos.invoices.map((f) => (
                  <li key={f.id} className={styles.factura}>
                    <div className={styles.linea}>
                      <p className={`dato text-sm text-ink ${styles.periodo}`}>
                        <time dateTime={f.periodStart}>{fechaCorta.format(new Date(f.periodStart))}</time>
                        a <time dateTime={f.periodEnd}>{fechaCorta.format(new Date(f.periodEnd))}</time>
                      </p>
                      <Badge role={ESTADO[f.status].role}>{ESTADO[f.status].label}</Badge>
                    </div>
                    {f.plan && <p className="mt-1 text-sm text-muted">Plan {f.plan} en este período.</p>}
                    <dl className="mt-2 space-y-1">
                      {f.lines.map((l, i) => (
                        <div key={i} className={`${styles.linea} text-sm`}>
                          <dt className="text-muted">{l.detalle}</dt>
                          <dd className="dato text-body">{fmtClp(l.amountClp)}</dd>
                        </div>
                      ))}
                      <div className={`${styles.linea} ${styles.total}`}>
                        <dt className="text-sm font-medium text-ink">Total</dt>
                        <dd className="dato font-bold text-ink">{fmtClp(f.totalClp)}</dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="facturacion-cuenta">
            <h2 id="facturacion-cuenta" className={styles.titulo}><Settings2 aria-hidden /> Gestión de la cuenta</h2>
            <div className={styles.gestion}>
              <LlevarseLosDatos />
              {sub.status !== 'cancelled' && <CancelarSuscripcion onCancelada={recargar} />}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
