/**
 * Qué cambia entre dos versiones de un asistente (#1439), en las palabras de
 * la app. Se muestra ANTES de volver: volver a ciegas no es una decisión.
 */
export interface ConfigDto {
  name: string;
  personality: string | null;
  language: string;
  provider: string;
  model: string;
  promptName: string | null;
  promptVersion: string | null;
  fallbackSystemPrompt: string | null;
  allowedTools: string[];
  defaultMode: string;
  autonomousHours: Record<string, unknown>;
  limits: Record<string, unknown>;
  objetivo: string | null;
  objetivoDetalle: string | null;
}

export interface Diferencia {
  rotulo: string;
  antes: string;
  despues: string;
}

const ROTULOS: Record<keyof ConfigDto, string> = {
  name: 'Nombre',
  objetivo: 'Objetivo',
  objetivoDetalle: 'Lo que busca',
  defaultMode: 'Cómo trabaja',
  personality: 'Cómo habla',
  fallbackSystemPrompt: 'Texto principal',
  allowedTools: 'Qué puede hacer',
  autonomousHours: 'Horario',
  limits: 'Límites y derivación',
  language: 'Idioma',
  provider: 'Proveedor de IA',
  model: 'Modelo',
  promptName: 'Prompt guardado',
  promptVersion: 'Versión del prompt',
};

const MODOS: Record<string, string> = {
  assist: 'Te propone y tú confirmas',
  autonomous: 'Responde solo',
  off: 'Apagado',
};

/** Sin importar en qué orden vengan las claves. */
function estable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(estable).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.entries(v)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, x]) => `${JSON.stringify(k)}:${estable(x)}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

/** `null` cuando el valor no se lee como texto: se dice que cambia y ya. */
function enPalabras(clave: keyof ConfigDto, valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === '') return 'Vacío';
  if (clave === 'defaultMode') return MODOS[String(valor)] ?? String(valor);
  return typeof valor === 'string' ? valor : null;
}

/** De `hoy` a `destino`. «Apagado» no viaja al volver, así que no se anuncia. */
export function diferencias(hoy: ConfigDto, destino: ConfigDto): Diferencia[] {
  return (Object.keys(ROTULOS) as Array<keyof ConfigDto>)
    .filter((k) => estable(hoy[k]) !== estable(destino[k]))
    .filter((k) => k !== 'defaultMode' || (hoy.defaultMode !== 'off' && destino.defaultMode !== 'off'))
    .map((k) => {
      const antes = enPalabras(k, hoy[k]);
      const despues = enPalabras(k, destino[k]);
      return antes !== null && despues !== null
        ? { rotulo: ROTULOS[k], antes, despues }
        : { rotulo: ROTULOS[k], antes: 'La de hoy', despues: 'La de esa versión' };
    });
}
