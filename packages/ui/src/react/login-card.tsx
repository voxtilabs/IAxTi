'use client';

import { useState, type FormEvent } from 'react';
import { SessionProvider, useSession, type PublicConfig } from './session';
import { MarcaJelly } from './marca-jelly';
import { ModeToggle } from './mode-toggle';
import { MARCA_LOCKUP_SVG } from './marca-svg';
import { useMarcaSvg } from './use-marca-svg';

const CAMPO =
  'h-control rounded-campo border border-line-strong bg-field px-4 text-base text-ink placeholder:text-faint';

function Formulario({ recibeLosRedirects }: { recibeLosRedirects: boolean }) {
  const { supabase } = useSession();
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [estado, setEstado] = useState<'inicial' | 'enviado' | 'error' | 'codigo-malo'>('inicial');
  const [verificando, setVerificando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function enviarCodigo(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setEnviando(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin },
      });
      setEstado(error ? 'error' : 'enviado');
    } catch {
      setEstado('error');
    } finally {
      setEnviando(false);
    }
  }

  // El CÓDIGO entra siempre, sin importar redirects (issue 113: GoTrue
  // fuerza los enlaces al site_url — con verifyOtp ese camino ni se pisa).
  async function entrarConCodigo(e: FormEvent) {
    e.preventDefault();
    if (verificando) return;
    setVerificando(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: codigo,
        type: 'email',
      });
      if (error) setEstado('codigo-malo');
      else window.location.href = '/';
    } catch {
      setEstado('codigo-malo');
    } finally {
      setVerificando(false);
    }
  }

  if (estado === 'enviado' || estado === 'codigo-malo') {
    return (
      <form onSubmit={entrarConCodigo} className="flex flex-col gap-4">
        <p id="acceso-codigo-ayuda" className="break-words text-sm text-body">
          Código enviado a <strong>{email}</strong>.{' '}
          {recibeLosRedirects
            ? 'Escribe el código de 6 dígitos del correo o abre el enlace desde este mismo dispositivo.'
            : 'Escribe el código de 6 dígitos del correo. Acá se entra con el código, no con el enlace.'}
        </p>
        <label className="flex flex-col gap-1 text-sm font-medium text-ink">
          Código
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            aria-describedby="acceso-codigo-ayuda"
            aria-invalid={estado === 'codigo-malo'}
            minLength={6}
            maxLength={6}
            value={codigo}
            onChange={(e) => {
              setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6));
              if (estado === 'codigo-malo') setEstado('enviado');
            }}
            placeholder="000000"
            className={`${CAMPO} dato text-center text-2xl tracking-[0.4em]`}
            autoFocus
          />
        </label>
        {estado === 'codigo-malo' && (
          <p role="alert" className="rounded-campo border border-bad-soft-br bg-bad-soft p-2 text-sm text-bad-text">
            <span className="font-medium">Ese código no sirvió.</span> Revisa que sea el último
            correo, o pide otro.
          </p>
        )}
        <button
          type="submit"
          disabled={codigo.length !== 6 || verificando}
          className="h-control rounded-boton bg-action px-8 font-display text-base font-semibold text-white hover:bg-action-hover disabled:opacity-50"
        >
          {verificando ? 'Entrando…' : 'Entrar'}
        </button>
        <button
          type="button"
          onClick={() => {
            setCodigo('');
            setEstado('inicial');
          }}
          className="min-h-11 rounded-campo text-sm text-action-text hover:underline"
        >
          Pedir otro código
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={enviarCodigo} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium text-ink">
        Tu correo
        <input
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          readOnly={enviando}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="duena@tunegocio.cl"
          className={CAMPO}
        />
      </label>

      {estado === 'error' && (
        <p role="alert" className="rounded-campo border border-bad-soft-br bg-bad-soft p-2 text-sm text-bad-text">
          <span className="font-medium">No pudimos enviar el código.</span> Revisa el correo e
          intenta de nuevo en unos minutos.
        </p>
      )}

      <button
        type="submit"
        aria-disabled={enviando}
        className="h-control rounded-boton bg-action px-8 font-display text-base font-semibold text-white hover:bg-action-hover aria-disabled:opacity-50"
      >
        {enviando ? 'Enviando…' : 'Enviarme el acceso'}
      </button>
      {/* Sin «Entrar con Google» (decisión de Lino, 26-11): se entra con el
          correo y su código, un solo camino que funciona en todos lados. */}
    </form>
  );
}

export interface LoginCardProps {
  config: PublicConfig;
  marcaSvg: string;
  titulo?: string;
  subtitulo?: string;
  /**
   * ¿Los redirects de autenticación aterrizan en ESTE dominio? (#113)
   *
   * Es una sola pregunta porque las dos consecuencias tienen la misma causa:
   * GoTrue fuerza `redirect_to` al `site_url` aunque la URL pedida esté en la
   * allowlist. Donde eso no aplica —la app de clientes, que vive en el
   * site_url— todo funciona. En el panel de plataforma, no:
   *
   * - Decirle "abre el enlace del correo" lo manda al mismo lugar, y se queda
   *   preguntándose por qué ve una bandeja en vez del panel.
   *
   * Con `false` la instrucción dice lo único que sí funciona: el código de 6
   * dígitos, que no pisa ningún redirect. (El botón «Entrar con Google» se
   * quitó del todo el 26-11: un solo camino de entrada, el correo.)
   */
  recibeLosRedirects?: boolean;
}

export function LoginCard({
  config,
  marcaSvg,
  titulo,
  subtitulo,
  recibeLosRedirects = true,
}: LoginCardProps) {
  const marcaCabecera = useMarcaSvg(marcaSvg);
  const marcaPie = useMarcaSvg(MARCA_LOCKUP_SVG);
  return (
    <SessionProvider config={config}>
      <div className="pulso-access">
        <div className="pulso-access-stage">
          <header className="pulso-access-header">
            {/* Solo SVG versionado: web/app/login usa IAXTI_LOCKUP_SVG y admin/app/login
                MARCA_LOCKUP_SVG. useMarcaSvg solo renombra IDs; nunca recibe texto del usuario (#758). */}
            {/* nosemgrep: react-dangerouslysetinnerhtml */}
            <span className="marca" aria-label={titulo ? 'VoxTi Labs' : 'IAxTi'} dangerouslySetInnerHTML={{ __html: marcaCabecera }} />
            <ModeToggle />
          </header>
          <aside className="pulso-access-story" data-kind="brand" aria-hidden="true">
            <MarcaJelly />
            <p>{titulo ? 'Administra la operación de IAxTi.' : 'Atiende a tus clientes en un solo lugar.'}</p>
          </aside>
          <main className="pulso-access-main">
            <section aria-labelledby="acceso-titulo" className="pulso-access-card">
              <h1 id="acceso-titulo">{titulo ?? 'Entra a IAxTi'}</h1>
              <p className="mt-2 text-sm text-body">
                {subtitulo ?? 'Te enviamos un código a tu correo para entrar.'}
              </p>
              <Formulario recibeLosRedirects={recibeLosRedirects} />
            </section>
          </main>
          <footer className="pulso-access-footer">
            {/* MARCA_LOCKUP_SVG es una constante versionada; solo cambian los IDs de instancia (#758). */}
            {/* nosemgrep: react-dangerouslysetinnerhtml */}
            <span className="marca" aria-label="VoxTi Labs" dangerouslySetInnerHTML={{ __html: marcaPie }} />
          </footer>
        </div>
      </div>
    </SessionProvider>
  );
}
