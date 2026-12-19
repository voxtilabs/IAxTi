// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useAhora } from '../lib/use-ahora';
import { consultaDeBusqueda } from '../components/crm/contactos';

/** Lo que encontró la revisión de #1457 (#1458). */
afterEach(() => vi.useRealTimers());

describe('«hace N min» de la bandeja se renueva', () => {
  it('cada minuto, y al volver a la pestaña', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T12:00:00Z'));
    const { result } = renderHook(() => useAhora(60_000));
    const inicio = result.current;
    act(() => void vi.advanceTimersByTime(30 * 60_000));
    expect(result.current - inicio).toBe(30 * 60_000);
    vi.setSystemTime(new Date('2026-12-19T15:00:00Z'));
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(result.current).toBe(Date.parse('2026-12-19T15:00:00Z'));
  });
});

describe('buscar contactos por teléfono', () => {
  it('sin +56, con espacios, guiones o paréntesis', () => {
    expect(consultaDeBusqueda('9 1234 5678')).toBe('912345678');
    expect(consultaDeBusqueda('(2) 2345-6789')).toBe('223456789');
    expect(consultaDeBusqueda('+56 9 1234 5678')).toBe('+56912345678');
  });
  it('lo que no es teléfono queda igual', () => {
    for (const t of ['Sucursal 123 456', 'Juan', '123', 'Av. 1234567 depto']) expect(consultaDeBusqueda(t)).toBe(t);
  });
});
