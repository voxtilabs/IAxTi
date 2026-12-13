import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const RAIZ = join(__dirname, '..', '..', '..');
const TARJETA = readFileSync(join(__dirname, '..', 'src', 'react', 'login-card.tsx'), 'utf8');

describe('acceso por código de correo', () => {
  it.each(['web', 'admin'])('%s usa la misma tarjeta de acceso', (app) => {
    const login = readFileSync(join(RAIZ, 'apps', app, 'app', 'login', 'page.tsx'), 'utf8');
    expect(login).toContain('<LoginCard');
  });

  it('pide y verifica un código de seis dígitos con Supabase', () => {
    expect(TARJETA).toContain('Escribe el código de 6 dígitos del correo');
    expect(TARJETA).toContain('supabase.auth.signInWithOtp(');
    expect(TARJETA).toContain('supabase.auth.verifyOtp(');
    expect(TARJETA).toContain("type: 'email'");
    expect(TARJETA).toContain('autoComplete="one-time-code"');
    expect(TARJETA).not.toContain('signInWithOAuth');
    expect(TARJETA).not.toContain('emailRedirectTo');
  });

  it.each(['magic-link.html', 'confirmar-correo.html'])('%s entrega solo el código', (nombre) => {
    const plantilla = readFileSync(join(RAIZ, 'docs', 'correos-de-auth', nombre), 'utf8');
    expect(plantilla).toContain('{{ .Token }}');
    expect(plantilla).not.toMatch(/\.ConfirmationURL|\.TokenHash|<a\s/i);
  });
});
